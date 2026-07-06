/**
 * Domain model for a clip: a self-contained, viral-worthy moment detected inside
 * a source video's transcript.
 *
 * Framework-agnostic (no Express, no DB, no LLM types) so it can be shared by the
 * detection service, the repository, jobs, and the HTTP layer alike.
 */

import type { ClipMetadata } from './ClipMetadata.js';

/**
 * Lifecycle of a clip:
 *
 *   detected → cutting → cut → subtitling → subtitled → exporting → exported
 *                     ↘ cut_failed       ↘ subtitle_failed        ↘ export_failed
 *
 * A clip is born `detected` (Feature 3). FFmpeg cutting (Feature 4) moves it to
 * `cutting`, then `cut` (file on disk) or `cut_failed`. Subtitling (Feature 5)
 * moves a `cut` clip to `subtitling`, then `subtitled` (SRT + hardsub written)
 * or `subtitle_failed`. Export (Feature 6) moves a `subtitled` clip to
 * `exporting`, then `exported` (upload-ready folder) or `export_failed`.
 * Failures carry a reason in `Clip.error`. Steps are re-runnable from their
 * terminal states (`cut`/`cut_failed`, `subtitled`/`subtitle_failed`,
 * `exported`/`export_failed`).
 */
export const ClipStatus = {
  Detected: 'detected',
  Cutting: 'cutting',
  Cut: 'cut',
  CutFailed: 'cut_failed',
  Subtitling: 'subtitling',
  Subtitled: 'subtitled',
  SubtitleFailed: 'subtitle_failed',
  Exporting: 'exporting',
  Exported: 'exported',
  ExportFailed: 'export_failed',
} as const;

export type ClipStatus = (typeof ClipStatus)[keyof typeof ClipStatus];

export interface Clip {
  /** Stable identifier (UUID v4). */
  readonly id: string;
  /** Owning video's id. */
  readonly videoId: string;
  /** Short, curiosity-driven title suggested by the model. */
  title: string;
  /** Clip start offset in seconds, aligned to a transcript segment boundary. */
  startSec: number;
  /** Clip end offset in seconds, aligned to a transcript segment boundary. */
  endSec: number;
  /** Model's virality score, clamped to 0–10. */
  score: number;
  /** One-line justification for why this moment is compelling. */
  reason: string;
  /** Current position in the clip lifecycle. */
  status: ClipStatus;
  /** Absolute path to the cut media file, once available. */
  filePath: string | null;
  /** Size of the cut file in bytes, once available. */
  fileSizeBytes: number | null;
  /** Absolute path to the sidecar `.srt` subtitle file, once generated. */
  srtPath: string | null;
  /** Absolute path to the burned-in (hardsub) mp4, once generated. */
  subtitledFilePath: string | null;
  /** Absolute path to the clip's upload-ready export folder, once exported. */
  exportDir: string | null;
  /** Generated social metadata, once exported (null if generation was skipped). */
  metadata: ClipMetadata | null;
  /** Human-readable failure reason when a step fails (`*_failed` states). */
  error: string | null;
  readonly createdAt: Date;
}
