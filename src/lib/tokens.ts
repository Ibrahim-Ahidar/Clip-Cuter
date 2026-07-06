import type { ILogger } from '../interfaces/ILogger.js';
import type { Env } from '../config/env.js';
import type { JobRunner } from '../jobs/JobRunner.js';
import type { IStoragePaths } from '../services/storage/StoragePaths.js';
import type { IVideoRepository } from '../services/video/IVideoRepository.js';
import type { IDownloadService } from '../services/download/IDownloadService.js';
import type { ITranscriptionService } from '../services/transcription/ITranscriptionService.js';
import type { ILlmService } from '../services/llm/ILlmService.js';
import type { IClipDetectionService } from '../services/clips/IClipDetectionService.js';
import type { IClipRepository } from '../services/clips/IClipRepository.js';
import type { IFFmpegService } from '../services/ffmpeg/IFFmpegService.js';
import type { ISubtitleService } from '../services/subtitles/ISubtitleService.js';
import type { IMetadataService } from '../services/metadata/IMetadataService.js';
import type { IExportService } from '../services/export/IExportService.js';
import { createToken } from './di-container.js';

/**
 * Central registry of DI tokens.
 *
 * As new services are added (Transcriber, Clipper, LLM client...), declare their
 * token here and register an implementation in `container.ts`. Call sites depend
 * only on the token + its interface, never the concrete class.
 */
export const TOKENS = {
  Env: createToken<Readonly<Env>>('Env'),
  Logger: createToken<ILogger>('Logger'),
  StoragePaths: createToken<IStoragePaths>('StoragePaths'),
  VideoRepository: createToken<IVideoRepository>('VideoRepository'),
  DownloadService: createToken<IDownloadService>('DownloadService'),
  TranscriptionService: createToken<ITranscriptionService>(
    'TranscriptionService',
  ),
  LlmService: createToken<ILlmService>('LlmService'),
  ClipRepository: createToken<IClipRepository>('ClipRepository'),
  ClipDetectionService: createToken<IClipDetectionService>(
    'ClipDetectionService',
  ),
  FFmpegService: createToken<IFFmpegService>('FFmpegService'),
  SubtitleService: createToken<ISubtitleService>('SubtitleService'),
  MetadataService: createToken<IMetadataService>('MetadataService'),
  ExportService: createToken<IExportService>('ExportService'),
  JobRunner: createToken<JobRunner>('JobRunner'),
} as const;
