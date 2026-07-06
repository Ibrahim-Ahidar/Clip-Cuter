import type { NextFunction, Request, RequestHandler, Response } from 'express';

/**
 * Async error wrapper.
 *
 * Express (pre-5) does not catch rejected promises from async handlers, so an
 * unhandled `await` would hang the request. This wrapper forwards any thrown or
 * rejected error to `next()`, letting the global error handler deal with it.
 * Using it means controllers can be written as clean `async` functions with no
 * try/catch boilerplate.
 */
export const asyncHandler =
  <
    P = Record<string, string>,
    ResBody = unknown,
    ReqBody = unknown,
    ReqQuery = Record<string, unknown>,
  >(
    handler: (
      req: Request<P, ResBody, ReqBody, ReqQuery>,
      res: Response<ResBody>,
      next: NextFunction,
    ) => Promise<unknown>,
  ): RequestHandler<P, ResBody, ReqBody, ReqQuery> =>
  (req, res, next): void => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
