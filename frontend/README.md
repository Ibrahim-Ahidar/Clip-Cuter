# AI Clipper — Frontend

Single-page dashboard for the local AI Video Clipper. React + Vite +
TypeScript + TailwindCSS + shadcn/ui.

## Run (side by side with the backend)

Terminal 1 — backend (from `AI-Clipper/`):

```bash
pnpm dev          # Express API on http://127.0.0.1:3000
```

Terminal 2 — frontend (from `AI-Clipper/frontend/`):

```bash
pnpm install
pnpm dev          # Vite on http://localhost:5173
```

Open http://localhost:5173, paste a YouTube URL, and (with Auto-pilot ON)
watch the pipeline run: Download → Transcribe → Detect → Cut → Subtitle →
Export.

The backend has no CORS middleware; the Vite dev server proxies `/api` and
`/health` to `http://127.0.0.1:3000` (see `vite.config.ts`), so the browser
only makes same-origin requests.

## Scripts

| Script         | Purpose                                  |
| -------------- | ---------------------------------------- |
| `pnpm dev`     | Vite dev server with proxy + HMR         |
| `pnpm build`   | Type-check (`tsc -b`) and produce `dist/`|
| `pnpm preview` | Serve the production build locally       |

## Structure

```
src/
  api/        typed fetch client + backend type mirrors
  components/ presentational components (+ shadcn/ui in components/ui)
  context/    Context + useReducer store (videos, clips, auto-pilot)
  hooks/      polling, auto-pilot, backend health
  lib/        cn, formatting, pipeline stage mapping
  pages/      Dashboard
```

## Notes

- **State is in-memory on the backend** — restarting it clears all videos.
  The UI treats `GET /api/videos` as the source of truth and resyncs
  automatically when a polled video disappears (404).
- **Auto-pilot** (header toggle, ON by default) advances each video to the
  next pipeline step as soon as it reaches a resting state. Turn it OFF to
  get per-step buttons on each video card.
- **Transcripts** are only served by the backend while a video rests at
  `transcribed`, so the store snapshots them in passing during polling; the
  preview uses that session cache afterwards.
