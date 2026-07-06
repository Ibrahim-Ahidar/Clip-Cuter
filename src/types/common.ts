import type { ErrorCodeValue } from '../constants/index.js';

/**
 * Standard shape for every successful JSON response.
 * A predictable envelope makes the frontend integration trivial.
 */
export interface ApiSuccess<TData> {
  success: true;
  data: TData;
  meta?: Record<string, unknown>;
}

/**
 * Standard shape for every error JSON response.
 */
export interface ApiError {
  success: false;
  error: {
    code: ErrorCodeValue;
    message: string;
    /** Field-level validation issues, when applicable. */
    details?: unknown;
  };
}

export type ApiResponse<TData> = ApiSuccess<TData> | ApiError;

/**
 * Runtime environment names.
 */
export type NodeEnv = 'development' | 'test' | 'production';
