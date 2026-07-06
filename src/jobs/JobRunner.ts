import type { ILogger } from '../interfaces/ILogger.js';
import type { IJob } from '../interfaces/IJob.js';

/**
 * Minimal in-memory job runner (skeleton only — no business logic).
 *
 * Video work (download, transcription, clipping) is long-running and must not
 * block HTTP requests. This runner is the seam where that async work will live:
 * register {@link IJob}s, then `run` them by name. Today it just executes
 * sequentially in-process; it can later be replaced by a real queue (BullMQ,
 * a worker thread pool, etc.) without changing controllers, because callers
 * depend only on this small surface.
 */
export class JobRunner {
  private readonly jobs = new Map<string, IJob>();

  constructor(private readonly logger: ILogger) {}

  register<TPayload, TResult>(job: IJob<TPayload, TResult>): this {
    if (this.jobs.has(job.name)) {
      throw new Error(`[JobRunner] Job already registered: ${job.name}`);
    }
    this.jobs.set(job.name, job as IJob);
    return this;
  }

  async run<TResult = unknown>(name: string, payload: unknown): Promise<TResult> {
    const job = this.jobs.get(name);
    if (!job) {
      throw new Error(`[JobRunner] Unknown job: ${name}`);
    }

    this.logger.info('job.started', { job: name });
    const startedAt = Date.now();
    try {
      const result = (await job.handle(payload)) as TResult;
      this.logger.info('job.completed', {
        job: name,
        durationMs: Date.now() - startedAt,
      });
      return result;
    } catch (error) {
      this.logger.error('job.failed', {
        job: name,
        message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  }
}
