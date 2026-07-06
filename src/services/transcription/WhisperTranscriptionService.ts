import { spawn } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import type { ILogger } from '../../interfaces/ILogger.js';
import type { Transcript, TranscriptSegment } from '../../models/Transcript.js';
import type { IStoragePaths } from '../storage/StoragePaths.js';
import { TranscriptionError } from './TranscriptionError.js';
import type {
  ITranscriptionService,
  TranscriptionRequest,
} from './ITranscriptionService.js';

/**
 * Whisper's JSON output is an external system boundary, so we validate it with
 * Zod before trusting it. Unknown keys are ignored (Zod strips them); we only
 * assert the fields we actually consume.
 */
const whisperSegmentSchema = z.object({
  start: z.number(),
  end: z.number(),
  text: z.string(),
});

const whisperOutputSchema = z.object({
  language: z.string().optional(),
  segments: z.array(whisperSegmentSchema),
});

const STDERR_TAIL_LIMIT = 2000;
const HEARTBEAT_MS = 15_000;

/**
 * Transcribes media locally with the Whisper CLI.
 *
 * Design choices:
 *  - **spawn with an args array, `shell: false`**: no shell interpolation.
 *  - **`--output_format json`** so segment-level timestamps are preserved
 *    (Whisper's plain text output has none).
 *  - **PATH injection for ffmpeg**: Whisper shells out to `ffmpeg` and offers no
 *    location flag, so we prepend `FFMPEG_LOCATION` to the child's PATH. Without
 *    this, transcription fails on machines where ffmpeg isn't on PATH.
 *  - **validate then normalize**: raw tool JSON is parsed, Zod-validated, and
 *    mapped into our own {@link Transcript} model, which is then persisted.
 *  - progress isn't a clean percentage from Whisper, so we log a periodic
 *    heartbeat rather than a bogus percent.
 */
export class WhisperTranscriptionService implements ITranscriptionService {
  constructor(
    private readonly logger: ILogger,
    private readonly storagePaths: IStoragePaths,
    private readonly whisperPath: string,
    private readonly model: string,
    private readonly language: string,
    private readonly ffmpegLocation: string,
  ) {}

  async transcribe(request: TranscriptionRequest): Promise<Transcript> {
    const { videoId, sourceFilePath } = request;
    const outputDir = await this.storagePaths.ensureWhisperOutputDir(videoId);

    const args = [
      sourceFilePath,
      '--model',
      this.model,
      '--output_format',
      'json',
      '--output_dir',
      outputDir,
      ...(this.language ? ['--language', this.language] : []),
    ];

    this.logger.info('transcription.started', {
      videoId,
      model: this.model,
      language: this.language || 'auto',
    });

    await this.runWhisper(args, videoId);

    const transcript = await this.buildTranscript(videoId);
    await writeFile(
      this.storagePaths.transcriptPath(videoId),
      JSON.stringify(transcript, null, 2),
      'utf8',
    );

    this.logger.info('transcription.finished', {
      videoId,
      language: transcript.language,
      segments: transcript.segments.length,
      durationSec: transcript.durationSec,
    });

    return transcript;
  }

  private runWhisper(args: string[], videoId: string): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const child = spawn(this.whisperPath, args, {
        windowsHide: true,
        env: this.buildEnv(),
      });

      let stderrTail = '';
      let lastBeat = 0;

      const heartbeat = (): void => {
        const now = Date.now();
        if (now - lastBeat >= HEARTBEAT_MS) {
          lastBeat = now;
          this.logger.info('transcription.progress', { videoId });
        }
      };

      child.stdout.on('data', () => heartbeat());
      child.stderr.on('data', (chunk: Buffer) => {
        stderrTail = (stderrTail + chunk.toString()).slice(-STDERR_TAIL_LIMIT);
        heartbeat();
      });

      child.on('error', (err: NodeJS.ErrnoException) => {
        if (err.code === 'ENOENT') {
          reject(
            new TranscriptionError(
              'WHISPER_NOT_FOUND',
              `whisper binary not found at "${this.whisperPath}". Install it or set WHISPER_PATH.`,
            ),
          );
          return;
        }
        reject(new TranscriptionError('TRANSCRIPTION_FAILED', err.message));
      });

      child.on('close', (code) => {
        if (code === 0) {
          resolve();
          return;
        }
        reject(
          new TranscriptionError(
            'TRANSCRIPTION_FAILED',
            this.extractErrorLine(stderrTail) ??
              `whisper exited with code ${code ?? 'null'}.`,
          ),
        );
      });
    });
  }

  /**
   * Builds the child environment:
   *  - Forces Python UTF-8 I/O. Without this, on Windows (default cp1252)
   *    Whisper throws `UnicodeEncodeError` while writing JSON that contains any
   *    non-Latin character, then *skips the output file yet still exits 0* — a
   *    silent failure. `PYTHONUTF8=1` makes JSON writing robust.
   *  - Prepends `FFMPEG_LOCATION` to PATH, because Whisper shells out to
   *    `ffmpeg` with no location flag. The existing PATH key is found
   *    case-insensitively (Windows uses `Path`) and updated in place, so we
   *    never emit two conflicting keys.
   */
  private buildEnv(): NodeJS.ProcessEnv {
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      PYTHONUTF8: '1',
      PYTHONIOENCODING: 'utf-8',
    };
    if (this.ffmpegLocation) {
      const pathKey =
        Object.keys(env).find((key) => key.toUpperCase() === 'PATH') ?? 'PATH';
      const current = env[pathKey] ?? '';
      env[pathKey] = `${this.ffmpegLocation}${path.delimiter}${current}`;
    }
    return env;
  }

  private async buildTranscript(videoId: string): Promise<Transcript> {
    const rawPath = this.storagePaths.whisperRawOutputPath(videoId);

    let parsed: z.infer<typeof whisperOutputSchema>;
    try {
      const raw = await readFile(rawPath, 'utf8');
      parsed = whisperOutputSchema.parse(JSON.parse(raw));
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      throw new TranscriptionError(
        'OUTPUT_UNREADABLE',
        `Could not read/parse Whisper output at "${rawPath}": ${detail}`,
      );
    }

    const segments: TranscriptSegment[] = parsed.segments.map(
      (segment, index) => ({
        index,
        startSec: roundTo(segment.start, 2),
        endSec: roundTo(segment.end, 2),
        text: segment.text.trim(),
      }),
    );

    return {
      videoId,
      language: parsed.language ?? 'unknown',
      durationSec: segments.at(-1)?.endSec ?? 0,
      segments,
      createdAt: new Date(),
    };
  }

  private extractErrorLine(stderr: string): string | null {
    const lastLine = stderr
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
      .at(-1);
    return lastLine ?? null;
  }
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}
