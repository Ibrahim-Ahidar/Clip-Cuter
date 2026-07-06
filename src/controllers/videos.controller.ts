import { readFile } from 'node:fs/promises';
import { Router } from 'express';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { HttpStatus } from '../constants/index.js';
import type { IController } from '../interfaces/IController.js';
import type { JobRunner } from '../jobs/JobRunner.js';
import { VideoStatus } from '../models/Video.js';
import type { IClipRepository } from '../services/clips/IClipRepository.js';
import type { IStoragePaths } from '../services/storage/StoragePaths.js';
import type { IVideoRepository } from '../services/video/IVideoRepository.js';
import { AppError } from '../utils/AppError.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { validateRequest } from '../middleware/validateRequest.js';

const DOWNLOAD_VIDEO_JOB = 'download-video';
const TRANSCRIBE_VIDEO_JOB = 'transcribe-video';
const DETECT_CLIPS_JOB = 'detect-clips';
const CUT_CLIPS_JOB = 'cut-clips';
const SUBTITLE_CLIPS_JOB = 'subtitle-clips';
const EXPORT_CLIPS_JOB = 'export-clips';

/** States from which a transcription may be started or re-run. */
const TRANSCRIBABLE_STATUSES: ReadonlySet<VideoStatus> = new Set([
  VideoStatus.Downloaded,
  VideoStatus.Transcribed,
]);

/** States from which clip detection may be started or re-run. */
const CLIP_DETECTABLE_STATUSES: ReadonlySet<VideoStatus> = new Set([
  VideoStatus.Transcribed,
  VideoStatus.ClipsDetected,
]);

/** States from which clip cutting may be started or re-run. */
const CLIP_CUTTABLE_STATUSES: ReadonlySet<VideoStatus> = new Set([
  VideoStatus.ClipsDetected,
  VideoStatus.ClipsCut,
]);

/** States from which clip subtitling may be started or re-run. */
const CLIP_SUBTITLEABLE_STATUSES: ReadonlySet<VideoStatus> = new Set([
  VideoStatus.ClipsCut,
  VideoStatus.ClipsSubtitled,
]);

/** States from which clip export may be started or re-run. */
const CLIP_EXPORTABLE_STATUSES: ReadonlySet<VideoStatus> = new Set([
  VideoStatus.ClipsSubtitled,
  VideoStatus.Exported,
]);

/**
 * Accepts only well-formed http(s) URLs. We use a custom refinement rather than
 * a bare `z.url()` so the protocol constraint is explicit and version-stable.
 */
const createVideoSchema = z.object({
  url: z
    .string()
    .trim()
    .refine((value) => {
      try {
        const { protocol } = new URL(value);
        return protocol === 'http:' || protocol === 'https:';
      } catch {
        return false;
      }
    }, 'Must be a valid http(s) URL'),
});

const videoIdParamsSchema = z.object({
  id: z.string().min(1),
});

type CreateVideoBody = z.infer<typeof createVideoSchema>;
type VideoIdParams = z.infer<typeof videoIdParamsSchema>;

/**
 * HTTP surface for the download feature.
 *
 * The controller is a thin adapter: it validates input, delegates persistence to
 * the repository and long-running work to the JobRunner, and shapes responses.
 * It holds no business logic and depends only on interfaces (DI via constructor).
 */
export class VideosController implements IController {
  public readonly basePath = '/api/videos';

  constructor(
    private readonly videos: IVideoRepository,
    private readonly jobRunner: JobRunner,
    private readonly storagePaths: IStoragePaths,
    private readonly clips: IClipRepository,
  ) {}

  register(): Router {
    const router = Router();

    router.post(
      '/',
      validateRequest({ body: createVideoSchema }),
      asyncHandler(this.create),
    );
    router.get('/', asyncHandler(this.list));
    router.get(
      '/:id',
      validateRequest({ params: videoIdParamsSchema }),
      asyncHandler(this.getOne),
    );
    router.post(
      '/:id/transcribe',
      validateRequest({ params: videoIdParamsSchema }),
      asyncHandler(this.transcribe),
    );
    router.get(
      '/:id/transcript',
      validateRequest({ params: videoIdParamsSchema }),
      asyncHandler(this.getTranscript),
    );
    router.post(
      '/:id/detect-clips',
      validateRequest({ params: videoIdParamsSchema }),
      asyncHandler(this.detectClips),
    );
    router.get(
      '/:id/clips',
      validateRequest({ params: videoIdParamsSchema }),
      asyncHandler(this.getClips),
    );
    router.post(
      '/:id/cut-clips',
      validateRequest({ params: videoIdParamsSchema }),
      asyncHandler(this.cutClips),
    );
    router.post(
      '/:id/subtitle-clips',
      validateRequest({ params: videoIdParamsSchema }),
      asyncHandler(this.subtitleClips),
    );
    router.post(
      '/:id/export-clips',
      validateRequest({ params: videoIdParamsSchema }),
      asyncHandler(this.exportClips),
    );
    router.get(
      '/:id/exports',
      validateRequest({ params: videoIdParamsSchema }),
      asyncHandler(this.getExports),
    );

    return router;
  }

  /**
   * Registers the video as `pending`, kicks off the download in the background
   * (the request does NOT await it), and returns 202 Accepted immediately.
   */
  private readonly create = async (
    req: Request,
    res: Response,
  ): Promise<void> => {
    const { url } = req.body as CreateVideoBody;
    const video = await this.videos.create({ sourceUrl: url });

    // Fire-and-forget: the job records success/failure on the Video record.
    // The `.catch` guards only against programmer errors (e.g. unregistered
    // job), since operational failures are handled inside the job itself.
    void this.jobRunner.run(DOWNLOAD_VIDEO_JOB, { videoId: video.id }).catch(
      (err: unknown) => {
        req.logger.error('videos.download.dispatch_failed', {
          videoId: video.id,
          message: err instanceof Error ? err.message : String(err),
        });
      },
    );

    ApiResponse.send(res, HttpStatus.ACCEPTED, {
      id: video.id,
      status: video.status,
    });
  };

  private readonly list = async (
    _req: Request,
    res: Response,
  ): Promise<void> => {
    const videos = await this.videos.findAll();
    ApiResponse.ok(res, videos);
  };

  private readonly getOne = async (
    req: Request,
    res: Response,
  ): Promise<void> => {
    const { id } = req.params as VideoIdParams;
    const video = await this.videos.findById(id);
    if (!video) {
      throw AppError.notFound(`Video not found: ${id}`);
    }
    ApiResponse.ok(res, video);
  };

  /**
   * Starts transcription. 404 if the id is unknown, 409 if the video isn't in a
   * transcribable state; otherwise dispatches the job fire-and-forget and
   * returns 202 with the operation's target status.
   */
  private readonly transcribe = async (
    req: Request,
    res: Response,
  ): Promise<void> => {
    const { id } = req.params as VideoIdParams;
    const video = await this.videos.findById(id);
    if (!video) {
      throw AppError.notFound(`Video not found: ${id}`);
    }
    if (!TRANSCRIBABLE_STATUSES.has(video.status) || !video.filePath) {
      throw AppError.conflict(
        `Video ${id} is not transcribable in status "${video.status}".`,
      );
    }

    void this.jobRunner
      .run(TRANSCRIBE_VIDEO_JOB, { videoId: video.id })
      .catch((err: unknown) => {
        req.logger.error('videos.transcribe.dispatch_failed', {
          videoId: video.id,
          message: err instanceof Error ? err.message : String(err),
        });
      });

    ApiResponse.send(res, HttpStatus.ACCEPTED, {
      id: video.id,
      status: VideoStatus.Transcribing,
    });
  };

  /**
   * Returns the persisted transcript. 404 if the id is unknown, not yet
   * transcribed, or the file is missing on disk.
   */
  private readonly getTranscript = async (
    req: Request,
    res: Response,
  ): Promise<void> => {
    const { id } = req.params as VideoIdParams;
    const video = await this.videos.findById(id);
    if (!video) {
      throw AppError.notFound(`Video not found: ${id}`);
    }
    if (video.status !== VideoStatus.Transcribed) {
      throw AppError.notFound(`Transcript not available for video ${id}.`);
    }

    const transcriptPath = this.storagePaths.transcriptPath(id);
    let transcript: unknown;
    try {
      transcript = JSON.parse(await readFile(transcriptPath, 'utf8'));
    } catch {
      throw AppError.notFound(`Transcript file missing for video ${id}.`);
    }

    ApiResponse.ok(res, transcript);
  };

  /**
   * Starts clip detection. 404 if the id is unknown, 409 if the video isn't in a
   * detectable state; otherwise dispatches the job fire-and-forget and returns
   * 202 with the operation's target status.
   */
  private readonly detectClips = async (
    req: Request,
    res: Response,
  ): Promise<void> => {
    const { id } = req.params as VideoIdParams;
    const video = await this.videos.findById(id);
    if (!video) {
      throw AppError.notFound(`Video not found: ${id}`);
    }
    if (!CLIP_DETECTABLE_STATUSES.has(video.status)) {
      throw AppError.conflict(
        `Video ${id} is not ready for clip detection in status "${video.status}".`,
      );
    }

    void this.jobRunner
      .run(DETECT_CLIPS_JOB, { videoId: video.id })
      .catch((err: unknown) => {
        req.logger.error('videos.detect_clips.dispatch_failed', {
          videoId: video.id,
          message: err instanceof Error ? err.message : String(err),
        });
      });

    ApiResponse.send(res, HttpStatus.ACCEPTED, {
      id: video.id,
      status: VideoStatus.DetectingClips,
    });
  };

  /**
   * Returns the detected clips for a video. 404 if the id is unknown or no clips
   * have been detected yet.
   */
  private readonly getClips = async (
    req: Request,
    res: Response,
  ): Promise<void> => {
    const { id } = req.params as VideoIdParams;
    const video = await this.videos.findById(id);
    if (!video) {
      throw AppError.notFound(`Video not found: ${id}`);
    }

    const clips = await this.clips.findByVideoId(id);
    if (clips.length === 0) {
      throw AppError.notFound(`No clips detected for video ${id}.`);
    }

    ApiResponse.ok(res, clips);
  };

  /**
   * Starts clip cutting. 404 if the id is unknown, 409 if the video isn't in a
   * cuttable state; otherwise dispatches the job fire-and-forget and returns 202
   * with the operation's target status.
   */
  private readonly cutClips = async (
    req: Request,
    res: Response,
  ): Promise<void> => {
    const { id } = req.params as VideoIdParams;
    const video = await this.videos.findById(id);
    if (!video) {
      throw AppError.notFound(`Video not found: ${id}`);
    }
    if (!CLIP_CUTTABLE_STATUSES.has(video.status)) {
      throw AppError.conflict(
        `Video ${id} is not ready for clip cutting in status "${video.status}".`,
      );
    }

    void this.jobRunner
      .run(CUT_CLIPS_JOB, { videoId: video.id })
      .catch((err: unknown) => {
        req.logger.error('videos.cut_clips.dispatch_failed', {
          videoId: video.id,
          message: err instanceof Error ? err.message : String(err),
        });
      });

    ApiResponse.send(res, HttpStatus.ACCEPTED, {
      id: video.id,
      status: VideoStatus.CuttingClips,
    });
  };

  /**
   * Starts subtitling. 404 if the id is unknown, 409 if the video isn't in a
   * subtitleable state; otherwise dispatches the job fire-and-forget and returns
   * 202 with the operation's target status.
   */
  private readonly subtitleClips = async (
    req: Request,
    res: Response,
  ): Promise<void> => {
    const { id } = req.params as VideoIdParams;
    const video = await this.videos.findById(id);
    if (!video) {
      throw AppError.notFound(`Video not found: ${id}`);
    }
    if (!CLIP_SUBTITLEABLE_STATUSES.has(video.status)) {
      throw AppError.conflict(
        `Video ${id} is not ready for subtitling in status "${video.status}".`,
      );
    }

    void this.jobRunner
      .run(SUBTITLE_CLIPS_JOB, { videoId: video.id })
      .catch((err: unknown) => {
        req.logger.error('videos.subtitle_clips.dispatch_failed', {
          videoId: video.id,
          message: err instanceof Error ? err.message : String(err),
        });
      });

    ApiResponse.send(res, HttpStatus.ACCEPTED, {
      id: video.id,
      status: VideoStatus.SubtitlingClips,
    });
  };

  /**
   * Starts export. 404 if the id is unknown, 409 if the video isn't in an
   * exportable state; otherwise dispatches the job fire-and-forget and returns
   * 202 with the operation's target status.
   */
  private readonly exportClips = async (
    req: Request,
    res: Response,
  ): Promise<void> => {
    const { id } = req.params as VideoIdParams;
    const video = await this.videos.findById(id);
    if (!video) {
      throw AppError.notFound(`Video not found: ${id}`);
    }
    if (!CLIP_EXPORTABLE_STATUSES.has(video.status)) {
      throw AppError.conflict(
        `Video ${id} is not ready for export in status "${video.status}".`,
      );
    }

    void this.jobRunner
      .run(EXPORT_CLIPS_JOB, { videoId: video.id })
      .catch((err: unknown) => {
        req.logger.error('videos.export_clips.dispatch_failed', {
          videoId: video.id,
          message: err instanceof Error ? err.message : String(err),
        });
      });

    ApiResponse.send(res, HttpStatus.ACCEPTED, {
      id: video.id,
      status: VideoStatus.ExportingClips,
    });
  };

  /**
   * Returns per-clip export info (id, title, status, exportDir, metadata) for a
   * video. 404 if the id is unknown.
   */
  private readonly getExports = async (
    req: Request,
    res: Response,
  ): Promise<void> => {
    const { id } = req.params as VideoIdParams;
    const video = await this.videos.findById(id);
    if (!video) {
      throw AppError.notFound(`Video not found: ${id}`);
    }

    const clips = await this.clips.findByVideoId(id);
    const exports = clips.map((clip) => ({
      clipId: clip.id,
      title: clip.title,
      status: clip.status,
      exportDir: clip.exportDir,
      metadata: clip.metadata,
    }));

    ApiResponse.ok(res, exports);
  };
}
