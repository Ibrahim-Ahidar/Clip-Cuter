/**
 * Domain model for a video's transcript.
 *
 * Framework-agnostic (no Express, no Whisper types): this is our normalized
 * shape, decoupled from whatever transcription tool produced it. The Whisper
 * service maps raw tool output into these types before anything else sees it.
 */

/**
 * A single timed chunk of speech.
 */
export interface TranscriptSegment {
  /** Zero-based position of this segment within the transcript. */
  index: number;
  /** Start time in seconds from the beginning of the media. */
  startSec: number;
  /** End time in seconds from the beginning of the media. */
  endSec: number;
  /** Spoken text for this segment (trimmed). */
  text: string;
}

export interface Transcript {
  /** The video this transcript belongs to. */
  videoId: string;
  /** Detected (or forced) language, ISO code such as `en`; `unknown` if absent. */
  language: string;
  /** Total transcribed duration in seconds (end of the last segment). */
  durationSec: number;
  segments: TranscriptSegment[];
  createdAt: Date;
}
