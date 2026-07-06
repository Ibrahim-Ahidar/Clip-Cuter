/**
 * Minimal typed fetch wrapper around the backend's response envelope.
 *
 * Every backend response is `{ success: true, data }` or
 * `{ success: false, error: { code, message, details? } }`. This module unwraps
 * that envelope and throws a typed {@link ApiError} so callers deal only in
 * domain types and structured errors.
 */

interface ApiEnvelope<T> {
  success: boolean;
  data?: T;
  error?: { code: string; message: string; details?: unknown };
}

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: unknown;

  constructor(code: string, message: string, status: number, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.details = details;
  }

  /** 409s mean "wrong pipeline state" — auto-pilot treats them as benign. */
  get isConflict(): boolean {
    return this.status === 409;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch {
    throw new ApiError('NETWORK_ERROR', 'Backend is unreachable.', 0);
  }

  let envelope: ApiEnvelope<T>;
  try {
    envelope = (await response.json()) as ApiEnvelope<T>;
  } catch {
    throw new ApiError(
      'INVALID_RESPONSE',
      `Unexpected non-JSON response (HTTP ${response.status}).`,
      response.status,
    );
  }

  if (!response.ok || !envelope.success) {
    const err = envelope.error;
    throw new ApiError(
      err?.code ?? 'UNKNOWN',
      err?.message ?? `Request failed (HTTP ${response.status}).`,
      response.status,
      err?.details,
    );
  }

  return envelope.data as T;
}

export function apiGet<T>(path: string): Promise<T> {
  return request<T>(path);
}

export function apiPost<T>(path: string, body?: unknown): Promise<T> {
  return request<T>(path, {
    method: 'POST',
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}
