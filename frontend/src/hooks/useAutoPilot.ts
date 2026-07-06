import { useEffect, useRef } from 'react';
import { useStore } from '@/context/store';
import { NEXT_STEP } from '@/lib/pipeline';

/**
 * When auto-pilot is ON, watches every video's status and dispatches the next
 * pipeline step as soon as a video reaches a resting state (downloaded →
 * transcribe, transcribed → detect-clips, ...).
 *
 * Double-dispatch is guarded by remembering `videoId:step` pairs we already
 * requested; a 409 from the backend is treated as benign (the store's runStep
 * swallows conflicts), so races with manual clicks are harmless.
 */
export function useAutoPilot(): void {
  const { state, actions } = useStore();
  const requested = useRef(new Set<string>());

  useEffect(() => {
    if (!state.autoPilot) return;

    for (const video of state.videos) {
      const step = NEXT_STEP[video.status];
      if (!step) continue;
      const key = `${video.id}:${step}`;
      if (requested.current.has(key)) continue;
      requested.current.add(key);
      void actions.runStep(video.id, step, true);
    }
  }, [state.autoPilot, state.videos, actions]);
}
