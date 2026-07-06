import express from 'express';
import type { Application } from 'express';
import type { Container } from './lib/di-container.js';
import { TOKENS } from './lib/tokens.js';
import { createRouter } from './routes/index.js';
import { requestContext } from './middleware/requestContext.js';
import { notFound } from './middleware/notFound.js';
import { errorHandler } from './middleware/errorHandler.js';

/**
 * Builds and configures the Express application.
 *
 * This function is pure "wiring": it composes middleware, routes and error
 * handling in the correct order but starts no server and reads no environment
 * directly (everything comes from the injected {@link Container}). Keeping it
 * separate from `server.ts` makes the app trivially testable (e.g. with
 * supertest) without opening a port.
 *
 * Order matters:
 *   1. body parsers            -> populate req.body
 *   2. request context         -> id + scoped logger + access logs
 *   3. routes                  -> feature endpoints
 *   4. notFound                -> 404 for anything unmatched
 *   5. errorHandler            -> final, single error funnel (must be last)
 */
export function createApp(container: Container): Application {
  const app = express();
  const logger = container.resolve(TOKENS.Logger);

  // Behind a local reverse proxy this makes req.ip accurate; harmless locally.
  app.set('trust proxy', true);
  app.disable('x-powered-by');

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true }));

  app.use(requestContext(logger));

  app.use('/', createRouter(container));

  app.use(notFound);
  app.use(errorHandler(logger));

  return app;
}
