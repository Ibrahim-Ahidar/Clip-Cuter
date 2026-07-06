import { spawn } from 'node:child_process';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import type { ILogger } from '../../interfaces/ILogger.js';
import { FFmpegError } from './FFmpegError.js';
import type {
  BurnSubtitlesRequest,
  CutRequest,
  CutResult,
  IFFmpegService,
  ToVerticalRequest,
} from './IFFmpegService.js';

/**
 * filter_complex for the "Shorts" look: a blurred, zoomed copy of the frame
 * fills the 1080x1920 canvas as a background, with the original frame scaled to
 * full width and centered on top. `scale=1080:-2` keeps even dimensions (libx264
 * requires them).
 */
const VERTICAL_FILTER =
  '[0:v]scale=1080:1920:force_original_aspect_ratio=increase,' +
  'crop=1080:1920,boxblur=20:5[bg];' +
  '[0:v]scale=1080:-2[fg];' +
  '[bg][fg]overlay=(W-w)/2:(H-h)/2';

/** Matches ffmpeg's `time=HH:MM:SS.xx` (or `time=N.xx`) stat lines. */
const TIME_RE = /time=(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/;
const STDERR_TAIL_LIMIT = 2000;
/** Max acceptable difference between requested and produced clip duration. */
const DURATION_TOLERANCE_SEC = 1;

/**
 * Cuts clips with FFmpeg and verifies them with ffprobe.
 *
 * Design choices:
 *  - **Re-encode, never stream-copy.** `-c copy` can only cut on keyframes, so a
 *    requested start can slip several seconds to the previous keyframe — fatal
 *    for a hook. Re-encoding with libx264 makes the cut frame-accurate at the
 *    exact requested timestamp.
 *  - **`-ss` BEFORE `-i` (fast input seeking).** ffmpeg jumps to the nearest
 *    keyframe before the seek point and decodes forward, which is far faster than
 *    output seeking that decodes the whole file. Because we re-encode, the output
 *    is still accurate to the requested start.
 *  - **`-t <duration>` instead of `-to <end>`.** With input seeking the input
 *    timestamps are rebased to 0 at the seek point, so an output `-to <end>`
 *    would be measured from that new zero and cut the wrong length. Expressing
 *    the clip *length* as `-t (end - start)` is unambiguous and correct.
 *  - **spawn with an args array, `shell: false`**: paths are passed as discrete
 *    argv entries, so there is no shell to interpret them.
 */
export class FFmpegService implements IFFmpegService {
  private readonly ffmpegBin: string;
  private readonly ffprobeBin: string;

  constructor(
    private readonly logger: ILogger,
    ffmpegLocation = '',
  ) {
    this.ffmpegBin = resolveBinary('ffmpeg', ffmpegLocation);
    this.ffprobeBin = resolveBinary('ffprobe', ffmpegLocation);
  }

  async cut(request: CutRequest): Promise<CutResult> {
    const { inputPath, outputPath, startSec, endSec } = request;
    const duration = endSec - startSec;
    if (duration <= 0) {
      throw new FFmpegError(
        'CUT_FAILED',
        `Invalid clip range: startSec (${startSec}) >= endSec (${endSec}).`,
      );
    }

    const args = [
      '-nostdin',
      '-hide_banner',
      '-loglevel',
      'error',
      '-stats',
      '-y',
      '-ss',
      startSec.toString(),
      '-i',
      inputPath,
      '-t',
      duration.toString(),
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '20',
      '-c:a',
      'aac',
      '-b:a',
      '128k',
      '-movflags',
      '+faststart',
      outputPath,
    ];

    this.logger.info('ffmpeg.cut.started', { outputPath, startSec, endSec });
    await this.runFfmpeg(args, duration, { label: 'ffmpeg.cut' });

    const fileSizeBytes = await this.verifyOutput(outputPath, duration);
    this.logger.info('ffmpeg.cut.finished', { outputPath, fileSizeBytes });
    return { fileSizeBytes };
  }

  async burnSubtitles(request: BurnSubtitlesRequest): Promise<CutResult> {
    const { inputPath, srtFileName, outputPath, cwd, forceStyle } = request;

    // The burned output should match the source clip's length; probe it so we
    // can both log progress and verify the result against the same target.
    const duration = await this.probeDuration(inputPath);

    // Filter value quoting: commas separate filters in a filtergraph and colons
    // separate a filter's options, so force_style (which contains both) must be
    // wrapped in single quotes *inside the argument*. These quotes are literal
    // characters here — we spawn without a shell, so nothing else strips them.
    const filter = `subtitles=${srtFileName}:force_style='${forceStyle}'`;

    const args = [
      '-nostdin',
      '-hide_banner',
      '-loglevel',
      'error',
      '-stats',
      '-y',
      '-i',
      inputPath,
      '-vf',
      filter,
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '20',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'copy',
      '-movflags',
      '+faststart',
      outputPath,
    ];

    this.logger.info('ffmpeg.burn.started', { outputPath, srtFileName });
    await this.runFfmpeg(args, duration, { cwd, label: 'ffmpeg.burn' });

    const fileSizeBytes = await this.verifyOutput(outputPath, duration);
    this.logger.info('ffmpeg.burn.finished', { outputPath, fileSizeBytes });
    return { fileSizeBytes };
  }

  async toVertical(request: ToVerticalRequest): Promise<CutResult> {
    const { inputPath, outputPath } = request;
    const duration = await this.probeDuration(inputPath);

    const args = [
      '-nostdin',
      '-hide_banner',
      '-loglevel',
      'error',
      '-stats',
      '-y',
      '-i',
      inputPath,
      '-filter_complex',
      VERTICAL_FILTER,
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '20',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'copy',
      '-movflags',
      '+faststart',
      outputPath,
    ];

    this.logger.info('ffmpeg.vertical.started', { outputPath });
    await this.runFfmpeg(args, duration, { label: 'ffmpeg.vertical' });

    const fileSizeBytes = await this.verifyOutput(outputPath, duration);
    this.logger.info('ffmpeg.vertical.finished', { outputPath, fileSizeBytes });
    return { fileSizeBytes };
  }

  async probeDuration(filePath: string): Promise<number> {
    const args = [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'default=noprint_wrappers=1:nokey=1',
      filePath,
    ];

    const stdout = await this.runFfprobe(args);
    const seconds = Number.parseFloat(stdout.trim());
    if (!Number.isFinite(seconds)) {
      throw new FFmpegError(
        'OUTPUT_INVALID',
        `ffprobe returned no readable duration for "${filePath}".`,
      );
    }
    return seconds;
  }

  /**
   * Shared ffmpeg runner: spawns the process, parses `time=` progress from
   * stderr (throttled to 10% buckets), and resolves/rejects on exit. `cwd` lets
   * callers run the process from a specific directory (needed by the subtitles
   * filter); `label` namespaces the progress log event.
   */
  private runFfmpeg(
    args: string[],
    durationSec: number,
    opts: { cwd?: string; label?: string } = {},
  ): Promise<void> {
    const label = opts.label ?? 'ffmpeg';
    return new Promise<void>((resolve, reject) => {
      const child = spawn(this.ffmpegBin, args, {
        windowsHide: true,
        cwd: opts.cwd,
      });

      let stderrTail = '';
      let lastBucket = -1;

      child.stderr.on('data', (chunk: Buffer) => {
        const text = chunk.toString();
        stderrTail = (stderrTail + text).slice(-STDERR_TAIL_LIMIT);

        for (const line of text.split(/\r?\n|\r/)) {
          const seconds = parseTime(line);
          if (seconds === null) continue;
          const percent =
            durationSec > 0
              ? Math.min(100, (seconds / durationSec) * 100)
              : 0;
          const bucket = Math.floor(percent / 10);
          if (bucket !== lastBucket) {
            lastBucket = bucket;
            this.logger.info(`${label}.progress`, {
              percent: Math.round(percent),
            });
          }
        }
      });

      child.on('error', (err: NodeJS.ErrnoException) => {
        reject(this.spawnError(err));
      });

      child.on('close', (code) => {
        if (code === 0) {
          resolve();
          return;
        }
        reject(
          new FFmpegError(
            'CUT_FAILED',
            `ffmpeg exited with code ${code ?? 'null'}: ${lastLine(stderrTail)}`,
          ),
        );
      });
    });
  }

  private runFfprobe(args: string[]): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      const child = spawn(this.ffprobeBin, args, { windowsHide: true });

      let stdout = '';
      let stderrTail = '';

      child.stdout.on('data', (chunk: Buffer) => {
        stdout += chunk.toString();
      });
      child.stderr.on('data', (chunk: Buffer) => {
        stderrTail = (stderrTail + chunk.toString()).slice(-STDERR_TAIL_LIMIT);
      });

      child.on('error', (err: NodeJS.ErrnoException) => {
        reject(this.spawnError(err));
      });

      child.on('close', (code) => {
        if (code === 0) {
          resolve(stdout);
          return;
        }
        reject(
          new FFmpegError(
            'OUTPUT_INVALID',
            `ffprobe exited with code ${code ?? 'null'}: ${lastLine(stderrTail)}`,
          ),
        );
      });
    });
  }

  /** Confirms the output exists, is non-empty, and has ~the expected length. */
  private async verifyOutput(
    outputPath: string,
    expectedDuration: number,
  ): Promise<number> {
    let size: number;
    try {
      ({ size } = await stat(outputPath));
    } catch {
      throw new FFmpegError(
        'OUTPUT_INVALID',
        `ffmpeg reported success but no output file exists at "${outputPath}".`,
      );
    }
    if (size <= 0) {
      throw new FFmpegError(
        'OUTPUT_INVALID',
        `Output file is empty: "${outputPath}".`,
      );
    }

    const actualDuration = await this.probeDuration(outputPath);
    if (Math.abs(actualDuration - expectedDuration) > DURATION_TOLERANCE_SEC) {
      throw new FFmpegError(
        'OUTPUT_INVALID',
        `Output duration ${actualDuration.toFixed(2)}s differs from requested ` +
          `${expectedDuration.toFixed(2)}s by more than ${DURATION_TOLERANCE_SEC}s.`,
      );
    }
    return size;
  }

  private spawnError(err: NodeJS.ErrnoException): FFmpegError {
    if (err.code === 'ENOENT') {
      return new FFmpegError(
        'FFMPEG_NOT_FOUND',
        `FFmpeg binary not found (looked for "${this.ffmpegBin}" / "${this.ffprobeBin}"). ` +
          'Install FFmpeg or set FFMPEG_LOCATION to the directory containing it.',
      );
    }
    return new FFmpegError('CUT_FAILED', err.message);
  }
}

/**
 * Resolves a tool binary. When a location is configured we join it with the
 * platform-appropriate filename; otherwise we rely on PATH.
 */
function resolveBinary(name: string, location: string): string {
  if (!location) return name;
  const filename = process.platform === 'win32' ? `${name}.exe` : name;
  return path.join(location, filename);
}

/** Parses `time=HH:MM:SS.xx` from a line into seconds, or null if absent. */
function parseTime(line: string): number | null {
  const match = TIME_RE.exec(line);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  if ([hours, minutes, seconds].some((n) => Number.isNaN(n))) return null;
  return hours * 3600 + minutes * 60 + seconds;
}

function lastLine(text: string): string {
  return (
    text
      .split(/\r?\n|\r/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
      .at(-1) ?? 'no stderr output'
  );
}
