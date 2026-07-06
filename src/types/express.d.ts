import type { ILogger } from '../interfaces/ILogger.js';

/**
 * Augment Express' Request with app-specific fields that middleware attaches.
 * This keeps controllers type-safe when reading `req.id` / `req.logger`.
 */
declare global {
  namespace Express {
    interface Request {
      /** Correlation id assigned per request by the request-logger middleware. */
      id: string;
      /** Request-scoped logger that includes the correlation id automatically. */
      logger: ILogger;
    }
  }
}

export {};
