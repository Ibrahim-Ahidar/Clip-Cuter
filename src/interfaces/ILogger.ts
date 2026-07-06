/**
 * Logging contract used everywhere in the app.
 *
 * Depending on this interface (instead of a concrete logger) means the
 * implementation can be swapped later — e.g. a console logger for local dev,
 * or a file/JSON logger — without touching call sites (Dependency Inversion).
 */
export interface ILogger {
  debug(message: string, meta?: Record<string, unknown>): void;
  info(message: string, meta?: Record<string, unknown>): void;
  warn(message: string, meta?: Record<string, unknown>): void;
  error(message: string, meta?: Record<string, unknown>): void;

  /**
   * Returns a logger that automatically includes the given context on every
   * log line (e.g. a requestId or a service name).
   */
  child(context: Record<string, unknown>): ILogger;
}
