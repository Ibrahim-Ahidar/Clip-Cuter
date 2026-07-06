/**
 * Discriminated set of failure modes the downloader can produce.
 * Keeping them typed (instead of raw strings) lets callers branch on `reason`
 * and lets us surface a stable, machine-readable cause to the user.
 */
export type DownloadErrorReason =
  | 'YTDLP_NOT_FOUND'
  | 'INVALID_URL'
  | 'VIDEO_UNAVAILABLE'
  | 'DOWNLOAD_FAILED';

/**
 * Domain error for the download step. Framework-agnostic on purpose — the HTTP
 * layer never sees these directly; the background job records the message on the
 * Video record so the client can poll it.
 */
export class DownloadError extends Error {
  constructor(
    public readonly reason: DownloadErrorReason,
    message: string,
  ) {
    super(message);
    this.name = 'DownloadError';
  }
}
