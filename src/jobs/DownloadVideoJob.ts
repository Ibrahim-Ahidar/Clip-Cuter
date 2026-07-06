import type { ILogger } from '../interfaces/ILogger.js';
import type { IJob } from '../interfaces/IJob.js';
import { VideoStatus } from '../models/Video.js';
import { DownloadError } from '../services/download/DownloadError.js';
import type { IDownloadService } from '../services/download/IDownloadService.js';
import type { IVideoRepository } from '../services/video/IVideoRepository.js';

export interface DownloadVideoPayload {
  videoId: string;
}

/**
 * Orchestrates a single video download off the request/response cycle.
 *
 * Flow: mark `downloading` → run the download → persist results as `downloaded`.
 * Operational failures are caught here and recorded on the Video record as
 * `failed` with a readable message, so the job resolves cleanly (no dangling
 * rejection) and the client learns the outcome by polling `GET /api/videos/:id`.
 */
export class DownloadVideoJob implements IJob<DownloadVideoPayload, void> {
  public readonly name = 'download-video';

  constructor(
    private readonly videos: IVideoRepository,
    private readonly downloadService: IDownloadService,
    private readonly logger: ILogger,
  ) {}

  async handle(payload: DownloadVideoPayload): Promise<void> {
    const { videoId } = payload;
    const video = await this.videos.findById(videoId);
    if (!video) {
      this.logger.error('download.job.missing_video', { videoId });
      return;
    }

    await this.videos.update(videoId, {
      status: VideoStatus.Downloading,
      error: null,
    });

    try {
      const result = await this.downloadService.download({
        videoId,
        url: video.sourceUrl,
      });

      await this.videos.update(videoId, {
        status: VideoStatus.Downloaded,
        title: result.title,
        durationSec: result.durationSec,
        filePath: result.filePath,
        fileSizeBytes: result.fileSizeBytes,
        error: null,
      });
    } catch (err) {
      const message =
        err instanceof DownloadError
          ? `[${err.reason}] ${err.message}`
          : err instanceof Error
            ? err.message
            : String(err);

      this.logger.error('download.job.failed', { videoId, message });

      await this.videos.update(videoId, {
        status: VideoStatus.Failed,
        error: message,
      });
    }
  }
}
