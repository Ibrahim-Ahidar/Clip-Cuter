import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { Router } from 'express';
import type { Request, Response } from 'express';
import { z } from 'zod';
import type { IController } from '../interfaces/IController.js';
import type { Clip } from '../models/Clip.js';
import type { IClipRepository } from '../services/clips/IClipRepository.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { validateRequest } from '../middleware/validateRequest.js';

const clipIdParamsSchema = z.object({
  clipId: z.string().min(1),
});

const fileQuerySchema = z.object({
  variant: z.enum(['raw', 'subtitled']).default('raw'),
});

type ClipIdParams = z.infer<typeof clipIdParamsSchema>;
type FileQuery = z.infer<typeof fileQuerySchema>;

/**
 * HTTP surface for individual clips.
 *
 * Kept separate from the videos controller because these routes are addressed by
 * clip id (not video id) and live under `/api/clips`. Thin adapter: it resolves
 * the clip, checks the file exists, and streams it — no business logic.
 */
export class ClipsController implements IController {
  public readonly basePath = '/api/clips';

  constructor(private readonly clips: IClipRepository) {}

  register(): Router {
    const router = Router();

    router.get(
      '/:clipId/file',
      validateRequest({ params: clipIdParamsSchema, query: fileQuerySchema }),
      asyncHandler(this.getFile),
    );

    return router;
  }

  /**
   * Streams a clip's mp4 — the raw cut (`?variant=raw`, default) or the burned-in
   * hardsub (`?variant=subtitled`). 404 if the clip is unknown, the requested
   * variant hasn't been produced, or its file is missing on disk.
   *
   * We pipe an `fs` read stream rather than `res.sendFile`: the media lives under
   * a dot-directory (`~/.ai-clipper`), and Express's `sendFile` (via `send`)
   * refuses to serve any path containing a dotfile segment. Streaming also lets
   * us honour HTTP Range requests so browser players can seek.
   */
  private readonly getFile = async (
    req: Request,
    res: Response,
  ): Promise<void> => {
    const { clipId } = req.params as ClipIdParams;
    const { variant } = req.query as unknown as FileQuery;

    const clip = await this.clips.findById(clipId);
    if (!clip) {
      throw AppError.notFound(`Clip not found: ${clipId}`);
    }

    const filePath = this.resolveVariantPath(clip, variant);
    let size: number;
    try {
      ({ size } = await stat(filePath));
    } catch {
      throw AppError.notFound(
        `Clip ${clipId} (${variant}) file missing on disk.`,
      );
    }

    await this.stream(req, res, filePath, size);
  };

  /** Picks the file for the requested variant, 404-ing if it isn't ready. */
  private resolveVariantPath(clip: Clip, variant: FileQuery['variant']): string {
    if (variant === 'subtitled') {
      if (!clip.subtitledFilePath) {
        throw AppError.notFound(`Clip ${clip.id} has not been subtitled yet.`);
      }
      return clip.subtitledFilePath;
    }
    if (!clip.filePath) {
      throw AppError.notFound(`Clip ${clip.id} has not been cut yet.`);
    }
    return clip.filePath;
  }

  /**
   * Streams the file, honouring a `Range` header when present (206 + partial
   * stream) so `<video>` elements can seek; otherwise a full 200 response.
   */
  private async stream(
    req: Request,
    res: Response,
    filePath: string,
    size: number,
  ): Promise<void> {
    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('Accept-Ranges', 'bytes');

    const range = parseRange(req.headers.range, size);

    if (range === 'unsatisfiable') {
      res.setHeader('Content-Range', `bytes */${size}`);
      res.status(416).end();
      return;
    }

    const { start, end } =
      range ?? { start: 0, end: size - 1 };

    if (range) {
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
    }
    res.setHeader('Content-Length', (end - start + 1).toString());

    await new Promise<void>((resolve, reject) => {
      const stream = createReadStream(filePath, { start, end });
      stream.on('error', reject);
      stream.on('end', resolve);
      res.on('close', resolve);
      stream.pipe(res);
    });
  }
}

/**
 * Parses a `Range: bytes=start-end` header against the file size.
 * Returns the byte range, `null` when there's no (usable) range header, or
 * `'unsatisfiable'` when a range is present but out of bounds (→ 416).
 */
function parseRange(
  header: string | undefined,
  size: number,
): { start: number; end: number } | 'unsatisfiable' | null {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return null;

  const startStr = match[1] ?? '';
  const endStr = match[2] ?? '';
  if (startStr === '' && endStr === '') return null;

  let start: number;
  let end: number;
  if (startStr === '') {
    // Suffix range: the last N bytes.
    const suffix = Number(endStr);
    if (!Number.isFinite(suffix) || suffix <= 0) return 'unsatisfiable';
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(startStr);
    end = endStr === '' ? size - 1 : Number(endStr);
  }

  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  if (start > end || start < 0 || end >= size) return 'unsatisfiable';
  return { start, end };
}
