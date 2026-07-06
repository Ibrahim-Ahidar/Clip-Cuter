import { useEffect, useRef } from 'react';
import { useStore } from '@/context/store';
import { HAS_CLIPS_STATUSES, IN_PROGRESS_STATUSES } from '@/lib/pipeline';
import type { VideoStatus } from '@/api/types';

const POLL_INTERVAL_MS = 2000;

/**
 * Clip-refresh condition for a polling tick. Includes `detecting_clips` (a 404
 * just means "not detected yet") so the tick that observes the detection
 * finishing also fetches the fresh clips.
 */
const POLL_CLIPS_STATUSES: ReadonlySet<VideoStatus> = new Set([
  ...HAS_CLIPS_STATUSES,
  'detecting_clips',
]);

/**
 * Polls the backend while any video is in an in-progress status: each tick
 * refreshes the active videos and, when they're in a clip-bearing stage, their
 * clips. The interval only exists while something is running and is torn down
 * on unmount / when the pipeline goes idle (idempotent effect).
 */
export function usePipelinePolling(): void {
  const { state, actions } = useStore();
  // The tick reads fresh state via a ref so the interval doesn't restart on
  // every store change — it restarts only when activity starts/stops.
  const stateRef = useRef(state);
  stateRef.current = state;
  const actionsRef = useRef(actions);
  actionsRef.current = actions;
  const inFlight = useRef(false);

  const anyActive = state.videos.some((v) => IN_PROGRESS_STATUSES.has(v.status));

  useEffect(() => {
    if (!anyActive) return;

    const tick = async () => {
      if (inFlight.current) return;
      inFlight.current = true;
      try {
        const active = stateRef.current.videos.filter((v) =>
          IN_PROGRESS_STATUSES.has(v.status),
        );
        for (const video of active) {
          await actionsRef.current.refreshVideo(video.id);
          if (POLL_CLIPS_STATUSES.has(video.status)) {
            await actionsRef.current.loadClips(video.id);
          }
        }
      } finally {
        inFlight.current = false;
      }
    };

    const id = window.setInterval(() => void tick(), POLL_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [anyActive]);
}
