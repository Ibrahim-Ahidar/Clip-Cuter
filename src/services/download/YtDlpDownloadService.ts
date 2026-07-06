import { spawn } from 'node:child_process';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import type { ILogger } from '../../interfaces/ILogger.js';
import type { IStoragePaths } from '../storage/StoragePaths.js';
import { DownloadError } from './DownloadError.js';
import type {
  DownloadRequest,
  DownloadResult,
  IDownloadService,
} from './IDownloadService.js';

/** Only the fields we consume from yt-dlp's `.info.json` sidecar. */
interface YtDlpInfo {
  title?: unknown;
  duration?: unknown;
}

const PROGRESS_RE = /\[download\]\s+([\d.]+)%/;
const STDERR_TAIL_LIMIT = 2000;

/**
 * Downloads media with yt-dlp.
 *
 * Design choices:
 *  - **spawn with an args array, `shell: false`** (the default): the URL is
 *    untrusted user input, so it is passed as a discrete argv entry — there is
 *    no shell to interpret it, eliminating command-injection risk.
 *  - **`--write-info-json`** to capture title/duration: robust and independent
 *    of stdout parsing, and it survives the video+audio merge (unlike `--print`,
 *    which would require juggling `--no-simulate`). We read the sidecar after the
 *    process exits.
 *  - **fixed output template `source.%(ext)s` + directory scan** to locate the
 *    final file, so we don't have to predict the post-merge extension.
 *  - progress is parsed from the `[download] NN.N%` lines and logged (throttled
 *    to ~10% buckets) via the injected logger.
 */
export class YtDlpDownloadService implements IDownloadService {
  constructor(
    private readonly logger: ILogger,
    private readonly storagePaths: IStoragePaths,
    private readonly ytdlpPath: string,
    private readonly ffmpegLocation: string = '',
  ) {}

  async download(request: DownloadRequest): Promise<DownloadResult> {
    const { videoId, url, onProgress } = request;
    const videoDir = await this.storagePaths.ensureVideoDir(videoId);

    const args = [
      '--no-playlist',
      '--newline',
      '--no-warnings',
      '-f',
      'bv*[ext=mp4]+ba[ext=m4a]/bv*+ba/b',
      '--merge-output-format',
      'mp4',
      '--write-info-json',
      // Without a reachable ffmpeg, yt-dlp silently leaves video and audio as
      // two separate files instead of merging them.
      ...(this.ffmpegLocation
        ? ['--ffmpeg-location', this.ffmpegLocation]
        : []),
      '-o',
      this.storagePaths.sourceOutputTemplate(videoId),
      url,
    ];

    this.logger.info('download.started', { videoId, url });
    await this.runYtDlp(args, onProgress);

    const filePath = await this.findSourceFile(videoDir);
    const { title, durationSec } = await this.readInfo(videoDir);
    const { size } = await stat(filePath);

    this.logger.info('download.finished', {
      videoId,
      filePath,
      fileSizeBytes: size,
      durationSec,
    });

    return { title, durationSec, filePath, fileSizeBytes: size };
  }

  private runYtDlp(
    args: string[],
    onProgress?: (percent: number) => void,
  ): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const child = spawn(this.ytdlpPath, args, { windowsHide: true });

      let stderrTail = '';
      let lastBucket = -1;

      const consumeProgress = (text: string): void => {
        for (const line of text.split(/\r?\n/)) {
          const match = PROGRESS_RE.exec(line);
          const raw = match?.[1];
          if (!raw) continue;
          const percent = Number(raw);
          if (Number.isNaN(percent)) continue;
          onProgress?.(percent);
          const bucket = Math.floor(percent / 10);
          if (bucket !== lastBucket) {
            lastBucket = bucket;
            this.logger.info('download.progress', { percent });
          }
        }
      };

      child.stdout.on('data', (chunk: Buffer) => {
        consumeProgress(chunk.toString());
      });

      child.stderr.on('data', (chunk: Buffer) => {
        const text = chunk.toString();
        stderrTail = (stderrTail + text).slice(-STDERR_TAIL_LIMIT);
        consumeProgress(text);
      });

      child.on('error', (err: NodeJS.ErrnoException) => {
        if (err.code === 'ENOENT') {
          reject(
            new DownloadError(
              'YTDLP_NOT_FOUND',
              `yt-dlp binary not found at "${this.ytdlpPath}". Install it or set YTDLP_PATH.`,
            ),
          );
          return;
        }
        reject(new DownloadError('DOWNLOAD_FAILED', err.message));
      });

      child.on('close', (code) => {
        if (code === 0) {
          resolve();
          return;
        }
        reject(this.classifyFailure(stderrTail, code));
      });
    });
  }

  private classifyFailure(stderr: string, code: number | null): DownloadError {
    const lower = stderr.toLowerCase();
    const detail = this.extractErrorLine(stderr);

    if (
      lower.includes('is not a valid url') ||
      lower.includes('unsupported url')
    ) {
      return new DownloadError(
        'INVALID_URL',
        detail ?? 'The provided URL is invalid or unsupported.',
      );
    }

    if (
      lower.includes('video unavailable') ||
      lower.includes('private video') ||
      lower.includes('has been removed') ||
      lower.includes('not available')
    ) {
      return new DownloadError(
        'VIDEO_UNAVAILABLE',
        detail ?? 'The requested video is unavailable.',
      );
    }

    return new DownloadError(
      'DOWNLOAD_FAILED',
      detail ?? `yt-dlp exited with code ${code ?? 'null'}.`,
    );
  }

  private extractErrorLine(stderr: string): string | null {
    const errorLine = stderr
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.startsWith('ERROR:'))
      .at(-1);
    return errorLine ?? null;
  }

  private async findSourceFile(videoDir: string): Promise<string> {
    const entries = await readdir(videoDir);
    const candidates = entries.filter(
      (name) =>
        name.startsWith('source.') &&
        !name.endsWith('.info.json') &&
        !name.endsWith('.part'),
    );

    if (candidates.length === 0) {
      throw new DownloadError(
        'DOWNLOAD_FAILED',
        'yt-dlp reported success but no media file was found on disk.',
      );
    }

    const preferred = candidates.find((name) => name.endsWith('.mp4'));
    return path.join(videoDir, preferred ?? candidates[0]!);
  }

  private async readInfo(
    videoDir: string,
  ): Promise<{ title: string; durationSec: number }> {
    const infoPath = path.join(videoDir, 'source.info.json');
    try {
      const raw = await readFile(infoPath, 'utf8');
      const info = JSON.parse(raw) as YtDlpInfo;
      const title =
        typeof info.title === 'string' && info.title.length > 0
          ? info.title
          : 'Untitled';
      const durationSec =
        typeof info.duration === 'number' && Number.isFinite(info.duration)
          ? Math.round(info.duration)
          : 0;
      return { title, durationSec };
    } catch {
      this.logger.warn('download.info_json_unreadable', { infoPath });
      return { title: 'Untitled', durationSec: 0 };
    }
  }
}
