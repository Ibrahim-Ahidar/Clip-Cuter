/**
 * Discriminated failure modes for the subtitle step. Mirrors the other domain
 * errors so callers can branch on `reason` and surface a stable cause.
 */
export type SubtitleErrorReason =
  | 'NO_SEGMENTS_IN_RANGE'
  | 'SRT_WRITE_FAILED'
  | 'BURN_FAILED';

/**
 * Domain error for subtitling. Framework-agnostic; the HTTP layer never sees it
 * directly — the background job records the message on the failing clip.
 */
export class SubtitleError extends Error {
  constructor(
    public readonly reason: SubtitleErrorReason,
    message: string,
  ) {
    super(message);
    this.name = 'SubtitleError';
  }
}
