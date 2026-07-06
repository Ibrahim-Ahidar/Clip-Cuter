import { copyFile, writeFile } from 'node:fs/promises';
import type { ILogger } from '../../interfaces/ILogger.js';
import type { Clip } from '../../models/Clip.js';
import type { ClipMetadata } from '../../models/ClipMetadata.js';
import type { Transcript } from '../../models/Transcript.js';
import type { Video } from '../../models/Video.js';
import { FFmpegError } from '../ffmpeg/FFmpegError.js';
import type { IFFmpegService } from '../ffmpeg/IFFmpegService.js';
import type { IMetadataService } from '../metadata/IMetadataService.js';
import type { IStoragePaths } from '../storage/StoragePaths.js';
import { ExportError } from './ExportError.js';
import type {
  ExportClipResult,
  IExportService,
} from './IExportService.js';

export type ExportFormat = 'vertical' | 'original';

/**
 * Orchestrates the per-clip export: build the final video (9:16 vertical
 * re-encode, or a plain copy of the subtitled clip when `EXPORT_FORMAT` is
 * `original`), copy the subtitles, then generate + write social metadata.
 *
 * Video + subtitles are the deliverables and hard-fail; metadata is treated as
 * nice-to-have so an LLM hiccup never blocks a usable export.
 */
export class ExportService implements IExportService {
  constructor(
    private readonly ffmpeg: IFFmpegService,
    private readonly metadata: IMetadataService,
    private readonly storagePaths: IStoragePaths,
    private readonly exportFormat: ExportFormat,
    private readonly logger: ILogger,
  ) {}

  async exportClip(
    video: Video,
    clip: Clip,
    transcript: Transcript,
  ): Promise<ExportClipResult> {
    if (!clip.subtitledFilePath) {
      throw new ExportError(
        'CONVERSION_FAILED',
        `Clip ${clip.id} has no subtitled file to export.`,
      );
    }

    const exportDir = await this.storagePaths.ensureClipExportDir(
      video.id,
      clip.id,
    );

    await this.produceVideo(video.id, clip);
    await this.copySubtitles(video.id, clip);
    const metadata = await this.produceMetadata(video.id, clip, transcript);

    this.logger.info('export.clip.finished', { clipId: clip.id, exportDir });
    return { exportDir, metadata };
  }

  /** Vertical re-encode (default) or a straight copy of the subtitled clip. */
  private async produceVideo(videoId: string, clip: Clip): Promise<void> {
    const input = clip.subtitledFilePath as string;
    const output = this.storagePaths.clipExportVideoPath(videoId, clip.id);

    if (this.exportFormat === 'original') {
      try {
        await copyFile(input, output);
      } catch (err) {
        throw new ExportError('COPY_FAILED', this.describe(err));
      }
      return;
    }

    try {
      await this.ffmpeg.toVertical({ inputPath: input, outputPath: output });
    } catch (err) {
      const message =
        err instanceof FFmpegError
          ? `[${err.reason}] ${err.message}`
          : this.describe(err);
      throw new ExportError('CONVERSION_FAILED', message);
    }
  }

  /** Copies the clip's SRT sidecar into the export folder. */
  private async copySubtitles(videoId: string, clip: Clip): Promise<void> {
    if (!clip.srtPath) {
      this.logger.warn('export.clip.no_srt', { clipId: clip.id });
      return;
    }
    try {
      await copyFile(
        clip.srtPath,
        this.storagePaths.clipExportSrtPath(videoId, clip.id),
      );
    } catch (err) {
      throw new ExportError('COPY_FAILED', this.describe(err));
    }
  }

  /**
   * Best-effort metadata: on any failure we log a warning and return null so the
   * export still counts as a success (the video is the deliverable).
   */
  private async produceMetadata(
    videoId: string,
    clip: Clip,
    transcript: Transcript,
  ): Promise<ClipMetadata | null> {
    try {
      const excerpt = this.excerptFor(clip, transcript);
      const metadata = await this.metadata.generate(clip, excerpt);

      await writeFile(
        this.storagePaths.clipExportMetadataPath(videoId, clip.id),
        JSON.stringify(metadata, null, 2),
        'utf8',
      );
      await writeFile(
        this.storagePaths.clipExportCaptionPath(videoId, clip.id),
        this.renderCaption(metadata),
        'utf8',
      );
      return metadata;
    } catch (err) {
      this.logger.warn('export.clip.metadata_skipped', {
        clipId: clip.id,
        message: this.describe(err),
      });
      return null;
    }
  }

  /** Transcript text spoken within the clip's [startSec, endSec] window. */
  private excerptFor(clip: Clip, transcript: Transcript): string {
    return transcript.segments
      .filter(
        (seg) => seg.endSec > clip.startSec && seg.startSec < clip.endSec,
      )
      .map((seg) => seg.text.trim())
      .filter(Boolean)
      .join(' ');
  }

  /** Caption body, a blank line, then the space-joined `#tag` list. */
  private renderCaption(metadata: ClipMetadata): string {
    const tags = metadata.hashtags.map((tag) => `#${tag}`).join(' ');
    return `${metadata.caption}\n\n${tags}\n`;
  }

  private describe(err: unknown): string {
    return err instanceof Error ? err.message : String(err);
  }
}
