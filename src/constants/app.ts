/**
 * Application-wide, environment-independent constants.
 * Values that depend on the environment belong in `config/env.ts` instead.
 */
export const APP = {
  NAME: 'ai-clipper',
  VERSION: '0.1.0',
  API_PREFIX: '/api/v1',
} as const;

/**
 * Machine-readable error codes returned to clients alongside HTTP statuses.
 * Keeping them here lets the frontend switch on a stable identifier instead of
 * parsing human-readable messages.
 */
export const ErrorCode = {
  INTERNAL: 'INTERNAL_ERROR',
  VALIDATION: 'VALIDATION_ERROR',
  NOT_FOUND: 'NOT_FOUND',
  BAD_REQUEST: 'BAD_REQUEST',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  CONFLICT: 'CONFLICT',
  RATE_LIMITED: 'RATE_LIMITED',
  NOT_IMPLEMENTED: 'NOT_IMPLEMENTED',
} as const;

export type ErrorCodeValue = (typeof ErrorCode)[keyof typeof ErrorCode];
