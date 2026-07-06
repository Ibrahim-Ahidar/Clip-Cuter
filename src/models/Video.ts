/**
 * Domain model for a source video that flows through the clipping pipeline.
 *
 * This type is intentionally framework-agnostic (no Express, no DB types) so it
 * can be reused by services, jobs, the future SQLite/Prisma repository, and the
 * HTTP layer without coupling the domain to any of them.
 */

/**
 * Lifecycle of a video as it moves through the pipeline.
 *
 *   pending → downloading → downloaded → transcribing → transcribed
 *          → detecting_clips → clips_detected → cutting_clips → clips_cut
 *          → subtitling_clips → clips_subtitled → exporting_clips → exported
 *                        ↘ failed      ↙
 *
 * Any step can land in `failed` (with a reason in `Video.error`). Clip detection
 * may be (re)started from `transcribed` or `clips_detected`; clip cutting from
 * `clips_detected` or `clips_cut`; subtitling from `clips_cut` or
 * `clips_subtitled`; export from `clips_subtitled` or `exported`.
 */
export const VideoStatus = {
  Pending: 'pending',
  Downloading: 'downloading',
  Downloaded: 'downloaded',
  Transcribing: 'transcribing',
  Transcribed: 'transcribed',
  DetectingClips: 'detecting_clips',
  ClipsDetected: 'clips_detected',
  CuttingClips: 'cutting_clips',
  ClipsCut: 'clips_cut',
  SubtitlingClips: 'subtitling_clips',
  ClipsSubtitled: 'clips_subtitled',
  ExportingClips: 'exporting_clips',
  Exported: 'exported',
  Failed: 'failed',
} as const;

export type VideoStatus = (typeof VideoStatus)[keyof typeof VideoStatus];

export interface Video {
  /** Stable identifier (UUID v4). Also used as the on-disk folder name. */
  readonly id: string;
  /** The original URL requested by the user. */
  readonly sourceUrl: string;
  /** Human-readable title, populated after metadata is resolved. */
  title: string | null;
  /** Duration in seconds, populated after download. */
  durationSec: number | null;
  /** Absolute path to the downloaded media file, once available. */
  filePath: string | null;
  /** Size of the downloaded file in bytes, once available. */
  fileSizeBytes: number | null;
  /** Current position in the lifecycle. */
  status: VideoStatus;
  /** Human-readable failure reason when `status === 'failed'`. */
  error: string | null;
  readonly createdAt: Date;
  updatedAt: Date;
}
