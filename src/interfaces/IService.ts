/**
 * Marker/base contract for domain & infrastructure services.
 *
 * Future services (transcription, download, clipping, LLM, etc.) implement a
 * specialized interface that extends this one. Optional lifecycle hooks let the
 * DI container initialize and dispose services deterministically.
 */
export interface IService {
  /** Optional async setup (open connections, warm caches, verify binaries). */
  init?(): Promise<void>;
  /** Optional teardown, called on graceful shutdown. */
  dispose?(): Promise<void>;
}

/**
 * Anything that must release resources on shutdown.
 */
export interface IDisposable {
  dispose(): Promise<void>;
}
