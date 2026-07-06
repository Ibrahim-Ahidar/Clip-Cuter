import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { ILogger } from '../../interfaces/ILogger.js';
import type { Clip } from '../../models/Clip.js';
import type { Transcript, TranscriptSegment } from '../../models/Transcript.js';
import { FFmpegError } from '../ffmpeg/FFmpegError.js';
import type { IFFmpegService } from '../ffmpeg/IFFmpegService.js';
import type { IStoragePaths } from '../storage/StoragePaths.js';
import type { BurnInResult, ISubtitleService } from './ISubtitleService.js';
import { SubtitleError } from './SubtitleError.js';

/** Soft wrap width per subtitle line; kept to ≤2 lines for readability. */
const MAX_LINE_CHARS = 42;

/**
 * libass styling for the burned-in subtitles, tuned for short-form viewing:
 * large, bold, white text with a thick black outline sitting in the lower third
 * so it stays legible over busy footage and on muted mobile playback. Colours
 * are ASS `&HAABBGGRR` (white text, black outline); Alignment=2 is bottom-centre.
 */
const FORCE_STYLE = [
  'Fontname=Arial',
  'FontSize=18',
  'Bold=1',
  'PrimaryColour=&H00FFFFFF&',
  'OutlineColour=&H00000000&',
  'BorderStyle=1',
  'Outline=2',
  'Shadow=1',
  'Alignment=2',
  'MarginV=30',
].join(',');

/**
 * Generates clip subtitles: a clip-relative SRT sidecar and a burned-in hardsub.
 *
 * Delegates all process handling to {@link IFFmpegService} (spawn, progress,
 * verification live there once), so this service holds only subtitle-domain
 * logic. That's the cleaner split than a second spawn implementation here.
 */
export class SubtitleService implements ISubtitleService {
  constructor(
    private readonly ffmpeg: IFFmpegService,
    private readonly storagePaths: IStoragePaths,
    private readonly logger: ILogger,
  ) {}

  async generateSrt(clip: Clip, transcript: Transcript): Promise<string> {
    const cues = this.buildCues(clip, transcript.segments);
    if (cues.length === 0) {
      throw new SubtitleError(
        'NO_SEGMENTS_IN_RANGE',
        `No transcript segments overlap clip ${clip.id} [${clip.startSec}-${clip.endSec}].`,
      );
    }

    const srtPath = this.storagePaths.clipSrtPath(clip.videoId, clip.id);
    const body = this.renderSrt(cues);
    try {
      await this.storagePaths.ensureClipsDir(clip.videoId);
      await writeFile(srtPath, body, 'utf8');
    } catch (err) {
      throw new SubtitleError(
        'SRT_WRITE_FAILED',
        `Failed to write SRT for clip ${clip.id}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    this.logger.info('subtitles.srt.written', { clipId: clip.id, cues: cues.length });
    return srtPath;
  }

  async burnIn(clip: Clip): Promise<BurnInResult> {
    if (!clip.filePath) {
      throw new SubtitleError(
        'BURN_FAILED',
        `Clip ${clip.id} has no cut file to burn subtitles into.`,
      );
    }

    const srtPath = this.storagePaths.clipSrtPath(clip.videoId, clip.id);
    const outputPath = this.storagePaths.clipSubtitledPath(clip.videoId, clip.id);
    // Run ffmpeg from the clips directory and reference the SRT by its bare
    // filename, so the subtitles filter never sees a Windows absolute path.
    const cwd = this.storagePaths.clipsDir(clip.videoId);

    try {
      return await this.ffmpeg.burnSubtitles({
        inputPath: clip.filePath,
        srtFileName: path.basename(srtPath),
        outputPath,
        cwd,
        forceStyle: FORCE_STYLE,
      });
    } catch (err) {
      if (err instanceof FFmpegError) {
        throw new SubtitleError('BURN_FAILED', `[${err.reason}] ${err.message}`);
      }
      throw new SubtitleError(
        'BURN_FAILED',
        err instanceof Error ? err.message : String(err),
      );
    }
  }

  /**
   * Selects segments overlapping the clip, clamps them to the clip window, and
   * rebases their timing to clip-relative (0 = clip start). Zero-length results
   * after clamping are dropped.
   */
  private buildCues(
    clip: Clip,
    segments: TranscriptSegment[],
  ): Array<{ startSec: number; endSec: number; text: string }> {
    const cues: Array<{ startSec: number; endSec: number; text: string }> = [];
    for (const seg of segments) {
      const overlaps = seg.endSec > clip.startSec && seg.startSec < clip.endSec;
      if (!overlaps) continue;

      const clampedStart = Math.max(seg.startSec, clip.startSec);
      const clampedEnd = Math.min(seg.endSec, clip.endSec);
      const relStart = clampedStart - clip.startSec;
      const relEnd = clampedEnd - clip.startSec;
      const text = seg.text.trim();
      if (relEnd <= relStart || text.length === 0) continue;

      cues.push({ startSec: relStart, endSec: relEnd, text });
    }
    return cues;
  }

  private renderSrt(
    cues: Array<{ startSec: number; endSec: number; text: string }>,
  ): string {
    return (
      cues
        .map((cue, i) => {
          const range = `${formatSrtTime(cue.startSec)} --> ${formatSrtTime(cue.endSec)}`;
          return `${i + 1}\n${range}\n${wrapText(cue.text)}\n`;
        })
        .join('\n') + '\n'
    );
  }
}

/** Greedy word-wrap capped at two lines; overflow collapses onto line two. */
function wrapText(text: string, maxChars = MAX_LINE_CHARS): string {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (current === '') {
      current = word;
    } else if (`${current} ${word}`.length <= maxChars) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  if (lines.length <= 2) return lines.join('\n');
  return `${lines[0]}\n${lines.slice(1).join(' ')}`;
}

/** Formats seconds as SRT time `HH:MM:SS,mmm`. */
function formatSrtTime(totalSec: number): string {
  const ms = Math.max(0, Math.round(totalSec * 1000));
  const hours = Math.floor(ms / 3_600_000);
  const minutes = Math.floor((ms % 3_600_000) / 60_000);
  const seconds = Math.floor((ms % 60_000) / 1000);
  const millis = ms % 1000;
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)},${pad(millis, 3)}`;
}

function pad(value: number, width = 2): string {
  return value.toString().padStart(width, '0');
}
