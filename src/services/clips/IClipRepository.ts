import type { Clip } from '../../models/Clip.js';

/**
 * The mutable subset of a {@link Clip} a caller may patch. Identity and
 * detection fields are immutable here; cutting only ever changes lifecycle
 * status and the resulting file metadata.
 */
export type ClipUpdate = Partial<
  Pick<
    Clip,
    | 'status'
    | 'filePath'
    | 'fileSizeBytes'
    | 'srtPath'
    | 'subtitledFilePath'
    | 'exportDir'
    | 'metadata'
    | 'error'
  >
>;

/**
 * Storage-agnostic persistence contract for clips.
 *
 * Detection re-runs fully replace a video's clips (`saveAll`); cutting patches
 * individual clips in place (`update`). Starts in-memory today, swappable for
 * SQLite later without touching jobs or controllers.
 */
export interface IClipRepository {
  /** Replaces any existing clips for the video with the given list. */
  saveAll(videoId: string, clips: Clip[]): Promise<void>;
  /** Returns the clips for a video (empty array if none), score-descending. */
  findByVideoId(videoId: string): Promise<Clip[]>;
  /** Returns a single clip by its id, or null if unknown. */
  findById(clipId: string): Promise<Clip | null>;
  /** Patches a single clip by id and returns the updated copy. */
  update(clipId: string, patch: ClipUpdate): Promise<Clip>;
  /** Removes all clips for a video. */
  deleteByVideoId(videoId: string): Promise<void>;
}
