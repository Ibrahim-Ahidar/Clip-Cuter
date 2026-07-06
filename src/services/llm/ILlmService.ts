/**
 * A minimal, provider-agnostic JSON schema. Ollama's structured-output `format`
 * field accepts a standard JSON Schema object; we keep the type intentionally
 * loose (an object of arbitrary keys) so the LLM client stays decoupled from any
 * particular domain schema.
 */
export type JsonSchema = Record<string, unknown>;

export interface GenerateJsonRequest {
  /** System prompt establishing the model's role and constraints. */
  system: string;
  /** User prompt containing the task and data. */
  prompt: string;
  /** JSON Schema the model output must conform to (structured outputs). */
  schema: JsonSchema;
}

/**
 * Narrow contract for an LLM that returns structured JSON.
 *
 * Deliberately knows nothing about clips, videos, or transcripts: it takes a
 * system/user prompt plus an output schema and returns parsed JSON. This keeps
 * the concrete client (Ollama today, anything later) swappable and the domain
 * logic testable with a stub.
 */
export interface ILlmService {
  /**
   * Runs a single, non-streaming completion constrained to `schema` and returns
   * the parsed JSON value. Throws {@link LlmError} on transport/decoding issues.
   */
  generateJson(request: GenerateJsonRequest): Promise<unknown>;
}
