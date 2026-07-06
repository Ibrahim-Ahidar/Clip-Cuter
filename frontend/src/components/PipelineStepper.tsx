import { memo } from 'react';
import { CheckIcon, Loader2Icon, XIcon } from 'lucide-react';
import { STAGES, type StageState } from '@/lib/pipeline';
import { cn } from '@/lib/utils';

interface PipelineStepperProps {
  stages: StageState[];
}

/**
 * Horizontal 6-stage pipeline indicator. The active stage pulses with a
 * spinner; completed stages get a check, the failed stage a red cross.
 */
export const PipelineStepper = memo(function PipelineStepper({
  stages,
}: PipelineStepperProps) {
  return (
    <ol className="flex w-full items-center gap-1">
      {STAGES.map((label, i) => {
        const state = stages[i] ?? 'pending';
        return (
          <li key={label} className="flex min-w-0 flex-1 items-center gap-1">
            <div className="flex min-w-0 flex-col items-center gap-1 text-center">
              <span
                className={cn(
                  'flex size-6 shrink-0 items-center justify-center rounded-full border text-[10px]',
                  state === 'done' &&
                    'border-emerald-500/40 bg-emerald-500/15 text-emerald-400',
                  state === 'active' &&
                    'animate-pulse border-primary/50 bg-primary/15 text-primary',
                  state === 'failed' &&
                    'border-red-500/40 bg-red-500/15 text-red-400',
                  state === 'pending' &&
                    'border-border bg-muted/40 text-muted-foreground',
                )}
              >
                {state === 'done' && <CheckIcon className="size-3.5" />}
                {state === 'active' && (
                  <Loader2Icon className="size-3.5 animate-spin" />
                )}
                {state === 'failed' && <XIcon className="size-3.5" />}
                {state === 'pending' && i + 1}
              </span>
              <span
                className={cn(
                  'truncate text-[10px] leading-none',
                  state === 'pending' ? 'text-muted-foreground' : 'text-foreground',
                  state === 'failed' && 'text-red-400',
                )}
              >
                {label}
              </span>
            </div>
            {i < STAGES.length - 1 && (
              <span
                className={cn(
                  'mb-4 h-px flex-1',
                  state === 'done' ? 'bg-emerald-500/40' : 'bg-border',
                )}
              />
            )}
          </li>
        );
      })}
    </ol>
  );
});
