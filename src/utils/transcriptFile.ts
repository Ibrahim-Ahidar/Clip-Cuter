import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import type { Transcript } from '../models/Transcript.js';
import type { IStoragePaths } from '../services/storage/StoragePaths.js';

/** Defensive parser for our own on-disk transcript.json. */
const transcriptFileSchema = z.object({
  videoId: z.string(),
  language: z.string(),
  durationSec: z.number(),
  segments: z.array(
    z.object({
      index: z.number(),
      startSec: z.number(),
      endSec: z.number(),
      text: z.string(),
    }),
  ),
  createdAt: z.union([z.string(), z.date()]),
});

/**
 * Thrown when a video's persisted transcript is missing or malformed. Callers
 * translate this into their own domain/status handling.
 */
export class TranscriptFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TranscriptFileError';
  }
}

/**
 * Loads and validates a video's transcript.json from disk. Kept as a small,
 * dependency-free helper so any job that needs the transcript (detection,
 * subtitling, ...) reads it the same way.
 */
export async function loadTranscriptFile(
  storagePaths: IStoragePaths,
  videoId: string,
): Promise<Transcript> {
  const filePath = storagePaths.transcriptPath(videoId);
  let parsed: unknown;
  try {
    parsed = JSON.parse(await readFile(filePath, 'utf8'));
  } catch {
    throw new TranscriptFileError(
      `Transcript file missing or unreadable for video ${videoId}.`,
    );
  }

  const result = transcriptFileSchema.safeParse(parsed);
  if (!result.success) {
    throw new TranscriptFileError(
      `Transcript file for video ${videoId} is malformed.`,
    );
  }

  return { ...result.data, createdAt: new Date(result.data.createdAt) };
}
