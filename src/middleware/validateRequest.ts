import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { z, ZodError } from 'zod';
import { AppError } from '../utils/AppError.js';

/**
 * Which parts of a request can be validated.
 */
export interface RequestSchemas {
  body?: z.ZodType;
  query?: z.ZodType;
  params?: z.ZodType;
}

/**
 * Declarative request-validation middleware.
 *
 * Give it Zod schemas for any of `body`, `query`, `params`; the middleware
 * parses each part, replaces it with the parsed (and coerced) value, and on
 * failure throws an operational {@link AppError} that the global error handler
 * turns into a 422 with field-level details.
 *
 * Controllers therefore receive already-validated, correctly-typed input and
 * never repeat validation logic (Single Responsibility).
 */
export function validateRequest(schemas: RequestSchemas): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      if (schemas.params) {
        req.params = schemas.params.parse(req.params) as typeof req.params;
      }
      if (schemas.query) {
        // Express 5 exposes `req.query` as a read-only getter, so mutate the
        // existing object in place rather than reassigning it.
        const parsedQuery = schemas.query.parse(req.query) as Record<
          string,
          unknown
        >;
        Object.assign(req.query as Record<string, unknown>, parsedQuery);
      }
      if (schemas.body) {
        req.body = schemas.body.parse(req.body);
      }
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        next(
          AppError.validation('Request validation failed', {
            issues: error.issues.map((issue) => ({
              path: issue.path.join('.'),
              message: issue.message,
              code: issue.code,
            })),
          }),
        );
        return;
      }
      next(error);
    }
  };
}
