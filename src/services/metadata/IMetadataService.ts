import type { Clip } from '../../models/Clip.js';
import type { ClipMetadata } from '../../models/ClipMetadata.js';

/**
 * Generates social-media metadata for a clip.
 *
 * Depends on the generic {@link ILlmService}; owns the prompt, the output schema,
 * and hashtag normalization. The LLM is treated as a hostile boundary (validated
 * and sanitized before the result is trusted).
 */
export interface IMetadataService {
  /**
   * Produces a caption, hashtags, and hook for `clip` using its title/reason and
   * the transcript text spoken within the clip. Throws {@link MetadataError}.
   */
  generate(clip: Clip, transcriptExcerpt: string): Promise<ClipMetadata>;
}
