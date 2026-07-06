/**
 * Discriminated failure modes for exporting a clip. `CONVERSION_FAILED` covers
 * the vertical re-encode; `COPY_FAILED` covers copying deliverables (video in
 * `original` mode, or the subtitles sidecar).
 */
export type ExportErrorReason = 'CONVERSION_FAILED' | 'COPY_FAILED';

/**
 * Domain error for clip export. Framework-agnostic; the export job records the
 * message on the Clip and marks it `export_failed`.
 */
export class ExportError extends Error {
  constructor(
    public readonly reason: ExportErrorReason,
    message: string,
  ) {
    super(message);
    this.name = 'ExportError';
  }
}
