import type { ErrorRequestHandler, NextFunction, Request, Response } from 'express';
import { ErrorCode, HttpStatus } from '../constants/index.js';
import type { ILogger } from '../interfaces/ILogger.js';
import type { ApiError } from '../types/common.js';
import { AppError } from '../utils/AppError.js';
import { isProduction } from '../config/index.js';

/**
 * The single, final error handler for the whole app.
 *
 * Responsibilities:
 *  - normalize any thrown value into the standard {@link ApiError} envelope.
 *  - log unexpected (non-operational) errors with full stack; log operational
 *    ones at a lower level.
 *  - never leak internal messages/stacks to clients in production.
 *
 * It is a factory so the app's logger can be injected instead of imported,
 * keeping the handler decoupled from a concrete logger.
 */
export function errorHandler(logger: ILogger): ErrorRequestHandler {
  return (
    err: unknown,
    req: Request,
    res: Response,
    // `next` is required for Express to treat this as an error handler.
    _next: NextFunction,
  ): void => {
    const requestLogger = req.logger ?? logger;

    if (err instanceof AppError) {
      if (err.isOperational) {
        requestLogger.warn('request.error', {
          code: err.code,
          status: err.statusCode,
          message: err.message,
        });
      } else {
        requestLogger.error('request.error', {
          code: err.code,
          status: err.statusCode,
          message: err.message,
          stack: err.stack,
        });
      }

      const body: ApiError = {
        success: false,
        error: {
          code: err.code,
          message: err.message,
          ...(err.details !== undefined ? { details: err.details } : {}),
        },
      };
      res.status(err.statusCode).json(body);
      return;
    }

    // Anything else is an unexpected bug.
    const error = err instanceof Error ? err : new Error(String(err));
    requestLogger.error('request.unhandled', {
      message: error.message,
      stack: error.stack,
    });

    const body: ApiError = {
      success: false,
      error: {
        code: ErrorCode.INTERNAL,
        message: isProduction ? 'Internal server error' : error.message,
      },
    };
    res.status(HttpStatus.INTERNAL_SERVER_ERROR).json(body);
  };
}
