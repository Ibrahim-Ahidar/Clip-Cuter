import type { Clip } from '../../models/Clip.js';
import type { Transcript } from '../../models/Transcript.js';
import type { Video } from '../../models/Video.js';

/**
 * Turns a transcript into a ranked list of clip candidates.
 *
 * The service owns everything domain-specific about clip detection — prompt
 * construction, transcript chunking, LLM output validation/sanitization, and
 * persistence of the final `clips.json`. It depends on the generic
 * {@link ILlmService} for inference, so the model provider stays swappable.
 */
export interface IClipDetectionService {
  /**
   * Detects clips for `video` from its `transcript`, persists them to disk, and
   * returns the sanitized, ranked list. Throws {@link ClipDetectionError}.
   */
  detectClips(video: Video, transcript: Transcript): Promise<Clip[]>;
}
