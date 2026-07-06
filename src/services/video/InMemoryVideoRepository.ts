import { randomUUID } from 'node:crypto';
import { VideoStatus } from '../../models/Video.js';
import type { Video } from '../../models/Video.js';
import type {
  CreateVideoInput,
  IVideoRepository,
  VideoUpdate,
} from './IVideoRepository.js';

/**
 * Simple Map-backed repository.
 *
 * Adequate for local single-process use and tests. Every read returns a copy so
 * callers can never mutate stored state by reference — the same guarantee a real
 * database would give. Swappable for a persistent implementation via the
 * {@link IVideoRepository} interface.
 */
export class InMemoryVideoRepository implements IVideoRepository {
  private readonly store = new Map<string, Video>();

  async create(input: CreateVideoInput): Promise<Video> {
    const now = new Date();
    const video: Video = {
      id: randomUUID(),
      sourceUrl: input.sourceUrl,
      title: null,
      durationSec: null,
      filePath: null,
      fileSizeBytes: null,
      status: VideoStatus.Pending,
      error: null,
      createdAt: now,
      updatedAt: now,
    };
    this.store.set(video.id, video);
    return { ...video };
  }

  async findById(id: string): Promise<Video | null> {
    const video = this.store.get(id);
    return video ? { ...video } : null;
  }

  async findAll(): Promise<Video[]> {
    return [...this.store.values()]
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map((video) => ({ ...video }));
  }

  async update(id: string, patch: VideoUpdate): Promise<Video> {
    const existing = this.store.get(id);
    if (!existing) {
      throw new Error(`Cannot update unknown video: ${id}`);
    }
    const updated: Video = { ...existing, ...patch, updatedAt: new Date() };
    this.store.set(id, updated);
    return { ...updated };
  }
}
