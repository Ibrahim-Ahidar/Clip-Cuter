/**
 * Discriminated failure modes for metadata generation. Mirrors the other domain
 * errors so callers can branch on `reason` and surface a stable cause.
 */
export type MetadataErrorReason = 'GENERATION_FAILED' | 'INVALID_OUTPUT';

/**
 * Domain error for social-metadata generation. Framework-agnostic; the export
 * service treats metadata as nice-to-have and downgrades this to a warning.
 */
export class MetadataError extends Error {
  constructor(
    public readonly reason: MetadataErrorReason,
    message: string,
  ) {
    super(message);
    this.name = 'MetadataError';
  }
}
