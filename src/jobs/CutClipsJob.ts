import { writeFile } from 'node:fs/promises';
import type { ILogger } from '../interfaces/ILogger.js';
import type { IJob } from '../interfaces/IJob.js';
import type { Clip } from '../models/Clip.js';
import { ClipStatus } from '../models/Clip.js';
import { VideoStatus } from '../models/Video.js';
import type { IClipRepository } from '../services/clips/IClipRepository.js';
import { FFmpegError } from '../services/ffmpeg/FFmpegError.js';
import type { IFFmpegService } from '../services/ffmpeg/IFFmpegService.js';
import type { IStoragePaths } from '../services/storage/StoragePaths.js';
import type { IVideoRepository } from '../services/video/IVideoRepository.js';

export interface CutClipsPayload {
  videoId: string;
}

/** States from which clip cutting may (re)start. */
const CUTTABLE_VIDEO_STATUSES: ReadonlySet<VideoStatus> = new Set([
  VideoStatus.ClipsDetected,
  VideoStatus.ClipsCut,
]);

/** Clip states eligible to be (re)cut. `cutting` is transient and excluded. */
const CUTTABLE_CLIP_STATUSES: ReadonlySet<ClipStatus> = new Set([
  ClipStatus.Detected,
  ClipStatus.Cut,
  ClipStatus.CutFailed,
]);

/**
 * Cuts every detected clip for a video with FFmpeg, off the request cycle.
 *
 * Sequential, not parallel: re-encoding saturates the CPU, so running clips
 * concurrently would only thrash and finish no sooner. Per-clip failures are
 * isolated — one bad clip is marked `cut_failed` but the run continues, and the
 * video still reaches `clips_cut` as long as at least one clip succeeds.
 */
export class CutClipsJob implements IJob<CutClipsPayload, void> {
  public readonly name = 'cut-clips';

  constructor(
    private readonly videos: IVideoRepository,
    private readonly clips: IClipRepository,
    private readonly ffmpeg: IFFmpegService,
    private readonly storagePaths: IStoragePaths,
    private readonly logger: ILogger,
  ) {}

  async handle(payload: CutClipsPayload): Promise<void> {
    const { videoId } = payload;
    const video = await this.videos.findById(videoId);
    if (!video) {
      this.logger.error('cut.job.missing_video', { videoId });
      return;
    }

    if (!CUTTABLE_VIDEO_STATUSES.has(video.status) || !video.filePath) {
      const message = `Cannot cut clips for video in status "${video.status}" (missing source file: ${!video.filePath}).`;
      this.logger.error('cut.job.invalid_state', {
        videoId,
        status: video.status,
      });
      await this.videos.update(videoId, {
        status: VideoStatus.Failed,
        error: message,
      });
      return;
    }

    const sourcePath = video.filePath;
    const allClips = await this.clips.findByVideoId(videoId);
    const targets = allClips.filter((clip) =>
      CUTTABLE_CLIP_STATUSES.has(clip.status),
    );

    if (targets.length === 0) {
      const message = 'No clips available to cut.';
      this.logger.error('cut.job.no_clips', { videoId });
      await this.videos.update(videoId, {
        status: VideoStatus.Failed,
        error: message,
      });
      return;
    }

    await this.videos.update(videoId, {
      status: VideoStatus.CuttingClips,
      error: null,
    });
    await this.storagePaths.ensureClipsDir(videoId);

    let succeeded = 0;
    for (const clip of targets) {
      const ok = await this.cutOne(videoId, sourcePath, clip);
      if (ok) succeeded += 1;
    }

    await this.persistClipsJson(videoId);

    if (succeeded === 0) {
      await this.videos.update(videoId, {
        status: VideoStatus.Failed,
        error: `All ${targets.length} clip(s) failed to cut.`,
      });
      this.logger.error('cut.job.all_failed', {
        videoId,
        total: targets.length,
      });
      return;
    }

    await this.videos.update(videoId, {
      status: VideoStatus.ClipsCut,
      error: null,
    });
    this.logger.info('cut.job.finished', {
      videoId,
      succeeded,
      total: targets.length,
    });
  }

  /** Cuts a single clip, recording success/failure on the clip. */
  private async cutOne(
    videoId: string,
    sourcePath: string,
    clip: Clip,
  ): Promise<boolean> {
    const outputPath = this.storagePaths.clipFilePath(videoId, clip.id);
    await this.clips.update(clip.id, {
      status: ClipStatus.Cutting,
      error: null,
    });

    try {
      const { fileSizeBytes } = await this.ffmpeg.cut({
        inputPath: sourcePath,
        outputPath,
        startSec: clip.startSec,
        endSec: clip.endSec,
      });

      await this.clips.update(clip.id, {
        status: ClipStatus.Cut,
        filePath: outputPath,
        fileSizeBytes,
        error: null,
      });
      return true;
    } catch (err) {
      const message =
        err instanceof FFmpegError
          ? `[${err.reason}] ${err.message}`
          : err instanceof Error
            ? err.message
            : String(err);

      this.logger.error('cut.job.clip_failed', { videoId, clipId: clip.id, message });
      await this.clips.update(clip.id, {
        status: ClipStatus.CutFailed,
        error: message,
      });
      return false;
    }
  }

  /** Rewrites clips.json so the on-disk snapshot mirrors the repository. */
  private async persistClipsJson(videoId: string): Promise<void> {
    const clips = await this.clips.findByVideoId(videoId);
    await this.storagePaths.ensureVideoDir(videoId);
    await writeFile(
      this.storagePaths.clipsPath(videoId),
      JSON.stringify(clips, null, 2),
      'utf8',
    );
  }
}
