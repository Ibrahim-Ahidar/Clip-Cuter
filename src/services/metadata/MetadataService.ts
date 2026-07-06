import { z } from 'zod';
import type { ILogger } from '../../interfaces/ILogger.js';
import type { Clip } from '../../models/Clip.js';
import type { ClipMetadata } from '../../models/ClipMetadata.js';
import type { ILlmService, JsonSchema } from '../llm/ILlmService.js';
import { LlmError } from '../llm/LlmError.js';
import type { IMetadataService } from './IMetadataService.js';
import { MetadataError } from './MetadataError.js';

/** Upper bound on hashtags kept after normalization. */
const MAX_HASHTAGS = 10;

/** JSON Schema handed to Ollama's structured-output `format`. */
const METADATA_JSON_SCHEMA: JsonSchema = {
  type: 'object',
  properties: {
    caption: { type: 'string' },
    hashtags: { type: 'array', items: { type: 'string' } },
    hook: { type: 'string' },
  },
  required: ['caption', 'hashtags', 'hook'],
};

/** Zod mirror of the schema — the LLM boundary is validated defensively. */
const metadataResponseSchema = z.object({
  caption: z.string(),
  hashtags: z.array(z.string()),
  hook: z.string(),
});

const SYSTEM_PROMPT = [
  'You are an expert social media manager for short-form vertical video',
  '(TikTok, Reels, YouTube Shorts). You write scroll-stopping copy that drives',
  'watch time and engagement.',
  '',
  'Given one clip, produce:',
  '- caption: 1–2 sentences of post text that opens with a curiosity hook.',
  '  Conversational, no emoji spam (at most one emoji), no hashtags inside it.',
  '- hashtags: 5 to 10 relevant tags mixing broad/high-reach and niche/specific',
  '  ones. No spaces, no punctuation, lowercase, and DO NOT include the "#".',
  '- hook: a single short on-screen text / first-comment line (a few words)',
  '  that makes viewers stop scrolling.',
].join('\n');

/**
 * Turns a clip + its spoken transcript into upload-ready social metadata.
 *
 * Thin over {@link ILlmService}: it owns the prompt and schema, then normalizes
 * hashtags (the model is inconsistent about `#`, casing, and spaces) before the
 * result is trusted.
 */
export class MetadataService implements IMetadataService {
  constructor(
    private readonly llm: ILlmService,
    private readonly logger: ILogger,
  ) {}

  async generate(clip: Clip, transcriptExcerpt: string): Promise<ClipMetadata> {
    const prompt = this.buildPrompt(clip, transcriptExcerpt);

    let raw: unknown;
    try {
      raw = await this.llm.generateJson({
        system: SYSTEM_PROMPT,
        prompt,
        schema: METADATA_JSON_SCHEMA,
      });
    } catch (err) {
      const message =
        err instanceof LlmError ? `[${err.reason}] ${err.message}` : String(err);
      throw new MetadataError('GENERATION_FAILED', message);
    }

    const parsed = metadataResponseSchema.safeParse(raw);
    if (!parsed.success) {
      throw new MetadataError(
        'INVALID_OUTPUT',
        `LLM metadata failed schema validation: ${parsed.error.message}`,
      );
    }

    const hashtags = this.normalizeHashtags(parsed.data.hashtags);
    this.logger.info('metadata.generated', {
      clipId: clip.id,
      hashtagCount: hashtags.length,
    });

    return {
      clipId: clip.id,
      caption: parsed.data.caption.trim(),
      hashtags,
      hook: parsed.data.hook.trim(),
      createdAt: new Date(),
    };
  }

  private buildPrompt(clip: Clip, transcriptExcerpt: string): string {
    return [
      `Clip title: ${clip.title}`,
      `Why it's compelling: ${clip.reason}`,
      '',
      'Transcript of what is said in the clip:',
      transcriptExcerpt.trim() || '(no speech detected)',
    ].join('\n');
  }

  /**
   * Strips leading `#`, lowercases, removes all whitespace/punctuation, drops
   * empties, dedupes (preserving order), and caps at {@link MAX_HASHTAGS}.
   */
  private normalizeHashtags(raw: string[]): string[] {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of raw) {
      const tag = item
        .toLowerCase()
        .replace(/^#+/, '')
        .replace(/[^a-z0-9]/g, '');
      if (!tag || seen.has(tag)) continue;
      seen.add(tag);
      out.push(tag);
      if (out.length >= MAX_HASHTAGS) break;
    }
    return out;
  }
}
