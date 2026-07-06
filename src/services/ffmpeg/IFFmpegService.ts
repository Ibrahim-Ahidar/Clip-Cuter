export interface CutRequest {
  /** Absolute path to the source media. */
  inputPath: string;
  /** Absolute path where the cut clip should be written. */
  outputPath: string;
  /** Clip start offset in seconds from the beginning of the source. */
  startSec: number;
  /** Clip end offset in seconds from the beginning of the source. */
  endSec: number;
}

export interface CutResult {
  /** Size of the produced clip file in bytes. */
  fileSizeBytes: number;
}

export interface BurnSubtitlesRequest {
  /** Absolute path to the source media (the already-cut clip). */
  inputPath: string;
  /**
   * SRT filename RELATIVE to `cwd` (never an absolute path). The ffmpeg
   * `subtitles` filter parses its argument, and a Windows absolute path breaks
   * on the drive colon / backslashes — see {@link IFFmpegService.burnSubtitles}.
   */
  srtFileName: string;
  /** Absolute path where the burned-in output should be written. */
  outputPath: string;
  /** Working directory the child process runs in (must contain the SRT). */
  cwd: string;
  /** libass `force_style` string; the *caller* owns styling decisions. */
  forceStyle: string;
}

export interface ToVerticalRequest {
  /** Absolute path to the source media (typically the subtitled clip). */
  inputPath: string;
  /** Absolute path where the 1080x1920 output should be written. */
  outputPath: string;
}

/**
 * Narrow, clip-agnostic wrapper around the FFmpeg toolchain.
 *
 * Knows nothing about clips, videos, or repositories: it cuts a time range out
 * of one file into another, burns subtitles into a file, and can probe a file's
 * duration. This keeps the concrete ffmpeg/ffprobe invocation swappable and the
 * cutting/subtitling jobs testable.
 */
export interface IFFmpegService {
  /**
   * Cuts `[startSec, endSec)` from `inputPath` into `outputPath` (re-encoded for
   * frame accuracy) and verifies the result. Throws {@link FFmpegError}.
   */
  cut(request: CutRequest): Promise<CutResult>;
  /**
   * Re-encodes `inputPath` with the given SRT burned into the video via the
   * `subtitles` filter, writing `outputPath`, then verifies the result.
   *
   * WINDOWS PATH GOTCHA: the `subtitles=` filter can't take a Windows absolute
   * path (the `C:` colon and backslashes confuse the filtergraph parser). We
   * sidestep escaping entirely by running the process with `cwd` set to the
   * clip's directory and passing only the relative `srtFileName`. Throws
   * {@link FFmpegError}.
   */
  burnSubtitles(request: BurnSubtitlesRequest): Promise<CutResult>;
  /**
   * Re-encodes `inputPath` into a 1080x1920 (9:16) short — the frame scaled to
   * fit width, centered over a blurred, zoomed copy of itself — and verifies the
   * result. Throws {@link FFmpegError}.
   */
  toVertical(request: ToVerticalRequest): Promise<CutResult>;
  /** Returns a media file's duration in seconds (via ffprobe). */
  probeDuration(filePath: string): Promise<number>;
}
