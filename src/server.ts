import type { Server } from 'node:http';
import { createApp } from './app.js';
import { container, TOKENS } from './lib/container.js';

/**
 * Process entry point.
 *
 * Responsibilities that belong to the "outermost" layer only:
 *   - resolve config + logger from the composition root,
 *   - build the app and bind it to a port,
 *   - install process-level safety nets and graceful shutdown.
 *
 * All application behavior lives elsewhere; this file just runs it.
 */
function bootstrap(): void {
  const env = container.resolve(TOKENS.Env);
  const logger = container.resolve(TOKENS.Logger);
  const app = createApp(container);

  const server: Server = app.listen(env.PORT, env.HOST, () => {
    logger.info('server.listening', {
      url: `http://${env.HOST}:${env.PORT}`,
      env: env.NODE_ENV,
    });
  });

  const shutdown = (signal: string): void => {
    logger.warn('server.shutdown', { signal });
    server.close((err) => {
      if (err) {
        logger.error('server.shutdown.error', { message: err.message });
        process.exit(1);
      }
      logger.info('server.closed');
      process.exit(0);
    });

    // Force-exit if connections don't drain in time.
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  process.on('unhandledRejection', (reason) => {
    logger.error('process.unhandledRejection', {
      message: reason instanceof Error ? reason.message : String(reason),
    });
  });

  process.on('uncaughtException', (error) => {
    logger.error('process.uncaughtException', {
      message: error.message,
      stack: error.stack,
    });
    process.exit(1);
  });
}

bootstrap();
