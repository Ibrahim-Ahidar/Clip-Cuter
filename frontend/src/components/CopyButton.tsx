import { memo, useCallback, useState } from 'react';
import { CheckIcon, CopyIcon } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface CopyButtonProps {
  text: string;
  /** Toast label, e.g. "Caption" → "Caption copied." */
  label: string;
  className?: string;
}

/** Icon button that copies `text` to the clipboard with a brief check flash. */
export const CopyButton = memo(function CopyButton({
  text,
  label,
  className,
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  const copy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label} copied.`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error('Clipboard unavailable.');
    }
  }, [text, label]);

  return (
    <Button
      variant="ghost"
      size="icon-xs"
      className={cn('text-muted-foreground', className)}
      onClick={() => void copy()}
      aria-label={`Copy ${label}`}
    >
      {copied ? <CheckIcon className="text-emerald-500" /> : <CopyIcon />}
    </Button>
  );
});
