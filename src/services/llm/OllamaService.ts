import { Agent, fetch as undiciFetch } from 'undici';
import { z } from 'zod';
import type { ILogger } from '../../interfaces/ILogger.js';
import { LlmError } from './LlmError.js';
import type { GenerateJsonRequest, ILlmService } from './ILlmService.js';

/**
 * Shape of the non-streaming `/api/chat` envelope we rely on. Ollama returns
 * more fields; we validate only what we consume so a benign schema drift on
 * unused fields never breaks us.
 */
const chatEnvelopeSchema = z.object({
  message: z.object({
    content: z.string(),
  }),
});

/**
 * LLM client backed by a local Ollama server.
 *
 * Uses the native `fetch` (Node >= 20) against `POST /api/chat` with:
 *   - `stream: false`  → a single JSON envelope, not an NDJSON stream
 *   - `think: false`   → suppress Qwen3's reasoning preamble
 *   - `format: schema` → structured outputs, constraining the model to JSON
 *
 * All transport/decoding failures are normalized to a typed {@link LlmError}.
 */
export class OllamaService implements ILlmService {
  private readonly chatUrl: string;
  /**
   * Node's global `fetch` (undici) defaults to a 5-minute headers/body timeout.
   * Local LLM inference over a long transcript can exceed that, so we align
   * undici's limits with `OLLAMA_TIMEOUT_MS` instead of failing with a vague
   * "fetch failed" that looks like Ollama is down.
   */
  private readonly dispatcher: Agent;

  constructor(
    private readonly logger: ILogger,
    baseUrl: string,
    private readonly model: string,
    private readonly timeoutMs: number,
  ) {
    // Trim any trailing slash so URL concatenation is predictable.
    this.chatUrl = `${baseUrl.replace(/\/+$/, '')}/api/chat`;
    this.dispatcher = new Agent({
      headersTimeout: this.timeoutMs,
      bodyTimeout: this.timeoutMs,
    });
  }

  async generateJson(request: GenerateJsonRequest): Promise<unknown> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    let response: Response;
    try {
      response = await undiciFetch(this.chatUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: this.model,
          messages: [
            { role: 'system', content: request.system },
            { role: 'user', content: request.prompt },
          ],
          stream: false,
          think: false,
          format: request.schema,
        }),
        signal: controller.signal,
        dispatcher: this.dispatcher,
      });
    } catch (err) {
      if (isTimeoutError(err)) {
        throw new LlmError(
          'TIMEOUT',
          `Ollama request timed out after ${this.timeoutMs}ms (model "${this.model}").`,
        );
      }
      throw new LlmError(
        'OLLAMA_UNREACHABLE',
        `Could not reach Ollama at ${this.chatUrl}. Is the Ollama server running? (${errorMessage(err)})`,
      );
    } finally {
      clearTimeout(timer);
    }

    if (response.status === 404) {
      throw new LlmError(
        'MODEL_NOT_FOUND',
        `Model "${this.model}" not found on the Ollama server. Pull it with: ollama pull ${this.model}`,
      );
    }
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new LlmError(
        'INVALID_RESPONSE',
        `Ollama returned HTTP ${response.status}: ${detail.slice(0, 300)}`,
      );
    }

    let envelope: unknown;
    try {
      envelope = await response.json();
    } catch {
      throw new LlmError('INVALID_RESPONSE', 'Ollama response body was not valid JSON.');
    }

    const parsedEnvelope = chatEnvelopeSchema.safeParse(envelope);
    if (!parsedEnvelope.success) {
      throw new LlmError(
        'INVALID_RESPONSE',
        'Ollama response did not contain message.content.',
      );
    }

    const { content } = parsedEnvelope.data.message;
    try {
      return JSON.parse(content) as unknown;
    } catch {
      this.logger.warn('ollama.content_not_json', { preview: content.slice(0, 200) });
      throw new LlmError(
        'INVALID_RESPONSE',
        'Model output was not valid JSON despite structured-output formatting.',
      );
    }
  }
}

function isTimeoutError(err: unknown): boolean {
  if (errorName(err) === 'AbortError') return true;
  const code = errorCode(err);
  return code === 'UND_ERR_HEADERS_TIMEOUT' || code === 'UND_ERR_BODY_TIMEOUT';
}

function errorName(err: unknown): string {
  return typeof err === 'object' && err !== null && 'name' in err
    ? String((err as { name: unknown }).name)
    : '';
}

function errorCode(err: unknown): string {
  const cause =
    typeof err === 'object' && err !== null && 'cause' in err
      ? (err as { cause: unknown }).cause
      : err;
  return typeof cause === 'object' && cause !== null && 'code' in cause
    ? String((cause as { code: unknown }).code)
    : '';
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
