import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { ILogger } from '../interfaces/ILogger.js';

/**
 * Assigns a correlation id to each request and attaches a request-scoped logger
 * (child of the app logger) so every log line for a request can be traced.
 * It also logs the completion of each request with method, path, status and
 * duration.
 *
 * The base logger is injected, honoring Dependency Inversion — this middleware
 * knows nothing about the concrete logger implementation.
 */
export function requestContext(baseLogger: ILogger): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    const requestId = req.header('x-request-id') ?? randomUUID();
    req.id = requestId;
    req.logger = baseLogger.child({ requestId });
    res.setHeader('x-request-id', requestId);

    const startedAt = process.hrtime.bigint();

    res.on('finish', () => {
      const durationMs =
        Number(process.hrtime.bigint() - startedAt) / 1_000_000;
      req.logger.info('request.completed', {
        method: req.method,
        path: req.originalUrl,
        status: res.statusCode,
        durationMs: Math.round(durationMs * 100) / 100,
      });
    });

    next();
  };
}
