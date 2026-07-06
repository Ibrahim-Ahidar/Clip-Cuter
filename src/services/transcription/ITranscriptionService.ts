import type { Transcript } from '../../models/Transcript.js';

/**
 * Input for a single transcription operation.
 */
export interface TranscriptionRequest {
  /** Used to derive on-disk output locations via StoragePaths. */
  videoId: string;
  /** Absolute path to the media file to transcribe (the video's `source.*`). */
  sourceFilePath: string;
}

/**
 * Abstraction over "produce a normalized transcript for this media file".
 *
 * The concrete implementation wraps the Whisper CLI today; a different engine
 * (or a stub in tests) can be dropped in via this interface. The returned
 * {@link Transcript} is also persisted to disk by the implementation.
 */
export interface ITranscriptionService {
  transcribe(request: TranscriptionRequest): Promise<Transcript>;
}
