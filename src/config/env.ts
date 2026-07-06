import os from 'node:os';
import path from 'node:path';
import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';

/**
 * Loads variables from a local `.env` file into `process.env`.
 * Runs once, at import time, before validation.
 */
loadDotenv();

/**
 * Default location for downloaded media & derived artifacts.
 *
 * Deliberately placed under the OS home directory (NOT the project folder),
 * because the project lives inside OneDrive and large video files must never be
 * synced to the cloud. Override with `DATA_DIR` in `.env` if desired.
 */
const DEFAULT_DATA_DIR = path.join(os.homedir(), '.ai-clipper', 'data');

/**
 * Schema describing every environment variable the app understands.
 * Validating here means the process fails fast with a clear message if the
 * environment is misconfigured, instead of crashing deep in the code later.
 */
const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),

  HOST: z.string().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().positive().max(65535).default(3000),

  LOG_LEVEL: z
    .enum(['debug', 'info', 'warn', 'error'])
    .default('debug'),

  /**
   * Directories used by future services. Declared now so the whole app agrees
   * on where local files live. Nothing is created/used yet.
   */
  STORAGE_DIR: z.string().min(1).default('./storage'),
  TEMP_DIR: z.string().min(1).default('./storage/tmp'),

  /**
   * Root directory that owns all downloaded media and derived artifacts.
   * Path construction is centralized in the StoragePaths service.
   */
  DATA_DIR: z.string().min(1).default(DEFAULT_DATA_DIR),

  /**
   * Path to the yt-dlp binary. Defaults to resolving `yt-dlp` from PATH.
   */
  YTDLP_PATH: z.string().min(1).default('yt-dlp'),

  /**
   * Directory containing ffmpeg/ffprobe (or the ffmpeg binary itself), passed
   * to yt-dlp via `--ffmpeg-location` so video+audio streams can be merged even
   * when ffmpeg is not on PATH. Empty string = rely on PATH.
   *
   * Also prepended to the Whisper child process's PATH, because Whisper shells
   * out to `ffmpeg` internally and accepts no location flag.
   */
  FFMPEG_LOCATION: z.string().default(''),

  /**
   * Path to the Whisper CLI. Defaults to resolving `whisper` from PATH; on
   * machines where the pip Scripts dir isn't on PATH, set the full .exe path.
   */
  WHISPER_PATH: z.string().min(1).default('whisper'),

  /**
   * Whisper model size (tiny | base | small | medium | large | ...). Larger is
   * more accurate but slower and downloads a bigger model on first use.
   */
  WHISPER_MODEL: z.string().min(1).default('base'),

  /**
   * Force a transcription language (ISO code). Empty string = auto-detect.
   */
  WHISPER_LANGUAGE: z.string().default(''),

  /**
   * Base URL of the local Ollama HTTP server. The `ollama` CLI is not required;
   * clip detection talks to this REST endpoint directly.
   */
  OLLAMA_BASE_URL: z.string().min(1).default('http://127.0.0.1:11434'),

  /**
   * Ollama model used for clip detection. `qwen3:8b` gives the best quality;
   * `qwen3:4b` is faster and handy while iterating.
   */
  OLLAMA_MODEL: z.string().min(1).default('qwen3:8b'),

  /**
   * Per-request timeout for Ollama calls. Local inference over a long transcript
   * can take minutes, so this defaults high (10 min) and is enforced with an
   * AbortController.
   */
  OLLAMA_TIMEOUT_MS: z.coerce.number().int().positive().default(600000),

  /**
   * Maximum number of clips returned by a single detection run.
   */
  CLIP_MAX_COUNT: z.coerce.number().int().positive().default(10),

  /**
   * Export video format. `vertical` renders a 1080x1920 (9:16) short with the
   * clip centered over a blurred background; `original` copies the subtitled
   * clip as-is (keeps the source aspect ratio, no re-encode).
   */
  EXPORT_FORMAT: z.enum(['vertical', 'original']).default('vertical'),
});

/**
 * Parse and freeze the config. On failure we print a readable report and exit,
 * because there is no safe way to continue with an invalid environment.
 */
const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
    .join('\n');
  // eslint-disable-next-line no-console
  console.error(`\n[config] Invalid environment variables:\n${issues}\n`);
  process.exit(1);
}

export type Env = z.infer<typeof envSchema>;

/**
 * The single, validated, read-only source of environment configuration.
 * Import this everywhere instead of reading `process.env` directly.
 */
export const env: Readonly<Env> = Object.freeze(parsed.data);

export const isProduction = env.NODE_ENV === 'production';
export const isDevelopment = env.NODE_ENV === 'development';
export const isTest = env.NODE_ENV === 'test';
