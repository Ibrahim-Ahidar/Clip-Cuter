/**
 * Input for a single download operation.
 */
export interface DownloadRequest {
  /** Used to derive the on-disk destination via StoragePaths. */
  videoId: string;
  /** The source URL to fetch. */
  url: string;
  /** Optional progress callback (0–100), invoked as yt-dlp reports progress. */
  onProgress?: (percent: number) => void;
}

/**
 * What a successful download yields. These values are written back onto the
 * Video record by the caller.
 */
export interface DownloadResult {
  title: string;
  durationSec: number;
  filePath: string;
  fileSizeBytes: number;
}

/**
 * Abstraction over "get a media file for this URL onto local disk".
 *
 * The concrete implementation wraps yt-dlp today; anything else (a different
 * downloader, a stub in tests) can be dropped in via this interface.
 */
export interface IDownloadService {
  download(request: DownloadRequest): Promise<DownloadResult>;
}
