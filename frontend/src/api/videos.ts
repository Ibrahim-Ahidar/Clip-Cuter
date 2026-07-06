import { apiGet, apiPost } from './client';
import type {
  Clip,
  ClipExportInfo,
  HealthInfo,
  Transcript,
  Video,
  VideoStatus,
} from './types';

/** The five pipeline steps the frontend can dispatch after download. */
export type PipelineStep =
  | 'transcribe'
  | 'detect-clips'
  | 'cut-clips'
  | 'subtitle-clips'
  | 'export-clips';

export function getHealth(): Promise<HealthInfo> {
  return apiGet<HealthInfo>('/health');
}

export function getVideos(): Promise<Video[]> {
  return apiGet<Video[]>('/api/videos');
}

export function getVideo(id: string): Promise<Video> {
  return apiGet<Video>(`/api/videos/${id}`);
}

export function createVideo(url: string): Promise<{ id: string; status: VideoStatus }> {
  return apiPost<{ id: string; status: VideoStatus }>('/api/videos', { url });
}

export function dispatchStep(
  videoId: string,
  step: PipelineStep,
): Promise<{ id: string; status: VideoStatus }> {
  return apiPost<{ id: string; status: VideoStatus }>(
    `/api/videos/${videoId}/${step}`,
  );
}

export function getTranscript(videoId: string): Promise<Transcript> {
  return apiGet<Transcript>(`/api/videos/${videoId}/transcript`);
}

export function getClips(videoId: string): Promise<Clip[]> {
  return apiGet<Clip[]>(`/api/videos/${videoId}/clips`);
}

export function getExports(videoId: string): Promise<ClipExportInfo[]> {
  return apiGet<ClipExportInfo[]>(`/api/videos/${videoId}/exports`);
}

/** URL for the <video> element; the dev proxy keeps it same-origin. */
export function clipFileUrl(clipId: string, variant: 'raw' | 'subtitled'): string {
  return `/api/clips/${clipId}/file?variant=${variant}`;
}
