import type { Clip } from '../../models/Clip.js';
import type { Transcript } from '../../models/Transcript.js';

export interface BurnInResult {
  /** Size of the produced hardsub file in bytes. */
  fileSizeBytes: number;
}

/**
 * Produces subtitles for a cut clip.
 *
 * Owns the subtitle *domain* logic — which transcript segments belong to a clip,
 * clip-relative timing, SRT formatting, and hardsub styling — while delegating
 * the raw ffmpeg invocation to {@link IFFmpegService}. The clip must already be
 * cut (have a `filePath`) before either method is called.
 */
export interface ISubtitleService {
  /**
   * Writes a clip-relative `.srt` (segments overlapping the clip, clamped to its
   * range and offset by −startSec) and returns its path. Throws
   * {@link SubtitleError} if no transcript segment overlaps the clip.
   */
  generateSrt(clip: Clip, transcript: Transcript): Promise<string>;
  /**
   * Burns the clip's SRT into a styled hardsub mp4 and returns its size. Throws
   * {@link SubtitleError}.
   */
  burnIn(clip: Clip): Promise<BurnInResult>;
}
