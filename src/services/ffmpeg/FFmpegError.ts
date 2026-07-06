/**
 * Discriminated failure modes for the FFmpeg step. Mirrors the other domain
 * errors so callers can branch on `reason` and surface a stable cause.
 */
export type FFmpegErrorReason =
  | 'FFMPEG_NOT_FOUND'
  | 'CUT_FAILED'
  | 'OUTPUT_INVALID';

/**
 * Domain error for clip cutting. Framework-agnostic; the HTTP layer never sees
 * it directly — the background job records the message on the failing clip.
 */
export class FFmpegError extends Error {
  constructor(
    public readonly reason: FFmpegErrorReason,
    message: string,
  ) {
    super(message);
    this.name = 'FFmpegError';
  }
}
