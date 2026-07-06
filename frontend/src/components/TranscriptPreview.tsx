import { memo, useCallback, useState } from 'react';
import { ChevronDownIcon, ChevronRightIcon, Loader2Icon } from 'lucide-react';
import { getTranscript } from '@/api/videos';
import type { Transcript } from '@/api/types';
import { Button } from '@/components/ui/button';
import { formatDuration } from '@/lib/format';

interface TranscriptPreviewProps {
  videoId: string;
  /** Session-cached transcript from the store (fetched at `transcribed`). */
  cached: Transcript | undefined;
}

/**
 * Collapsible transcript viewer. Prefers the store's session cache (the
 * backend only serves the transcript while a video rests at `transcribed`,
 * so the store snapshots it in passing); falls back to a direct fetch, and
 * explains the limitation when neither works.
 */
export const TranscriptPreview = memo(function TranscriptPreview({
  videoId,
  cached,
}: TranscriptPreviewProps) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fetched, setFetched] = useState<Transcript | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  const transcript = cached ?? fetched;

  const toggle = useCallback(async () => {
    const next = !open;
    setOpen(next);
    if (next && !transcript && !loading) {
      setLoading(true);
      try {
        setFetched(await getTranscript(videoId));
        setUnavailable(false);
      } catch {
        setUnavailable(true);
      } finally {
        setLoading(false);
      }
    }
  }, [open, transcript, loading, videoId]);

  return (
    <div>
      <Button variant="ghost" size="sm" onClick={() => void toggle()}>
        {open ? <ChevronDownIcon /> : <ChevronRightIcon />}
        Transcript
      </Button>
      {open && (
        <div className="mt-1 max-h-56 overflow-y-auto rounded-lg border border-border bg-muted/30 p-3">
          {loading && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2Icon className="size-4 animate-spin" /> Loading transcript…
            </div>
          )}
          {!loading && !transcript && unavailable && (
            <p className="text-sm text-muted-foreground">
              The backend only serves transcripts while a video is at the
              &quot;transcribed&quot; stage, and this one wasn&apos;t captured
              during this session.
            </p>
          )}
          {transcript && (
            <ol className="space-y-1.5">
              {transcript.segments.map((seg) => (
                <li key={seg.index} className="flex gap-3 text-sm">
                  <span className="shrink-0 font-mono text-xs leading-5 text-muted-foreground">
                    {formatDuration(seg.startSec)}
                  </span>
                  <span>{seg.text}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </div>
  );
});
