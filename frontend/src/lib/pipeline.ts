import type { Clip, Video, VideoStatus } from '@/api/types';
import type { PipelineStep } from '@/api/videos';

/** The six user-facing pipeline stages, in order. */
export const STAGES = [
  'Download',
  'Transcribe',
  'Detect',
  'Cut',
  'Subtitle',
  'Export',
] as const;

export type StageState = 'done' | 'active' | 'failed' | 'pending';

/** Statuses during which the backend is actively working. */
export const IN_PROGRESS_STATUSES: ReadonlySet<VideoStatus> = new Set([
  'pending',
  'downloading',
  'transcribing',
  'detecting_clips',
  'cutting_clips',
  'subtitling_clips',
  'exporting_clips',
]);

/** Statuses at (or past) which the video has clips worth fetching. */
export const HAS_CLIPS_STATUSES: ReadonlySet<VideoStatus> = new Set([
  'clips_detected',
  'cutting_clips',
  'clips_cut',
  'subtitling_clips',
  'clips_subtitled',
  'exporting_clips',
  'exported',
]);

/** Next auto-pilot step for each "resting" status. */
export const NEXT_STEP: Partial<Record<VideoStatus, PipelineStep>> = {
  downloaded: 'transcribe',
  transcribed: 'detect-clips',
  clips_detected: 'cut-clips',
  clips_cut: 'subtitle-clips',
  clips_subtitled: 'export-clips',
};

/**
 * How many stages are complete for each non-failed status, and whether the
 * stage at that index is currently running.
 */
const STATUS_PROGRESS: Record<
  Exclude<VideoStatus, 'failed'>,
  { done: number; active: boolean }
> = {
  pending: { done: 0, active: true },
  downloading: { done: 0, active: true },
  downloaded: { done: 1, active: false },
  transcribing: { done: 1, active: true },
  transcribed: { done: 2, active: false },
  detecting_clips: { done: 2, active: true },
  clips_detected: { done: 3, active: false },
  cutting_clips: { done: 3, active: true },
  clips_cut: { done: 4, active: false },
  subtitling_clips: { done: 4, active: true },
  clips_subtitled: { done: 5, active: false },
  exporting_clips: { done: 5, active: true },
  exported: { done: 6, active: false },
};

/**
 * A `failed` video doesn't say which stage broke, so we infer how far it got
 * from the artifacts it left behind. Transcription leaves no field on the
 * video, so a post-download failure without clips is attributed to the
 * Transcribe stage (the earliest candidate — retrying from there is safe).
 */
export function inferDoneStages(video: Video, clips: Clip[] | undefined): number {
  if (clips && clips.length > 0) {
    if (clips.some((c) => c.subtitledFilePath)) return 5;
    if (clips.some((c) => c.filePath)) return 4;
    return 3;
  }
  return video.filePath ? 1 : 0;
}

/** Per-stage render states for the stepper. */
export function resolveStages(
  video: Video,
  clips: Clip[] | undefined,
): StageState[] {
  if (video.status === 'failed') {
    const done = inferDoneStages(video, clips);
    return STAGES.map((_, i) =>
      i < done ? 'done' : i === done ? 'failed' : 'pending',
    );
  }
  const { done, active } = STATUS_PROGRESS[video.status];
  return STAGES.map((_, i) =>
    i < done ? 'done' : i === done && active ? 'active' : 'pending',
  );
}

/** The step to re-POST when retrying a failed video (null = re-add the URL). */
export function retryStepFor(
  video: Video,
  clips: Clip[] | undefined,
): PipelineStep | null {
  const done = inferDoneStages(video, clips);
  switch (done) {
    case 1:
      return 'transcribe';
    case 2:
      return 'detect-clips';
    case 3:
      return 'cut-clips';
    case 4:
      return 'subtitle-clips';
    case 5:
      return 'export-clips';
    default:
      return null;
  }
}
