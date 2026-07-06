import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import type { ILogger } from '../interfaces/ILogger.js';
import type { IJob } from '../interfaces/IJob.js';
import type { Transcript } from '../models/Transcript.js';
import { VideoStatus } from '../models/Video.js';
import { ClipDetectionError } from '../services/clips/ClipDetectionError.js';
import type { IClipDetectionService } from '../services/clips/IClipDetectionService.js';
import type { IClipRepository } from '../services/clips/IClipRepository.js';
import type { IStoragePaths } from '../services/storage/StoragePaths.js';
import type { IVideoRepository } from '../services/video/IVideoRepository.js';

export interface DetectClipsPayload {
  videoId: string;
}

/** States from which clip detection may (re)start. */
const DETECTABLE_STATUSES: ReadonlySet<VideoStatus> = new Set([
  VideoStatus.Transcribed,
  VideoStatus.ClipsDetected,
]);

/** Defensive parser for our own on-disk transcript.json. */
const transcriptFileSchema = z.object({
  videoId: z.string(),
  language: z.string(),
  durationSec: z.number(),
  segments: z.array(
    z.object({
      index: z.number(),
      startSec: z.number(),
      endSec: z.number(),
      text: z.string(),
    }),
  ),
  createdAt: z.union([z.string(), z.date()]),
});

/**
 * Orchestrates a single clip-detection run off the request/response cycle.
 *
 * Mirrors {@link TranscribeVideoJob}: guard preconditions → mark
 * `detecting_clips` → load the transcript from disk → run detection → persist
 * clips (repo + disk) and mark `clips_detected` (or `failed` + message).
 */
export class DetectClipsJob implements IJob<DetectClipsPayload, void> {
  public readonly name = 'detect-clips';

  constructor(
    private readonly videos: IVideoRepository,
    private readonly clips: IClipRepository,
    private readonly detectionService: IClipDetectionService,
    private readonly storagePaths: IStoragePaths,
    private readonly logger: ILogger,
  ) {}

  async handle(payload: DetectClipsPayload): Promise<void> {
    const { videoId } = payload;
    const video = await this.videos.findById(videoId);
    if (!video) {
      this.logger.error('clips.job.missing_video', { videoId });
      return;
    }

    if (!DETECTABLE_STATUSES.has(video.status)) {
      const message = `Cannot detect clips for video in status "${video.status}".`;
      this.logger.error('clips.job.invalid_state', {
        videoId,
        status: video.status,
      });
      await this.videos.update(videoId, {
        status: VideoStatus.Failed,
        error: message,
      });
      return;
    }

    await this.videos.update(videoId, {
      status: VideoStatus.DetectingClips,
      error: null,
    });

    try {
      const transcript = await this.loadTranscript(videoId);
      const clips = await this.detectionService.detectClips(video, transcript);

      await this.clips.deleteByVideoId(videoId);
      await this.clips.saveAll(videoId, clips);

      await this.videos.update(videoId, {
        status: VideoStatus.ClipsDetected,
        error: null,
      });
    } catch (err) {
      const message =
        err instanceof ClipDetectionError
          ? `[${err.reason}] ${err.message}`
          : err instanceof Error
            ? err.message
            : String(err);

      this.logger.error('clips.job.failed', { videoId, message });

      await this.videos.update(videoId, {
        status: VideoStatus.Failed,
        error: message,
      });
    }
  }

  private async loadTranscript(videoId: string): Promise<Transcript> {
    const filePath = this.storagePaths.transcriptPath(videoId);
    let parsed: unknown;
    try {
      parsed = JSON.parse(await readFile(filePath, 'utf8'));
    } catch {
      throw new ClipDetectionError(
        'NO_TRANSCRIPT',
        `Transcript file missing or unreadable for video ${videoId}.`,
      );
    }

    const result = transcriptFileSchema.safeParse(parsed);
    if (!result.success) {
      throw new ClipDetectionError(
        'NO_TRANSCRIPT',
        `Transcript file for video ${videoId} is malformed.`,
      );
    }

    return {
      ...result.data,
      createdAt: new Date(result.data.createdAt),
    };
  }
}
