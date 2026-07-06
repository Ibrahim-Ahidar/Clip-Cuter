/**
 * Discriminated failure modes for clip detection. Mirrors the other domain
 * errors so the job can branch on `reason` and record a stable cause.
 */
export type ClipDetectionErrorReason =
  | 'NO_TRANSCRIPT'
  | 'NO_CLIPS_FOUND'
  | 'DETECTION_FAILED';

/**
 * Domain error for clip detection. Framework-agnostic; the HTTP layer never sees
 * it directly — the background job records the message on the Video record.
 */
export class ClipDetectionError extends Error {
  constructor(
    public readonly reason: ClipDetectionErrorReason,
    message: string,
  ) {
    super(message);
    this.name = 'ClipDetectionError';
  }
}
