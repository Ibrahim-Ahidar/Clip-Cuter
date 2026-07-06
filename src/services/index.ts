/**
 * `services/` — application & infrastructure logic.
 *
 * Each capability lives in its own folder behind an interface and is registered
 * in the DI container (`src/lib/container.ts`). Controllers/jobs depend on the
 * interfaces, so implementations can be swapped or mocked freely.
 *
 * Implemented:
 *   - storage/        StoragePaths            (owns all filesystem paths)
 *   - video/          IVideoRepository        (persistence, in-memory for now)
 *   - download/       IDownloadService        (yt-dlp wrapper)
 *   - transcription/  ITranscriptionService   (Whisper wrapper)
 *   - llm/            ILlmService             (Ollama structured-output client)
 *   - clips/          IClipDetectionService   (viral-moment detection)
 *   - ffmpeg/         IFFmpegService          (cut, subtitle burn, vertical export)
 *   - subtitles/      ISubtitleService        (SRT generation + burn)
 *   - export/         IExportService          (final clip packaging)
 *   - metadata/       IMetadataService        (social captions & hashtags)
 */
export * from './storage/index.js';
export * from './video/index.js';
export * from './download/index.js';
export * from './transcription/index.js';
