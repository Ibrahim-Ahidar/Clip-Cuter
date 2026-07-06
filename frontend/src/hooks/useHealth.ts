import { useEffect, useState } from 'react';
import { getHealth } from '@/api/videos';

const HEALTH_INTERVAL_MS = 5000;

/** Polls /health and reports whether the backend is reachable. */
export function useHealth(): boolean | null {
  const [healthy, setHealthy] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      try {
        await getHealth();
        if (!cancelled) setHealthy(true);
      } catch {
        if (!cancelled) setHealthy(false);
      }
    };
    void check();
    const id = window.setInterval(() => void check(), HEALTH_INTERVAL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, []);

  return healthy;
}
