/**
 * Discriminated failure modes for the LLM client. Mirrors the pattern of the
 * other domain errors so callers can branch on `reason` and surface a stable
 * cause without parsing message strings.
 */
export type LlmErrorReason =
  | 'OLLAMA_UNREACHABLE'
  | 'MODEL_NOT_FOUND'
  | 'TIMEOUT'
  | 'INVALID_RESPONSE';

/**
 * Domain error for LLM interactions. Framework-agnostic; the HTTP layer never
 * sees it directly — the background job records the message on the Video record.
 */
export class LlmError extends Error {
  constructor(
    public readonly reason: LlmErrorReason,
    message: string,
  ) {
    super(message);
    this.name = 'LlmError';
  }
}
