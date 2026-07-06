import { useCallback, useEffect } from 'react';
import type { Clip, Video } from '@/api/types';
import type { PipelineStep } from '@/api/videos';
import { EmptyState } from '@/components/EmptyState';
import { Header } from '@/components/Header';
import { UrlIntake } from '@/components/UrlIntake';
import { VideoCard } from '@/components/VideoCard';
import { Skeleton } from '@/components/ui/skeleton';
import { useStore } from '@/context/store';
import { useAutoPilot } from '@/hooks/useAutoPilot';
import { useHealth } from '@/hooks/useHealth';
import { usePipelinePolling } from '@/hooks/usePipelinePolling';

/** Single-page dashboard: intake on top, one card per video below. */
export function Dashboard() {
  const { state, actions } = useStore();
  const healthy = useHealth();
  usePipelinePolling();
  useAutoPilot();

  useEffect(() => {
    void actions.loadVideos();
  }, [actions]);

  const handleRunStep = useCallback(
    (videoId: string, step: PipelineStep) => {
      void actions.runStep(videoId, step);
    },
    [actions],
  );

  const handleRetry = useCallback(
    (video: Video, clips: Clip[] | undefined) => {
      void actions.retryVideo(video, clips);
    },
    [actions],
  );

  const handleLoadClips = useCallback(
    (videoId: string) => {
      void actions.loadClips(videoId);
    },
    [actions],
  );

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Header
        healthy={healthy}
        autoPilot={state.autoPilot}
        onAutoPilotChange={actions.setAutoPilot}
      />
      <main className="mx-auto flex max-w-5xl flex-col gap-4 px-4 py-6">
        <UrlIntake onAdd={actions.addVideo} />

        {!state.loaded ? (
          <div className="flex flex-col gap-4">
            <Skeleton className="h-36 w-full rounded-xl" />
            <Skeleton className="h-36 w-full rounded-xl" />
          </div>
        ) : state.videos.length === 0 ? (
          <EmptyState />
        ) : (
          state.videos.map((video) => (
            <VideoCard
              key={video.id}
              video={video}
              clips={state.clipsByVideo[video.id]}
              transcript={state.transcriptsByVideo[video.id]}
              autoPilot={state.autoPilot}
              onRunStep={handleRunStep}
              onRetry={handleRetry}
              onLoadClips={handleLoadClips}
            />
          ))
        )}
      </main>
    </div>
  );
}
