import { memo } from 'react';
import {
  DownloadIcon,
  MicIcon,
  SparklesIcon,
  ScissorsIcon,
  CaptionsIcon,
  PackageIcon,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';

const STEPS = [
  { icon: DownloadIcon, label: 'Download', text: 'yt-dlp grabs the source video' },
  { icon: MicIcon, label: 'Transcribe', text: 'Whisper turns speech into text' },
  { icon: SparklesIcon, label: 'Detect', text: 'a local LLM picks viral moments' },
  { icon: ScissorsIcon, label: 'Cut', text: 'FFmpeg cuts each clip precisely' },
  { icon: CaptionsIcon, label: 'Subtitle', text: 'styled captions burned in' },
  { icon: PackageIcon, label: 'Export', text: '9:16 vertical + caption & hashtags' },
] as const;

/** Shown when there are no videos yet (or after a backend restart). */
export const EmptyState = memo(function EmptyState() {
  return (
    <Card className="border-dashed">
      <CardContent className="flex flex-col items-center gap-6 p-10 text-center">
        <div>
          <h2 className="text-lg font-semibold">Turn long videos into short clips</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Paste a YouTube URL above — everything runs locally on your machine.
          </p>
        </div>
        <div className="grid w-full max-w-3xl grid-cols-2 gap-4 sm:grid-cols-3">
          {STEPS.map(({ icon: Icon, label, text }) => (
            <div key={label} className="flex flex-col items-center gap-1.5">
              <Icon className="size-5 text-primary" />
              <span className="text-sm font-medium">{label}</span>
              <span className="text-xs text-muted-foreground">{text}</span>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
});
