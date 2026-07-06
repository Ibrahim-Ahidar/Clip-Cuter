import { writeFile } from 'node:fs/promises';
import type { ILogger } from '../interfaces/ILogger.js';
import type { IJob } from '../interfaces/IJob.js';
import type { Clip } from '../models/Clip.js';
import { ClipStatus } from '../models/Clip.js';
import type { Transcript } from '../models/Transcript.js';
import { VideoStatus } from '../models/Video.js';
import type { IClipRepository } from '../services/clips/IClipRepository.js';
import type { IStoragePaths } from '../services/storage/StoragePaths.js';
import { SubtitleError } from '../services/subtitles/SubtitleError.js';
import type { ISubtitleService } from '../services/subtitles/ISubtitleService.js';
import type { IVideoRepository } from '../services/video/IVideoRepository.js';
import { loadTranscriptFile } from '../utils/transcriptFile.js';

export interface SubtitleClipsPayload {
  videoId: string;
}

/** States from which subtitling may (re)start. */
const SUBTITLEABLE_VIDEO_STATUSES: ReadonlySet<VideoStatus> = new Set([
  VideoStatus.ClipsCut,
  VideoStatus.ClipsSubtitled,
]);

/** Clip states eligible to be (re)subtitled. `subtitling` is transient. */
const SUBTITLEABLE_CLIP_STATUSES: ReadonlySet<ClipStatus> = new Set([
  ClipStatus.Cut,
  ClipStatus.Subtitled,
  ClipStatus.SubtitleFailed,
]);

/**
 * Subtitles every cut clip for a video: writes a clip-relative SRT and burns it
 * into a styled hardsub mp4, off the request cycle.
 *
 * Mirrors {@link CutClipsJob}: sequential (ffmpeg re-encoding saturates the CPU),
 * with isolated per-clip failures — one clip failing is marked `subtitle_failed`
 * but the run continues, and the video reaches `clips_subtitled` as long as at
 * least one clip succeeds; zero successes marks the video `failed`.
 */
export class SubtitleClipsJob implements IJob<SubtitleClipsPayload, void> {
  public readonly name = 'subtitle-clips';

  constructor(
    private readonly videos: IVideoRepository,
    private readonly clips: IClipRepository,
    private readonly subtitles: ISubtitleService,
    private readonly storagePaths: IStoragePaths,
    private readonly logger: ILogger,
  ) {}

  async handle(payload: SubtitleClipsPayload): Promise<void> {
    const { videoId } = payload;
    const video = await this.videos.findById(videoId);
    if (!video) {
      this.logger.error('subtitle.job.missing_video', { videoId });
      return;
    }

    if (!SUBTITLEABLE_VIDEO_STATUSES.has(video.status)) {
      const message = `Cannot subtitle clips for video in status "${video.status}".`;
      this.logger.error('subtitle.job.invalid_state', {
        videoId,
        status: video.status,
      });
      await this.videos.update(videoId, {
        status: VideoStatus.Failed,
        error: message,
      });
      return;
    }

    let transcript: Transcript;
    try {
      transcript = await loadTranscriptFile(this.storagePaths, videoId);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error('subtitle.job.no_transcript', { videoId, message });
      await this.videos.update(videoId, {
        status: VideoStatus.Failed,
        error: message,
      });
      return;
    }

    const allClips = await this.clips.findByVideoId(videoId);
    const targets = allClips.filter(
      (clip) => SUBTITLEABLE_CLIP_STATUSES.has(clip.status) && clip.filePath,
    );

    if (targets.length === 0) {
      const message = 'No cut clips available to subtitle.';
      this.logger.error('subtitle.job.no_clips', { videoId });
      await this.videos.update(videoId, {
        status: VideoStatus.Failed,
        error: message,
      });
      return;
    }

    await this.videos.update(videoId, {
      status: VideoStatus.SubtitlingClips,
      error: null,
    });
    await this.storagePaths.ensureClipsDir(videoId);

    let succeeded = 0;
    for (const clip of targets) {
      const ok = await this.subtitleOne(clip, transcript);
      if (ok) succeeded += 1;
    }

    await this.persistClipsJson(videoId);

    if (succeeded === 0) {
      await this.videos.update(videoId, {
        status: VideoStatus.Failed,
        error: `All ${targets.length} clip(s) failed to subtitle.`,
      });
      this.logger.error('subtitle.job.all_failed', {
        videoId,
        total: targets.length,
      });
      return;
    }

    await this.videos.update(videoId, {
      status: VideoStatus.ClipsSubtitled,
      error: null,
    });
    this.logger.info('subtitle.job.finished', {
      videoId,
      succeeded,
      total: targets.length,
    });
  }

  /** SRT-then-burn a single clip, recording success/failure on the clip. */
  private async subtitleOne(clip: Clip, transcript: Transcript): Promise<boolean> {
    await this.clips.update(clip.id, {
      status: ClipStatus.Subtitling,
      error: null,
    });

    try {
      const srtPath = await this.subtitles.generateSrt(clip, transcript);
      // burnIn verifies the hardsub; we keep `fileSizeBytes` as the raw cut size
      // (there's no separate field for the subtitled file).
      await this.subtitles.burnIn(clip);
      const subtitledFilePath = this.storagePaths.clipSubtitledPath(
        clip.videoId,
        clip.id,
      );

      await this.clips.update(clip.id, {
        status: ClipStatus.Subtitled,
        srtPath,
        subtitledFilePath,
        error: null,
      });
      return true;
    } catch (err) {
      const message =
        err instanceof SubtitleError
          ? `[${err.reason}] ${err.message}`
          : err instanceof Error
            ? err.message
            : String(err);

      this.logger.error('subtitle.job.clip_failed', {
        videoId: clip.videoId,
        clipId: clip.id,
        message,
      });
      await this.clips.update(clip.id, {
        status: ClipStatus.SubtitleFailed,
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
