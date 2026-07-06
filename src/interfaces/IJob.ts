/**
 * Contract for background jobs / long-running tasks.
 *
 * Video processing (download, transcription, clipping) is inherently async and
 * slow, so it should not run inside the request/response cycle. This interface
 * describes a unit of work that a queue/runner (see `src/jobs`) can execute.
 *
 * `TPayload` is the input the job needs; `TResult` is what it produces.
 */
export interface IJob<TPayload = unknown, TResult = unknown> {
  readonly name: string;
  handle(payload: TPayload): Promise<TResult>;
}
