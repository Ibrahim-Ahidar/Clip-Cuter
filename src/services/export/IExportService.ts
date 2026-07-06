import type { Clip } from '../../models/Clip.js';
import type { ClipMetadata } from '../../models/ClipMetadata.js';
import type { Transcript } from '../../models/Transcript.js';
import type { Video } from '../../models/Video.js';

export interface ExportClipResult {
  /** Absolute path to the clip's upload-ready export folder. */
  exportDir: string;
  /** Generated metadata, or null if generation was skipped/failed. */
  metadata: ClipMetadata | null;
}

/**
 * Assembles a single clip's upload-ready export folder: the final (vertical or
 * original) video, the subtitles sidecar, and — best-effort — social metadata.
 */
export interface IExportService {
  /**
   * Exports `clip` into its export folder. The video + subtitles are required
   * deliverables (failure throws {@link ExportError}); metadata is best-effort
   * (a failure is logged and `metadata: null` is returned).
   */
  exportClip(
    video: Video,
    clip: Clip,
    transcript: Transcript,
  ): Promise<ExportClipResult>;
}
