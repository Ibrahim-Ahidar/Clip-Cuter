export * from './JobRunner.js';
export * from './DownloadVideoJob.js';
export * from './TranscribeVideoJob.js';

/**
 * `jobs/` — background/async work.
 *
 * Concrete jobs implement `IJob` and are registered on a `JobRunner` (wired in
 * `lib/container.ts`). Implemented: DownloadVideoJob, TranscribeVideoJob.
 * Planned: GenerateClipsJob.
 */
