/**
 * Discriminated failure modes for the transcription step. Mirrors the pattern of
 * `DownloadError` so callers can branch on `reason` and surface a stable cause.
 */
export type TranscriptionErrorReason =
  | 'WHISPER_NOT_FOUND'
  | 'TRANSCRIPTION_FAILED'
  | 'OUTPUT_UNREADABLE';

/**
 * Domain error for transcription. Framework-agnostic; the HTTP layer never sees
 * it directly — the background job records the message on the Video record.
 */
export class TranscriptionError extends Error {
  constructor(
    public readonly reason: TranscriptionErrorReason,
    message: string,
  ) {
    super(message);
    this.name = 'TranscriptionError';
  }
}
