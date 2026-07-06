import type { Response } from 'express';
import { HttpStatus } from '../constants/index.js';
import type { HttpStatusCode } from '../constants/index.js';
import type { ApiSuccess } from '../types/common.js';

/**
 * Helpers for sending the standard success envelope defined in `types/common`.
 * Controllers call these instead of `res.json(...)` directly, guaranteeing that
 * every successful payload has the same shape.
 */
export const ApiResponse = {
  ok<TData>(
    res: Response,
    data: TData,
    meta?: Record<string, unknown>,
  ): Response {
    return this.send(res, HttpStatus.OK, data, meta);
  },

  created<TData>(
    res: Response,
    data: TData,
    meta?: Record<string, unknown>,
  ): Response {
    return this.send(res, HttpStatus.CREATED, data, meta);
  },

  send<TData>(
    res: Response,
    statusCode: HttpStatusCode,
    data: TData,
    meta?: Record<string, unknown>,
  ): Response {
    const body: ApiSuccess<TData> = { success: true, data };
    if (meta !== undefined) body.meta = meta;
    return res.status(statusCode).json(body);
  },
};
