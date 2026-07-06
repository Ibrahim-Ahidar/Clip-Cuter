import type { Video } from '../../models/Video.js';

/**
 * Fields provided when a new video is first requested.
 */
export interface CreateVideoInput {
  sourceUrl: string;
}

/**
 * The mutable subset of a {@link Video} that a caller may patch. `id`,
 * `sourceUrl`, and `createdAt` are immutable; `updatedAt` is managed by the
 * repository itself.
 */
export type VideoUpdate = Partial<
  Pick<
    Video,
    'title' | 'durationSec' | 'filePath' | 'fileSizeBytes' | 'status' | 'error'
  >
>;

/**
 * Storage-agnostic persistence contract for videos.
 *
 * Depending on this interface (not a concrete store) lets us start with an
 * in-memory Map today and swap in SQLite + Prisma later without touching
 * controllers, jobs, or services.
 */
export interface IVideoRepository {
  create(input: CreateVideoInput): Promise<Video>;
  findById(id: string): Promise<Video | null>;
  findAll(): Promise<Video[]>;
  update(id: string, patch: VideoUpdate): Promise<Video>;
}
