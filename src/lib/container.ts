import { Container } from './di-container.js';
import { TOKENS } from './tokens.js';
import { env, isProduction } from '../config/index.js';
import { Logger } from '../utils/Logger.js';
import { JobRunner } from '../jobs/JobRunner.js';
import { DownloadVideoJob } from '../jobs/DownloadVideoJob.js';
import { TranscribeVideoJob } from '../jobs/TranscribeVideoJob.js';
import { DetectClipsJob } from '../jobs/DetectClipsJob.js';
import { CutClipsJob } from '../jobs/CutClipsJob.js';
import { SubtitleClipsJob } from '../jobs/SubtitleClipsJob.js';
import { ExportClipsJob } from '../jobs/ExportClipsJob.js';
import { StoragePaths } from '../services/storage/StoragePaths.js';
import { InMemoryVideoRepository } from '../services/video/InMemoryVideoRepository.js';
import { YtDlpDownloadService } from '../services/download/YtDlpDownloadService.js';
import { WhisperTranscriptionService } from '../services/transcription/WhisperTranscriptionService.js';
import { OllamaService } from '../services/llm/OllamaService.js';
import { InMemoryClipRepository } from '../services/clips/InMemoryClipRepository.js';
import { ClipDetectionService } from '../services/clips/ClipDetectionService.js';
import { FFmpegService } from '../services/ffmpeg/FFmpegService.js';
import { SubtitleService } from '../services/subtitles/SubtitleService.js';
import { MetadataService } from '../services/metadata/MetadataService.js';
import { ExportService } from '../services/export/ExportService.js';

/**
 * Composition root.
 *
 * This is the ONE place that knows about concrete implementations. It wires them
 * to their abstractions and hands back a ready-to-use container. The rest of the
 * app depends only on interfaces resolved from here, which is what keeps the
 * architecture pluggable and testable.
 */
export function buildContainer(): Container {
  const container = new Container();

  container.registerValue(TOKENS.Env, env);

  container.registerFactory(TOKENS.Logger, () =>
    new Logger(env.LOG_LEVEL, !isProduction),
  );

  container.registerFactory(
    TOKENS.StoragePaths,
    (c) => new StoragePaths(c.resolve(TOKENS.Env).DATA_DIR),
  );

  container.registerFactory(
    TOKENS.VideoRepository,
    () => new InMemoryVideoRepository(),
  );

  container.registerFactory(
    TOKENS.DownloadService,
    (c) =>
      new YtDlpDownloadService(
        c.resolve(TOKENS.Logger),
        c.resolve(TOKENS.StoragePaths),
        c.resolve(TOKENS.Env).YTDLP_PATH,
        c.resolve(TOKENS.Env).FFMPEG_LOCATION,
      ),
  );

  container.registerFactory(
    TOKENS.TranscriptionService,
    (c) =>
      new WhisperTranscriptionService(
        c.resolve(TOKENS.Logger),
        c.resolve(TOKENS.StoragePaths),
        c.resolve(TOKENS.Env).WHISPER_PATH,
        c.resolve(TOKENS.Env).WHISPER_MODEL,
        c.resolve(TOKENS.Env).WHISPER_LANGUAGE,
        c.resolve(TOKENS.Env).FFMPEG_LOCATION,
      ),
  );

  container.registerFactory(
    TOKENS.LlmService,
    (c) =>
      new OllamaService(
        c.resolve(TOKENS.Logger),
        c.resolve(TOKENS.Env).OLLAMA_BASE_URL,
        c.resolve(TOKENS.Env).OLLAMA_MODEL,
        c.resolve(TOKENS.Env).OLLAMA_TIMEOUT_MS,
      ),
  );

  container.registerFactory(
    TOKENS.ClipRepository,
    () => new InMemoryClipRepository(),
  );

  container.registerFactory(
    TOKENS.ClipDetectionService,
    (c) =>
      new ClipDetectionService(
        c.resolve(TOKENS.LlmService),
        c.resolve(TOKENS.StoragePaths),
        c.resolve(TOKENS.Logger),
        c.resolve(TOKENS.Env).CLIP_MAX_COUNT,
      ),
  );

  container.registerFactory(
    TOKENS.FFmpegService,
    (c) =>
      new FFmpegService(
        c.resolve(TOKENS.Logger),
        c.resolve(TOKENS.Env).FFMPEG_LOCATION,
      ),
  );

  container.registerFactory(
    TOKENS.SubtitleService,
    (c) =>
      new SubtitleService(
        c.resolve(TOKENS.FFmpegService),
        c.resolve(TOKENS.StoragePaths),
        c.resolve(TOKENS.Logger),
      ),
  );

  container.registerFactory(
    TOKENS.MetadataService,
    (c) =>
      new MetadataService(
        c.resolve(TOKENS.LlmService),
        c.resolve(TOKENS.Logger),
      ),
  );

  container.registerFactory(
    TOKENS.ExportService,
    (c) =>
      new ExportService(
        c.resolve(TOKENS.FFmpegService),
        c.resolve(TOKENS.MetadataService),
        c.resolve(TOKENS.StoragePaths),
        c.resolve(TOKENS.Env).EXPORT_FORMAT,
        c.resolve(TOKENS.Logger),
      ),
  );

  container.registerFactory(TOKENS.JobRunner, (c) => {
    const runner = new JobRunner(c.resolve(TOKENS.Logger));
    runner.register(
      new DownloadVideoJob(
        c.resolve(TOKENS.VideoRepository),
        c.resolve(TOKENS.DownloadService),
        c.resolve(TOKENS.Logger),
      ),
    );
    runner.register(
      new TranscribeVideoJob(
        c.resolve(TOKENS.VideoRepository),
        c.resolve(TOKENS.TranscriptionService),
        c.resolve(TOKENS.Logger),
      ),
    );
    runner.register(
      new DetectClipsJob(
        c.resolve(TOKENS.VideoRepository),
        c.resolve(TOKENS.ClipRepository),
        c.resolve(TOKENS.ClipDetectionService),
        c.resolve(TOKENS.StoragePaths),
        c.resolve(TOKENS.Logger),
      ),
    );
    runner.register(
      new CutClipsJob(
        c.resolve(TOKENS.VideoRepository),
        c.resolve(TOKENS.ClipRepository),
        c.resolve(TOKENS.FFmpegService),
        c.resolve(TOKENS.StoragePaths),
        c.resolve(TOKENS.Logger),
      ),
    );
    runner.register(
      new SubtitleClipsJob(
        c.resolve(TOKENS.VideoRepository),
        c.resolve(TOKENS.ClipRepository),
        c.resolve(TOKENS.SubtitleService),
        c.resolve(TOKENS.StoragePaths),
        c.resolve(TOKENS.Logger),
      ),
    );
    runner.register(
      new ExportClipsJob(
        c.resolve(TOKENS.VideoRepository),
        c.resolve(TOKENS.ClipRepository),
        c.resolve(TOKENS.ExportService),
        c.resolve(TOKENS.StoragePaths),
        c.resolve(TOKENS.Logger),
      ),
    );
    return runner;
  });

  return container;
}

/** Shared application container. */
export const container = buildContainer();

export { TOKENS };
