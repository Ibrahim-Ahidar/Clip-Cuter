import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../utils/AppError.js';

/**
 * Catch-all for unmatched routes. Placed after all real routes, it converts an
 * unknown path into a proper 404 {@link AppError} and forwards it to the global
 * error handler so every response — including "not found" — is consistent.
 */
export function notFound(req: Request, _res: Response, next: NextFunction): void {
  next(AppError.notFound(`Route not found: ${req.method} ${req.originalUrl}`));
}
