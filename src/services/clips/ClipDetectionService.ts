import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { z } from 'zod';
import type { ILogger } from '../../interfaces/ILogger.js';
import type { Clip } from '../../models/Clip.js';
import { ClipStatus } from '../../models/Clip.js';
import type { Transcript, TranscriptSegment } from '../../models/Transcript.js';
import type { Video } from '../../models/Video.js';
import type { JsonSchema } from '../llm/ILlmService.js';
import type { ILlmService } from '../llm/ILlmService.js';
import type { IStoragePaths } from '../storage/StoragePaths.js';
import { ClipDetectionError } from './ClipDetectionError.js';
import type { IClipDetectionService } from './IClipDetectionService.js';

/** ~4 characters per token is a good-enough heuristic for English transcripts. */
const CHARS_PER_TOKEN = 4;

/**
 * qwen3 models expose a 40960-token context. We spend at most ~55% of it on the
 * transcript text, leaving generous room for the system prompt, instructions,
 * and the (structured) response.
 */
const CONTEXT_TOKENS = 40960;
const TRANSCRIPT_TOKEN_BUDGET = Math.floor(CONTEXT_TOKENS * 0.55);
const TRANSCRIPT_CHAR_BUDGET = TRANSCRIPT_TOKEN_BUDGET * CHARS_PER_TOKEN;

/** Seconds of overlap between adjacent chunks so a moment on a seam isn't lost. */
const CHUNK_OVERLAP_SEC = 60;

/** Hard duration guardrails applied after the model responds. */
const MIN_CLIP_SEC = 15;
const MAX_CLIP_SEC = 120;

/**
 * JSON Schema handed to Ollama's structured-output `format`. Constrains the
 * model to an object with a `clips` array of well-typed objects.
 */
const CLIP_RESPONSE_JSON_SCHEMA: JsonSchema = {
  type: 'object',
  properties: {
    clips: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          startSec: { type: 'number' },
          endSec: { type: 'number' },
          score: { type: 'number' },
          reason: { type: 'string' },
        },
        required: ['title', 'startSec', 'endSec', 'score', 'reason'],
      },
    },
  },
  required: ['clips'],
};

/** Zod mirror of the schema — the LLM boundary is validated defensively. */
const llmClipSchema = z.object({
  title: z.string(),
  startSec: z.number(),
  endSec: z.number(),
  score: z.number(),
  reason: z.string(),
});
const llmResponseSchema = z.object({ clips: z.array(llmClipSchema) });

type LlmClip = z.infer<typeof llmClipSchema>;

const SYSTEM_PROMPT = [
  'You are an expert short-form video editor who finds viral moments in long videos.',
  'You will receive a timestamped transcript. Identify the most viral-worthy,',
  'self-contained moments: strong hooks, emotional payoffs, surprising or bold',
  'claims, and complete thoughts that stand on their own without surrounding context.',
  '',
  'Rules for every clip you return:',
  '- Duration must be between 20 and 90 seconds.',
  '- startSec and endSec MUST come from the timestamps in the transcript.',
  '- The clip must start and end on a complete thought (never mid-sentence).',
  '- score is an integer 0–10 rating how likely the clip is to go viral.',
  '- title must be a snappy, curiosity-driven hook (not a summary).',
  '- reason is one concise sentence explaining why the moment is compelling.',
  '',
  'Return ONLY JSON matching the provided schema. Do not invent timestamps.',
].join('\n');

/**
 * Detects clips by prompting a local LLM and then rigorously sanitizing its
 * output. The LLM is treated as a hostile boundary: even with structured
 * outputs we clamp, snap, filter, dedupe, and cap before trusting anything.
 */
export class ClipDetectionService implements IClipDetectionService {
  constructor(
    private readonly llm: ILlmService,
    private readonly storagePaths: IStoragePaths,
    private readonly logger: ILogger,
    private readonly maxClips: number,
  ) {}

  async detectClips(video: Video, transcript: Transcript): Promise<Clip[]> {
    const segments = transcript.segments;
    if (segments.length === 0) {
      throw new ClipDetectionError(
        'NO_TRANSCRIPT',
        `Transcript for video ${video.id} has no segments.`,
      );
    }

    const durationSec = this.resolveDuration(video, transcript);
    const chunks = this.buildChunks(segments);
    this.logger.info('clips.detection.started', {
      videoId: video.id,
      segments: segments.length,
      chunks: chunks.length,
      durationSec,
    });

    const rawClips: LlmClip[] = [];
    for (let i = 0; i < chunks.length; i += 1) {
      const chunk = chunks[i];
      if (!chunk) continue;
      const chunkClips = await this.detectInChunk(chunk, i, chunks.length);
      rawClips.push(...chunkClips);
    }

    const clips = this.sanitize(rawClips, segments, durationSec).map((c) =>
      this.toClip(video.id, c),
    );

    if (clips.length === 0) {
      throw new ClipDetectionError(
        'NO_CLIPS_FOUND',
        `Model returned no usable clips for video ${video.id}.`,
      );
    }

    await this.persist(video.id, clips);
    this.logger.info('clips.detection.finished', {
      videoId: video.id,
      clips: clips.length,
    });
    return clips;
  }

  /** Runs one LLM call for a chunk and returns validated (not yet sanitized) clips. */
  private async detectInChunk(
    chunk: TranscriptSegment[],
    index: number,
    total: number,
  ): Promise<LlmClip[]> {
    const prompt = this.buildPrompt(chunk);
    let result: unknown;
    try {
      result = await this.llm.generateJson({
        system: SYSTEM_PROMPT,
        prompt,
        schema: CLIP_RESPONSE_JSON_SCHEMA,
      });
    } catch (err) {
      // A transport-level failure (unreachable/timeout/model missing) is fatal
      // for the whole run — there's no point trying more chunks.
      throw new ClipDetectionError(
        'DETECTION_FAILED',
        err instanceof Error ? err.message : String(err),
      );
    }

    const parsed = llmResponseSchema.safeParse(result);
    if (!parsed.success) {
      // A single malformed chunk shouldn't kill the whole run.
      this.logger.warn('clips.detection.chunk_invalid', {
        chunk: `${index + 1}/${total}`,
        issues: parsed.error.issues.length,
      });
      return [];
    }
    return parsed.data.clips;
  }

  /** Builds the user prompt for a chunk: instructions + timestamped lines. */
  private buildPrompt(chunk: TranscriptSegment[]): string {
    const lines = chunk.map((seg) => this.renderLine(seg)).join('\n');
    return [
      `Find up to ${this.maxClips} of the most viral-worthy moments in this transcript.`,
      'Each line is formatted as: [startSec - endSec] text',
      '',
      'TRANSCRIPT:',
      lines,
    ].join('\n');
  }

  private renderLine(seg: TranscriptSegment): string {
    return `[${seg.startSec.toFixed(1)} - ${seg.endSec.toFixed(1)}] ${seg.text}`;
  }

  /**
   * Splits segments into chunks that fit the transcript token budget, carrying
   * ~`CHUNK_OVERLAP_SEC` of trailing context into each new chunk.
   */
  private buildChunks(segments: TranscriptSegment[]): TranscriptSegment[][] {
    const chunks: TranscriptSegment[][] = [];
    let current: TranscriptSegment[] = [];
    let currentChars = 0;

    for (const seg of segments) {
      const lineChars = this.renderLine(seg).length + 1;
      if (current.length > 0 && currentChars + lineChars > TRANSCRIPT_CHAR_BUDGET) {
        chunks.push(current);
        const overlap = this.trailingOverlap(current);
        current = [...overlap];
        currentChars = overlap.reduce(
          (sum, s) => sum + this.renderLine(s).length + 1,
          0,
        );
      }
      current.push(seg);
      currentChars += lineChars;
    }
    if (current.length > 0) chunks.push(current);
    return chunks;
  }

  /** Trailing segments within `CHUNK_OVERLAP_SEC` of the chunk's end. */
  private trailingOverlap(chunk: TranscriptSegment[]): TranscriptSegment[] {
    const last = chunk.at(-1);
    if (!last) return [];
    const cutoff = last.endSec - CHUNK_OVERLAP_SEC;
    return chunk.filter((s) => s.endSec >= cutoff);
  }

  /**
   * Clamp → snap to segment boundaries → enforce duration → dedupe overlaps
   * (keep higher score) → sort by score → cap. Returns clean interval data.
   */
  private sanitize(
    raw: LlmClip[],
    segments: TranscriptSegment[],
    durationSec: number,
  ): LlmClip[] {
    const starts = segments.map((s) => s.startSec);
    const ends = segments.map((s) => s.endSec);

    const normalized = raw
      .map((c) => {
        const startSec = snapToNearest(clamp(c.startSec, 0, durationSec), starts);
        const endSec = snapToNearest(clamp(c.endSec, 0, durationSec), ends);
        return {
          title: c.title.trim(),
          reason: c.reason.trim(),
          score: clamp(c.score, 0, 10),
          startSec,
          endSec,
        } satisfies LlmClip;
      })
      .filter((c) => c.startSec < c.endSec)
      .filter((c) => {
        const d = c.endSec - c.startSec;
        return d >= MIN_CLIP_SEC && d <= MAX_CLIP_SEC;
      })
      .sort((a, b) => b.score - a.score);

    const kept: LlmClip[] = [];
    for (const candidate of normalized) {
      if (!kept.some((k) => overlaps(k, candidate))) {
        kept.push(candidate);
      }
    }

    return kept.slice(0, this.maxClips);
  }

  private toClip(videoId: string, c: LlmClip): Clip {
    return {
      id: randomUUID(),
      videoId,
      title: c.title,
      startSec: round1(c.startSec),
      endSec: round1(c.endSec),
      score: round1(c.score),
      reason: c.reason,
      status: ClipStatus.Detected,
      filePath: null,
      fileSizeBytes: null,
      srtPath: null,
      subtitledFilePath: null,
      exportDir: null,
      metadata: null,
      error: null,
      createdAt: new Date(),
    };
  }

  private async persist(videoId: string, clips: Clip[]): Promise<void> {
    await this.storagePaths.ensureVideoDir(videoId);
    await writeFile(
      this.storagePaths.clipsPath(videoId),
      JSON.stringify(clips, null, 2),
      'utf8',
    );
  }

  private resolveDuration(video: Video, transcript: Transcript): number {
    if (transcript.durationSec > 0) return transcript.durationSec;
    if (video.durationSec && video.durationSec > 0) return video.durationSec;
    return transcript.segments.at(-1)?.endSec ?? 0;
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Nearest value from a list of candidate boundaries. */
function snapToNearest(value: number, boundaries: number[]): number {
  let best = value;
  let bestDelta = Infinity;
  for (const b of boundaries) {
    const delta = Math.abs(b - value);
    if (delta < bestDelta) {
      bestDelta = delta;
      best = b;
    }
  }
  return best;
}

/** True when two half-open intervals overlap in time. */
function overlaps(
  a: { startSec: number; endSec: number },
  b: { startSec: number; endSec: number },
): boolean {
  return a.startSec < b.endSec && b.startSec < a.endSec;
}
