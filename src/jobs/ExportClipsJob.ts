import { writeFile } from 'node:fs/promises';
import type { ILogger } from '../interfaces/ILogger.js';
import type { IJob } from '../interfaces/IJob.js';
import type { Clip } from '../models/Clip.js';
import { ClipStatus } from '../models/Clip.js';
import type { Transcript } from '../models/Transcript.js';
import { VideoStatus } from '../models/Video.js';
import type { IClipRepository } from '../services/clips/IClipRepository.js';
import { ExportError } from '../services/export/ExportError.js';
import type { IExportService } from '../services/export/IExportService.js';
import type { IStoragePaths } from '../services/storage/StoragePaths.js';
import type { IVideoRepository } from '../services/video/IVideoRepository.js';
import { loadTranscriptFile } from '../utils/transcriptFile.js';

export interface ExportClipsPayload {
  videoId: string;
}

/** States from which export may (re)start. */
const EXPORTABLE_VIDEO_STATUSES: ReadonlySet<VideoStatus> = new Set([
  VideoStatus.ClipsSubtitled,
  VideoStatus.Exported,
]);

/** Clip states eligible to be (re)exported. `exporting` is transient. */
const EXPORTABLE_CLIP_STATUSES: ReadonlySet<ClipStatus> = new Set([
  ClipStatus.Subtitled,
  ClipStatus.Exported,
  ClipStatus.ExportFailed,
]);

/**
 * Builds an upload-ready export folder for every subtitled clip, off the request
 * cycle.
 *
 * Mirrors {@link CutClipsJob}/{@link SubtitleClipsJob}: sequential (the vertical
 * re-encode saturates the CPU) with isolated per-clip failures — one clip failing
 * is marked `export_failed` but the run continues, and the video reaches
 * `exported` as long as at least one clip succeeds; zero successes marks it
 * `failed`.
 */
export class ExportClipsJob implements IJob<ExportClipsPayload, void> {
  public readonly name = 'export-clips';

  constructor(
    private readonly videos: IVideoRepository,
    private readonly clips: IClipRepository,
    private readonly exporter: IExportService,
    private readonly storagePaths: IStoragePaths,
    private readonly logger: ILogger,
  ) {}

  async handle(payload: ExportClipsPayload): Promise<void> {
    const { videoId } = payload;
    const video = await this.videos.findById(videoId);
    if (!video) {
      this.logger.error('export.job.missing_video', { videoId });
      return;
    }

    if (!EXPORTABLE_VIDEO_STATUSES.has(video.status)) {
      const message = `Cannot export clips for video in status "${video.status}".`;
      this.logger.error('export.job.invalid_state', {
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
      this.logger.error('export.job.no_transcript', { videoId, message });
      await this.videos.update(videoId, {
        status: VideoStatus.Failed,
        error: message,
      });
      return;
    }

    const allClips = await this.clips.findByVideoId(videoId);
    const targets = allClips.filter(
      (clip) =>
        EXPORTABLE_CLIP_STATUSES.has(clip.status) && clip.subtitledFilePath,
    );

    if (targets.length === 0) {
      const message = 'No subtitled clips available to export.';
      this.logger.error('export.job.no_clips', { videoId });
      await this.videos.update(videoId, {
        status: VideoStatus.Failed,
        error: message,
      });
      return;
    }

    await this.videos.update(videoId, {
      status: VideoStatus.ExportingClips,
      error: null,
    });

    let succeeded = 0;
    for (const clip of targets) {
      const ok = await this.exportOne(video.id, clip, transcript);
      if (ok) succeeded += 1;
    }

    await this.persistClipsJson(videoId);

    if (succeeded === 0) {
      await this.videos.update(videoId, {
        status: VideoStatus.Failed,
        error: `All ${targets.length} clip(s) failed to export.`,
      });
      this.logger.error('export.job.all_failed', {
        videoId,
        total: targets.length,
      });
      return;
    }

    await this.videos.update(videoId, {
      status: VideoStatus.Exported,
      error: null,
    });
    this.logger.info('export.job.finished', {
      videoId,
      succeeded,
      total: targets.length,
    });
  }

  /** Exports a single clip, recording success/failure on the clip. */
  private async exportOne(
    videoId: string,
    clip: Clip,
    transcript: Transcript,
  ): Promise<boolean> {
    const video = await this.videos.findById(videoId);
    if (!video) return false;

    await this.clips.update(clip.id, {
      status: ClipStatus.Exporting,
      error: null,
    });

    try {
      const { exportDir, metadata } = await this.exporter.exportClip(
        video,
        clip,
        transcript,
      );

      await this.clips.update(clip.id, {
        status: ClipStatus.Exported,
        exportDir,
        metadata,
        error: null,
      });
      return true;
    } catch (err) {
      const message =
        err instanceof ExportError
          ? `[${err.reason}] ${err.message}`
          : err instanceof Error
            ? err.message
            : String(err);

      this.logger.error('export.job.clip_failed', {
        videoId,
        clipId: clip.id,
        message,
      });
      await this.clips.update(clip.id, {
        status: ClipStatus.ExportFailed,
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
