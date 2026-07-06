import { memo, useCallback, useMemo, useState } from 'react';
import { PlusIcon, Loader2Icon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent } from '@/components/ui/card';

interface UrlIntakeProps {
  onAdd: (url: string) => Promise<boolean>;
}

function isHttpUrl(value: string): boolean {
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

/** Splits pasted input on newlines/commas into candidate URL entries. */
function parseEntries(raw: string): string[] {
  return raw
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Prominent intake at the top of the page: paste one or many YouTube URLs
 * (one per line or comma-separated) and POST each valid one.
 */
export const UrlIntake = memo(function UrlIntake({ onAdd }: UrlIntakeProps) {
  const [raw, setRaw] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const invalidEntries = useMemo(
    () => parseEntries(raw).filter((e) => !isHttpUrl(e)),
    [raw],
  );

  const submit = useCallback(async () => {
    const urls = parseEntries(raw);
    if (urls.length === 0 || invalidEntries.length > 0) return;
    setSubmitting(true);
    try {
      const results = await Promise.all(urls.map((url) => onAdd(url)));
      if (results.every(Boolean)) setRaw('');
    } finally {
      setSubmitting(false);
    }
  }, [raw, invalidEntries, onAdd]);

  const canSubmit =
    !submitting && parseEntries(raw).length > 0 && invalidEntries.length === 0;

  return (
    <Card>
      <CardContent className="flex flex-col gap-2 p-4">
        <div className="flex items-start gap-2">
          <Textarea
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
            placeholder="Paste YouTube URLs — one per line or comma-separated"
            rows={2}
            className="min-h-16 flex-1 resize-y font-mono text-sm"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                void submit();
              }
            }}
          />
          <Button
            size="lg"
            disabled={!canSubmit}
            onClick={() => void submit()}
            className="shrink-0"
          >
            {submitting ? (
              <Loader2Icon className="animate-spin" />
            ) : (
              <PlusIcon data-icon="inline-start" />
            )}
            Add Video
          </Button>
        </div>
        {invalidEntries.length > 0 && (
          <p className="text-xs text-red-400">
            Not valid http(s) URLs:{' '}
            {invalidEntries.map((e) => `"${e}"`).join(', ')}
          </p>
        )}
      </CardContent>
    </Card>
  );
});
