import type { Clip } from '../../models/Clip.js';
import type { ClipUpdate, IClipRepository } from './IClipRepository.js';

/**
 * Simple Map-backed clip store, keyed by videoId.
 *
 * Every read/write copies the clips so callers can never mutate stored state by
 * reference — the same guarantee a real database would give. Swappable for a
 * persistent implementation via {@link IClipRepository}.
 */
export class InMemoryClipRepository implements IClipRepository {
  private readonly store = new Map<string, Clip[]>();

  async saveAll(videoId: string, clips: Clip[]): Promise<void> {
    this.store.set(
      videoId,
      clips.map((clip) => ({ ...clip })),
    );
  }

  async findByVideoId(videoId: string): Promise<Clip[]> {
    const clips = this.store.get(videoId) ?? [];
    return clips.map((clip) => ({ ...clip }));
  }

  async findById(clipId: string): Promise<Clip | null> {
    for (const clips of this.store.values()) {
      const found = clips.find((clip) => clip.id === clipId);
      if (found) return { ...found };
    }
    return null;
  }

  async update(clipId: string, patch: ClipUpdate): Promise<Clip> {
    for (const clips of this.store.values()) {
      const index = clips.findIndex((clip) => clip.id === clipId);
      if (index === -1) continue;
      const updated: Clip = { ...clips[index]!, ...patch };
      clips[index] = updated;
      return { ...updated };
    }
    throw new Error(`Cannot update unknown clip: ${clipId}`);
  }

  async deleteByVideoId(videoId: string): Promise<void> {
    this.store.delete(videoId);
  }
}
