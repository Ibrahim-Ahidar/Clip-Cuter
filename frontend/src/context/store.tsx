/**
 * Single source of truth for the dashboard: videos, per-video clips, and the
 * auto-pilot flag, held in a Context + useReducer store.
 *
 * The provider also exposes a small async "actions" layer that wraps the API
 * client, dispatches reducer actions, and owns user feedback (toasts) — so
 * components stay presentational and every server interaction lives here.
 */
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useReducer,
  useRef,
  type ReactNode,
} from 'react';
import { toast } from 'sonner';
import { ApiError } from '@/api/client';
import * as api from '@/api/videos';
import type { PipelineStep } from '@/api/videos';
import type { Clip, Transcript, Video } from '@/api/types';
import { retryStepFor } from '@/lib/pipeline';

export interface AppState {
  videos: Video[];
  clipsByVideo: Record<string, Clip[]>;
  /**
   * Session cache of transcripts. The backend only serves a transcript while
   * the video rests at `transcribed`, so the store prefetches it the moment a
   * poll observes that status — keeping the preview available later on.
   */
  transcriptsByVideo: Record<string, Transcript>;
  autoPilot: boolean;
  /** True once the initial GET /api/videos resolved (drives skeletons). */
  loaded: boolean;
}

type AppAction =
  | { type: 'videos/loaded'; videos: Video[] }
  | { type: 'video/upserted'; video: Video }
  | { type: 'clips/loaded'; videoId: string; clips: Clip[] }
  | { type: 'transcript/loaded'; videoId: string; transcript: Transcript }
  | { type: 'autopilot/set'; on: boolean };

const initialState: AppState = {
  videos: [],
  clipsByVideo: {},
  transcriptsByVideo: {},
  autoPilot: true,
  loaded: false,
};

function reducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'videos/loaded': {
      // Full resync (initial load or backend restart): drop clips/transcripts
      // of videos that no longer exist so stale state can't leak into the UI.
      const ids = new Set(action.videos.map((v) => v.id));
      const clipsByVideo = Object.fromEntries(
        Object.entries(state.clipsByVideo).filter(([id]) => ids.has(id)),
      );
      const transcriptsByVideo = Object.fromEntries(
        Object.entries(state.transcriptsByVideo).filter(([id]) => ids.has(id)),
      );
      return {
        ...state,
        videos: action.videos,
        clipsByVideo,
        transcriptsByVideo,
        loaded: true,
      };
    }
    case 'video/upserted': {
      const exists = state.videos.some((v) => v.id === action.video.id);
      const videos = exists
        ? state.videos.map((v) => (v.id === action.video.id ? action.video : v))
        : [action.video, ...state.videos];
      return { ...state, videos };
    }
    case 'clips/loaded':
      return {
        ...state,
        clipsByVideo: { ...state.clipsByVideo, [action.videoId]: action.clips },
      };
    case 'transcript/loaded':
      return {
        ...state,
        transcriptsByVideo: {
          ...state.transcriptsByVideo,
          [action.videoId]: action.transcript,
        },
      };
    case 'autopilot/set':
      return { ...state, autoPilot: action.on };
  }
}

/** Human labels for dispatch confirmation toasts. */
const STEP_LABELS: Record<PipelineStep, string> = {
  transcribe: 'Transcription',
  'detect-clips': 'Clip detection',
  'cut-clips': 'Clip cutting',
  'subtitle-clips': 'Subtitling',
  'export-clips': 'Export',
};

export interface StoreActions {
  /** Full refresh of the videos list (also resyncs after backend restarts). */
  loadVideos(): Promise<void>;
  /** POSTs one URL and optimistically prepends the resulting video. */
  addVideo(url: string): Promise<boolean>;
  /** Refreshes one video; a 404 triggers a full resync (backend restarted). */
  refreshVideo(videoId: string): Promise<void>;
  /** Loads a video's clips (404 → empty list, it just isn't detected yet). */
  loadClips(videoId: string): Promise<void>;
  /**
   * Dispatches a pipeline step. Returns true if accepted; a 409 (wrong state,
   * e.g. double-dispatch) returns false without surfacing an error.
   */
  runStep(videoId: string, step: PipelineStep, silent?: boolean): Promise<boolean>;
  /**
   * Retries a failed video: re-POST the inferred step, or re-add the URL.
   * Clips are passed by the caller so this callback stays referentially
   * stable (no store-state dependency → no effect churn).
   */
  retryVideo(video: Video, clips: Clip[] | undefined): Promise<void>;
  setAutoPilot(on: boolean): void;
}

interface StoreValue {
  state: AppState;
  actions: StoreActions;
}

const StoreContext = createContext<StoreValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initialState);
  // Guards concurrent transcript fetches without re-rendering.
  const transcriptFetches = useRef(new Set<string>());
  const cachedTranscripts = useRef(new Set<string>());

  /**
   * Best-effort transcript snapshot. The backend 404s this endpoint once the
   * video moves past `transcribed`, so callers invoke it exactly when a video
   * is observed at that status; failures are silent (the preview shows a hint).
   */
  const cacheTranscript = useCallback((video: Video) => {
    if (video.status !== 'transcribed') return;
    if (cachedTranscripts.current.has(video.id)) return;
    if (transcriptFetches.current.has(video.id)) return;
    transcriptFetches.current.add(video.id);
    void api
      .getTranscript(video.id)
      .then((transcript) => {
        cachedTranscripts.current.add(video.id);
        dispatch({ type: 'transcript/loaded', videoId: video.id, transcript });
      })
      .catch(() => undefined)
      .finally(() => transcriptFetches.current.delete(video.id));
  }, []);

  const loadVideos = useCallback(async () => {
    try {
      const videos = await api.getVideos();
      dispatch({ type: 'videos/loaded', videos });
      for (const video of videos) cacheTranscript(video);
    } catch (err) {
      // Initial/global load failure: mark loaded so the empty state renders;
      // the health indicator communicates that the backend is down.
      dispatch({ type: 'videos/loaded', videos: [] });
      if (err instanceof ApiError && err.code !== 'NETWORK_ERROR') {
        toast.error(`Failed to load videos: ${err.message}`);
      }
    }
  }, []);

  const addVideo = useCallback(async (url: string) => {
    try {
      const { id, status } = await api.createVideo(url);
      const now = new Date().toISOString();
      dispatch({
        type: 'video/upserted',
        video: {
          id,
          sourceUrl: url,
          title: null,
          durationSec: null,
          filePath: null,
          fileSizeBytes: null,
          status,
          error: null,
          createdAt: now,
          updatedAt: now,
        },
      });
      toast.success('Video added — download started.');
      return true;
    } catch (err) {
      const message = err instanceof ApiError ? err.message : String(err);
      toast.error(`Could not add video: ${message}`);
      return false;
    }
  }, []);

  const refreshVideo = useCallback(
    async (videoId: string) => {
      try {
        const video = await api.getVideo(videoId);
        dispatch({ type: 'video/upserted', video });
        cacheTranscript(video);
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) {
          // Backend restarted and lost its in-memory state: resync everything.
          await loadVideos();
        }
      }
    },
    [loadVideos, cacheTranscript],
  );

  const loadClips = useCallback(async (videoId: string) => {
    try {
      const clips = await api.getClips(videoId);
      dispatch({ type: 'clips/loaded', videoId, clips });
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        dispatch({ type: 'clips/loaded', videoId, clips: [] });
      }
    }
  }, []);

  const runStep = useCallback(
    async (videoId: string, step: PipelineStep, silent = false) => {
      try {
        await api.dispatchStep(videoId, step);
        if (!silent) toast.success(`${STEP_LABELS[step]} started.`);
        await refreshVideo(videoId);
        return true;
      } catch (err) {
        if (err instanceof ApiError && err.isConflict) {
          // Wrong state / already running — benign, just resync the video.
          await refreshVideo(videoId);
          return false;
        }
        const message = err instanceof ApiError ? err.message : String(err);
        toast.error(`${STEP_LABELS[step]} failed to start: ${message}`);
        return false;
      }
    },
    [refreshVideo],
  );

  const retryVideo = useCallback(
    async (video: Video, clips: Clip[] | undefined) => {
      // The backend only accepts step POSTs from happy-path statuses, so a
      // `failed` video usually can't resume in place. We still try the inferred
      // step first (cheap), and fall back to re-adding the URL as a fresh
      // video, which always works and lets auto-pilot re-run the pipeline.
      const step = retryStepFor(video, clips);
      if (step) {
        try {
          await api.dispatchStep(video.id, step);
          toast.success(`${STEP_LABELS[step]} restarted.`);
          await refreshVideo(video.id);
          return;
        } catch {
          // fall through to re-add
        }
      }
      const ok = await addVideo(video.sourceUrl);
      if (ok) {
        toast.info('Pipeline will re-run from the start for the new copy.');
      }
    },
    [addVideo, refreshVideo],
  );

  const setAutoPilot = useCallback((on: boolean) => {
    dispatch({ type: 'autopilot/set', on });
  }, []);

  const actions = useMemo<StoreActions>(
    () => ({
      loadVideos,
      addVideo,
      refreshVideo,
      loadClips,
      runStep,
      retryVideo,
      setAutoPilot,
    }),
    [loadVideos, addVideo, refreshVideo, loadClips, runStep, retryVideo, setAutoPilot],
  );

  const value = useMemo(() => ({ state, actions }), [state, actions]);

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside <AppProvider>.');
  return ctx;
}
