import type { ILogger } from '../interfaces/ILogger.js';
import type { IJob } from '../interfaces/IJob.js';
import { VideoStatus } from '../models/Video.js';
import { TranscriptionError } from '../services/transcription/TranscriptionError.js';
import type { ITranscriptionService } from '../services/transcription/ITranscriptionService.js';
import type { IVideoRepository } from '../services/video/IVideoRepository.js';

export interface TranscribeVideoPayload {
  videoId: string;
}

/** States from which transcription may (re)start. */
const TRANSCRIBABLE_STATUSES: ReadonlySet<VideoStatus> = new Set([
  VideoStatus.Downloaded,
  VideoStatus.Transcribed,
]);

/**
 * Orchestrates a single transcription off the request/response cycle.
 *
 * Mirrors {@link DownloadVideoJob}: guard preconditions → mark `transcribing` →
 * run the service → persist `transcribed` (or `failed` + error message). The
 * controller performs the primary state check (returning 409); this job repeats
 * it defensively so a stale dispatch can never transcribe an invalid video.
 */
export class TranscribeVideoJob
  implements IJob<TranscribeVideoPayload, void>
{
  public readonly name = 'transcribe-video';

  constructor(
    private readonly videos: IVideoRepository,
    private readonly transcriptionService: ITranscriptionService,
    private readonly logger: ILogger,
  ) {}

  async handle(payload: TranscribeVideoPayload): Promise<void> {
    const { videoId } = payload;
    const video = await this.videos.findById(videoId);
    if (!video) {
      this.logger.error('transcription.job.missing_video', { videoId });
      return;
    }

    if (!TRANSCRIBABLE_STATUSES.has(video.status) || !video.filePath) {
      const message = `Cannot transcribe video in status "${video.status}" (missing source file: ${!video.filePath}).`;
      this.logger.error('transcription.job.invalid_state', {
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
      status: VideoStatus.Transcribing,
      error: null,
    });

    try {
      const transcript = await this.transcriptionService.transcribe({
        videoId,
        sourceFilePath: video.filePath,
      });

      await this.videos.update(videoId, {
        status: VideoStatus.Transcribed,
        durationSec: transcript.durationSec || video.durationSec,
        error: null,
      });
    } catch (err) {
      const message =
        err instanceof TranscriptionError
          ? `[${err.reason}] ${err.message}`
          : err instanceof Error
            ? err.message
            : String(err);

      this.logger.error('transcription.job.failed', { videoId, message });

      await this.videos.update(videoId, {
        status: VideoStatus.Failed,
        error: message,
      });
    }
  }
}
