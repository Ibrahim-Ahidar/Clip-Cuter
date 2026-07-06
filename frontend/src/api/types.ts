/**
 * TypeScript mirrors of the backend domain models. String literal unions match
 * the backend's serialized values exactly; Dates arrive as ISO strings over
 * JSON and are kept as strings (formatting happens at render time).
 */

export type VideoStatus =
  | 'pending'
  | 'downloading'
  | 'downloaded'
  | 'transcribing'
  | 'transcribed'
  | 'detecting_clips'
  | 'clips_detected'
  | 'cutting_clips'
  | 'clips_cut'
  | 'subtitling_clips'
  | 'clips_subtitled'
  | 'exporting_clips'
  | 'exported'
  | 'failed';

export type ClipStatus =
  | 'detected'
  | 'cutting'
  | 'cut'
  | 'cut_failed'
  | 'subtitling'
  | 'subtitled'
  | 'subtitle_failed'
  | 'exporting'
  | 'exported'
  | 'export_failed';

export interface Video {
  id: string;
  sourceUrl: string;
  title: string | null;
  durationSec: number | null;
  filePath: string | null;
  fileSizeBytes: number | null;
  status: VideoStatus;
  error: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ClipMetadata {
  clipId: string;
  caption: string;
  hashtags: string[];
  hook: string;
  createdAt: string;
}

export interface Clip {
  id: string;
  videoId: string;
  title: string;
  startSec: number;
  endSec: number;
  score: number;
  reason: string;
  status: ClipStatus;
  filePath: string | null;
  fileSizeBytes: number | null;
  srtPath: string | null;
  subtitledFilePath: string | null;
  exportDir: string | null;
  metadata: ClipMetadata | null;
  error: string | null;
  createdAt: string;
}

export interface TranscriptSegment {
  index: number;
  startSec: number;
  endSec: number;
  text: string;
}

export interface Transcript {
  videoId: string;
  language: string;
  durationSec: number;
  segments: TranscriptSegment[];
  createdAt: string;
}

export interface HealthInfo {
  status: string;
  name: string;
  version: string;
  environment: string;
  uptimeSeconds: number;
  timestamp: string;
}

export interface ClipExportInfo {
  clipId: string;
  title: string;
  status: ClipStatus;
  exportDir: string | null;
  metadata: ClipMetadata | null;
}
