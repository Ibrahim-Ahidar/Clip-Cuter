import { ErrorCode, HttpStatus } from '../constants/index.js';
import type { ErrorCodeValue, HttpStatusCode } from '../constants/index.js';

/**
 * Application-level error.
 *
 * The distinction that matters is `isOperational`:
 *  - operational errors are expected (bad input, not found, conflict...) and are
 *    safe to report to the client.
 *  - non-operational errors are bugs; the global handler hides their details in
 *    production.
 *
 * Static factories give call sites a readable, consistent way to throw.
 */
export class AppError extends Error {
  public readonly statusCode: HttpStatusCode;
  public readonly code: ErrorCodeValue;
  public readonly isOperational: boolean;
  public readonly details?: unknown;

  constructor(params: {
    message: string;
    statusCode?: HttpStatusCode;
    code?: ErrorCodeValue;
    isOperational?: boolean;
    details?: unknown;
  }) {
    super(params.message);
    this.name = new.target.name;
    this.statusCode = params.statusCode ?? HttpStatus.INTERNAL_SERVER_ERROR;
    this.code = params.code ?? ErrorCode.INTERNAL;
    this.isOperational = params.isOperational ?? true;
    if (params.details !== undefined) {
      this.details = params.details;
    }
    Error.captureStackTrace?.(this, new.target);
  }

  static badRequest(message: string, details?: unknown): AppError {
    return new AppError({
      message,
      statusCode: HttpStatus.BAD_REQUEST,
      code: ErrorCode.BAD_REQUEST,
      details,
    });
  }

  static validation(message: string, details?: unknown): AppError {
    return new AppError({
      message,
      statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
      code: ErrorCode.VALIDATION,
      details,
    });
  }

  static notFound(message = 'Resource not found'): AppError {
    return new AppError({
      message,
      statusCode: HttpStatus.NOT_FOUND,
      code: ErrorCode.NOT_FOUND,
    });
  }

  static unauthorized(message = 'Unauthorized'): AppError {
    return new AppError({
      message,
      statusCode: HttpStatus.UNAUTHORIZED,
      code: ErrorCode.UNAUTHORIZED,
    });
  }

  static forbidden(message = 'Forbidden'): AppError {
    return new AppError({
      message,
      statusCode: HttpStatus.FORBIDDEN,
      code: ErrorCode.FORBIDDEN,
    });
  }

  static conflict(message: string, details?: unknown): AppError {
    return new AppError({
      message,
      statusCode: HttpStatus.CONFLICT,
      code: ErrorCode.CONFLICT,
      details,
    });
  }

  static notImplemented(message = 'Not implemented'): AppError {
    return new AppError({
      message,
      statusCode: HttpStatus.NOT_IMPLEMENTED,
      code: ErrorCode.NOT_IMPLEMENTED,
    });
  }

  static internal(message = 'Internal server error', details?: unknown): AppError {
    return new AppError({
      message,
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      code: ErrorCode.INTERNAL,
      isOperational: false,
      details,
    });
  }
}
