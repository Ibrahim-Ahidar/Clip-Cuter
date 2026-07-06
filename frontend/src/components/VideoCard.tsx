import { memo, useEffect, useMemo, useState } from 'react';
import {
  ChevronDownIcon,
  ChevronRightIcon,
  PlayIcon,
  RotateCcwIcon,
} from 'lucide-react';
import type { Clip, Transcript, Video } from '@/api/types';
import type { PipelineStep } from '@/api/videos';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { ClipCard } from '@/components/ClipCard';
import { PipelineStepper } from '@/components/PipelineStepper';
import { TranscriptPreview } from '@/components/TranscriptPreview';
import {
  HAS_CLIPS_STATUSES,
  NEXT_STEP,
  IN_PROGRESS_STATUSES,
  resolveStages,
} from '@/lib/pipeline';
import {
  formatBytes,
  formatDuration,
  formatRelativeTime,
} from '@/lib/format';

interface VideoCardProps {
  video: Video;
  clips: Clip[] | undefined;
  transcript: Transcript | undefined;
  autoPilot: boolean;
  onRunStep: (videoId: string, step: PipelineStep) => void;
  onRetry: (video: Video, clips: Clip[] | undefined) => void;
  onLoadClips: (videoId: string) => void;
}

/** Button label for each manually dispatchable step. */
const STEP_BUTTON_LABELS: Record<PipelineStep, string> = {
  transcribe: 'Transcribe',
  'detect-clips': 'Detect clips',
  'cut-clips': 'Cut clips',
  'subtitle-clips': 'Subtitle clips',
  'export-clips': 'Export clips',
};

export const VideoCard = memo(function VideoCard({
  video,
  clips,
  transcript,
  autoPilot,
  onRunStep,
  onRetry,
  onLoadClips,
}: VideoCardProps) {
  const [expanded, setExpanded] = useState(false);

  const stages = useMemo(() => resolveStages(video, clips), [video, clips]);
  const nextStep = NEXT_STEP[video.status];
  const mayHaveClips = HAS_CLIPS_STATUSES.has(video.status) || (clips?.length ?? 0) > 0;
  const sortedClips = useMemo(
    () => (clips ? [...clips].sort((a, b) => b.score - a.score) : []),
    [clips],
  );

  // Lazy clip fetch: when the card is expanded (or a clip-bearing status is
  // reached) and we have nothing cached yet, ask the store to load them.
  useEffect(() => {
    if (expanded && clips === undefined && mayHaveClips) {
      onLoadClips(video.id);
    }
  }, [expanded, clips, mayHaveClips, onLoadClips, video.id]);

  const busy = IN_PROGRESS_STATUSES.has(video.status);

  return (
    <Card>
      <CardContent className="flex flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold">
              {video.title ?? video.sourceUrl}
            </h3>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
              {video.durationSec !== null && (
                <span>{formatDuration(video.durationSec)}</span>
              )}
              {video.fileSizeBytes !== null && (
                <span>{formatBytes(video.fileSizeBytes)}</span>
              )}
              <span>added {formatRelativeTime(video.createdAt)}</span>
            </div>
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={expanded ? 'Collapse' : 'Expand'}
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? <ChevronDownIcon /> : <ChevronRightIcon />}
          </Button>
        </div>

        <PipelineStepper stages={stages} />

        {video.status === 'failed' && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-red-500/30 bg-red-500/10 p-3">
            <p className="min-w-0 text-xs text-red-400">
              {video.error ?? 'Pipeline failed.'}
            </p>
            <Button
              variant="destructive"
              size="sm"
              className="shrink-0"
              onClick={() => onRetry(video, clips)}
            >
              <RotateCcwIcon data-icon="inline-start" />
              Retry step
            </Button>
          </div>
        )}

        {!autoPilot && nextStep && !busy && (
          <div>
            <Button size="sm" onClick={() => onRunStep(video.id, nextStep)}>
              <PlayIcon data-icon="inline-start" />
              {STEP_BUTTON_LABELS[nextStep]}
            </Button>
          </div>
        )}

        {expanded && (
          <>
            <Separator />
            <TranscriptPreview videoId={video.id} cached={transcript} />
            {mayHaveClips && (
              <div>
                <h4 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Clips {sortedClips.length > 0 && `(${sortedClips.length})`}
                </h4>
                {sortedClips.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No clips yet — detection may still be running.
                  </p>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {sortedClips.map((clip) => (
                      <ClipCard key={clip.id} clip={clip} />
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
});
