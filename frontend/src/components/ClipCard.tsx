import { memo, useMemo } from 'react';
import { FolderIcon, Loader2Icon } from 'lucide-react';
import type { Clip, ClipStatus } from '@/api/types';
import { clipFileUrl } from '@/api/videos';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { CopyButton } from '@/components/CopyButton';
import { formatDuration, formatTimeRange } from '@/lib/format';
import { cn } from '@/lib/utils';

interface ClipCardProps {
  clip: Clip;
}

const FAILED_STATUSES: ReadonlySet<ClipStatus> = new Set([
  'cut_failed',
  'subtitle_failed',
  'export_failed',
]);

const IN_PROGRESS_STATUSES: ReadonlySet<ClipStatus> = new Set([
  'cutting',
  'subtitling',
  'exporting',
]);

const STATUS_LABELS: Record<ClipStatus, string> = {
  detected: 'detected',
  cutting: 'cutting…',
  cut: 'cut',
  cut_failed: 'cut failed',
  subtitling: 'subtitling…',
  subtitled: 'subtitled',
  subtitle_failed: 'subtitle failed',
  exporting: 'exporting…',
  exported: 'exported',
  export_failed: 'export failed',
};

function scoreBadgeClass(score: number): string {
  if (score >= 8) return 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400';
  if (score >= 6) return 'border-amber-500/40 bg-amber-500/15 text-amber-400';
  return 'border-border bg-muted text-muted-foreground';
}

/** Matches the backend's caption.txt: caption, blank line, `#tag` list. */
function buildCopyAll(caption: string, hashtags: string[]): string {
  const tags = hashtags.map((t) => `#${t}`).join(' ');
  return `${caption}\n\n${tags}`;
}

export const ClipCard = memo(function ClipCard({ clip }: ClipCardProps) {
  const failed = FAILED_STATUSES.has(clip.status);
  const busy = IN_PROGRESS_STATUSES.has(clip.status);

  // Prefer the hardsubbed variant; fall back to the raw cut; hide the player
  // entirely until a cut file exists.
  const videoSrc = useMemo(() => {
    if (clip.subtitledFilePath) return clipFileUrl(clip.id, 'subtitled');
    if (clip.filePath) return clipFileUrl(clip.id, 'raw');
    return null;
  }, [clip.id, clip.subtitledFilePath, clip.filePath]);

  const copyAll = useMemo(
    () => (clip.metadata ? buildCopyAll(clip.metadata.caption, clip.metadata.hashtags) : ''),
    [clip.metadata],
  );

  return (
    <Card className="overflow-hidden">
      <CardContent className="flex flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-2">
          <h4 className="text-sm font-medium leading-snug">{clip.title}</h4>
          <Badge className={cn('shrink-0', scoreBadgeClass(clip.score))}>
            {clip.score.toFixed(1)}
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span className="font-mono">{formatTimeRange(clip.startSec, clip.endSec)}</span>
          <span>·</span>
          <span>{formatDuration(clip.endSec - clip.startSec)}</span>
          <Badge
            variant="outline"
            className={cn(
              'ml-auto gap-1',
              failed && 'border-red-500/40 text-red-400',
              clip.status === 'exported' &&
                'border-emerald-500/40 text-emerald-400',
            )}
          >
            {busy && <Loader2Icon className="size-3 animate-spin" />}
            {STATUS_LABELS[clip.status]}
          </Badge>
        </div>

        <Tooltip>
          <TooltipTrigger asChild>
            <p className="line-clamp-2 cursor-default text-xs text-muted-foreground">
              {clip.reason}
            </p>
          </TooltipTrigger>
          <TooltipContent side="bottom" className="max-w-sm">
            {clip.reason}
          </TooltipContent>
        </Tooltip>

        {failed && clip.error && (
          <p className="rounded-md border border-red-500/30 bg-red-500/10 p-2 text-xs text-red-400">
            {clip.error}
          </p>
        )}

        {videoSrc && (
          <video
            controls
            preload="metadata"
            src={videoSrc}
            className="aspect-video w-full rounded-lg border border-border bg-black"
          />
        )}

        {clip.metadata && (
          <div className="flex flex-col gap-2 rounded-lg border border-border bg-muted/30 p-3">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs leading-relaxed">{clip.metadata.caption}</p>
              <CopyButton text={clip.metadata.caption} label="Caption" />
            </div>
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs italic text-muted-foreground">
                Hook: {clip.metadata.hook}
              </p>
              <CopyButton text={clip.metadata.hook} label="Hook" />
            </div>
            <div className="flex items-start justify-between gap-2">
              <div className="flex flex-wrap gap-1">
                {clip.metadata.hashtags.map((tag) => (
                  <Badge key={tag} variant="secondary" className="font-mono text-[10px]">
                    #{tag}
                  </Badge>
                ))}
              </div>
              <CopyButton
                text={clip.metadata.hashtags.map((t) => `#${t}`).join(' ')}
                label="Hashtags"
              />
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-border pt-2">
              <span className="text-[10px] font-medium text-muted-foreground">
                Copy caption + hashtags
              </span>
              <CopyButton text={copyAll} label="Caption + hashtags" />
            </div>
          </div>
        )}

        {clip.exportDir && (
          <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <FolderIcon className="size-3.5 shrink-0" />
            <span className="truncate font-mono" title={clip.exportDir}>
              {clip.exportDir}
            </span>
            <CopyButton text={clip.exportDir} label="Export folder" className="shrink-0" />
          </div>
        )}
      </CardContent>
    </Card>
  );
});
