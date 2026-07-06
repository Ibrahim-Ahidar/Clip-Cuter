/**
 * Social-media metadata generated for a clip at export time.
 *
 * Framework-agnostic (no Express, no LLM types): the export service and HTTP
 * layer share this shape. Produced by the LLM and normalized before storage.
 */
export interface ClipMetadata {
  /** The clip this metadata belongs to. */
  clipId: string;
  /** 1–2 sentence post caption, opening with a curiosity hook. */
  caption: string;
  /**
   * 5–10 tags WITHOUT the leading `#`, lowercase and space-free (e.g.
   * `productivity`, not `#Productivity`). Deduped and capped at 10.
   */
  hashtags: string[];
  /** One-line on-screen / first-comment hook. */
  hook: string;
  readonly createdAt: Date;
}
