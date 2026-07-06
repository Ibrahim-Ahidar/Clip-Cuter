import { memo } from 'react';
import { ClapperboardIcon, ZapIcon } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';

interface HeaderProps {
  healthy: boolean | null;
  autoPilot: boolean;
  onAutoPilotChange: (on: boolean) => void;
}

export const Header = memo(function Header({
  healthy,
  autoPilot,
  onAutoPilotChange,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-10 border-b border-border bg-background/80 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
        <div className="flex items-center gap-2">
          <ClapperboardIcon className="size-5 text-primary" />
          <span className="text-base font-semibold tracking-tight">AI Clipper</span>
          <span className="ml-2 flex items-center gap-1.5 text-xs text-muted-foreground">
            <span
              className={cn(
                'size-2 rounded-full',
                healthy === null && 'bg-muted-foreground/40',
                healthy === true && 'bg-emerald-500',
                healthy === false && 'bg-red-500',
              )}
            />
            {healthy === false ? 'backend offline' : 'backend'}
          </span>
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <ZapIcon
            className={cn(
              'size-4',
              autoPilot ? 'text-amber-400' : 'text-muted-foreground',
            )}
          />
          <span className="text-muted-foreground">Auto-pilot</span>
          <Switch checked={autoPilot} onCheckedChange={onAutoPilotChange} />
        </label>
      </div>
    </header>
  );
});
