# AI Clipper

**Turn long YouTube videos into scored, subtitled 9:16 shorts — entirely on your machine.**

AI Clipper is a local-first video pipeline: paste a URL, and it downloads the source, transcribes speech with Whisper, finds viral moments with a local LLM (Ollama), cuts clips with FFmpeg, burns subtitles, and exports ready-to-post vertical shorts with social captions and hashtags.

No cloud APIs. No API keys. Your media never leaves your computer.

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A520-339933?logo=node.js&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-green)

## Features

- **Full pipeline** — Download → Transcribe → Detect → Cut → Subtitle → Export
- **AI clip detection** — Ollama (Qwen3) scores viral-worthy moments from timestamped transcripts
- **Vertical export** — 1080×1920 shorts with blurred background, or original aspect ratio
- **Auto-pilot dashboard** — React UI drives the pipeline end-to-end with live status
- **Social metadata** — Auto-generated captions, hooks, and hashtags per clip
- **Clean architecture** — TypeScript, Express 5, DI container, Zod validation, job runner

## Tech stack

| Layer | Technologies |
| --- | --- |
| Backend | Node.js 20+, TypeScript, Express 5, Zod, undici |
| Frontend | React 19, Vite 8, Tailwind CSS 4, shadcn/ui |
| AI / Media | yt-dlp, OpenAI Whisper, Ollama, FFmpeg |

## Prerequisites

Install these **before** running the app:

| Tool | Purpose | Install |
| --- | --- | --- |
| **Node.js** ≥ 20 | Runtime | [nodejs.org](https://nodejs.org/) |
| **pnpm** | Package manager | `corepack enable pnpm` |
| **yt-dlp** | YouTube download | `pip install yt-dlp` or [releases](https://github.com/yt-dlp/yt-dlp/releases) |
| **FFmpeg** | Cut, merge, subtitle, export | [ffmpeg.org](https://ffmpeg.org/download.html) |
| **Whisper** | Speech-to-text | `pip install openai-whisper` |
| **Ollama** | Local LLM for clip detection | [ollama.com](https://ollama.com/) |

After installing Ollama, pull a model:

```bash
ollama pull qwen3:4b    # faster, good for testing
ollama pull qwen3:8b    # better quality
```

> **Windows tip:** If `yt-dlp`, `whisper`, or `ffmpeg` aren't on your PATH, set their full paths in `.env` (see `.env.example`).

## Quick start

```bash
# 1. Clone and install
git clone https://github.com/Ibrahim-Ahidar/Clip-Cuter.git
cd Clip-Cuter
pnpm install

# 2. Configure (optional — sensible defaults are built in)
cp .env.example .env

# 3. Start the backend
pnpm dev                  # http://127.0.0.1:3000

# 4. In a second terminal, start the frontend
cd frontend
pnpm install
pnpm dev                  # http://localhost:5173
```

Open **http://localhost:5173**, paste a YouTube URL, and watch the pipeline run.

Verify the API is up:

```bash
curl http://127.0.0.1:3000/health
```

## Scripts

### Backend (root)

| Script | Purpose |
| --- | --- |
| `pnpm dev` | Run API with hot reload |
| `pnpm build` | Compile TypeScript to `dist/` |
| `pnpm start` | Run compiled server |
| `pnpm typecheck` | Type-check without emit |
| `pnpm build:all` | Build backend + frontend |

### Frontend (`frontend/`)

| Script | Purpose |
| --- | --- |
| `pnpm dev` | Vite dev server (proxies API) |
| `pnpm build` | Production build |
| `pnpm lint` | Run oxlint |
| `pnpm preview` | Preview production build |

## How it works

```
YouTube URL
    │
    ▼
┌──────────┐    ┌────────────┐    ┌──────────────┐    ┌──────────┐
│ yt-dlp   │───▶│  Whisper   │───▶│ Ollama/Qwen3 │───▶│  FFmpeg  │
│ download │    │ transcribe │    │ detect clips │    │ cut/sub  │
└──────────┘    └────────────┘    └──────────────┘    └──────────┘
                                                            │
                                                            ▼
                                                    ┌──────────────┐
                                                    │ vertical 9:16│
                                                    │ + captions   │
                                                    └──────────────┘
```

1. **Download** — yt-dlp fetches the video and merges best MP4 streams
2. **Transcribe** — Whisper produces timestamped segments
3. **Detect** — Ollama analyzes the transcript and returns scored clip candidates (title, time range, viral score, reason)
4. **Cut** — FFmpeg extracts each clip with frame-accurate boundaries
5. **Subtitle** — Hard-subtitles are burned into each clip
6. **Export** — Vertical 9:16 render (blurred background) or original aspect; Ollama generates social metadata

## API

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/health` | Liveness check |
| `POST` | `/api/videos` | Submit a YouTube URL (starts download) |
| `GET` | `/api/videos` | List all videos |
| `GET` | `/api/videos/:id` | Get video status |
| `POST` | `/api/videos/:id/transcribe` | Start transcription |
| `POST` | `/api/videos/:id/detect-clips` | Start clip detection |
| `POST` | `/api/videos/:id/cut-clips` | Cut detected clips |
| `POST` | `/api/videos/:id/subtitle-clips` | Burn subtitles |
| `POST` | `/api/videos/:id/export-clips` | Export final videos |
| `GET` | `/api/videos/:id/transcript` | Get transcript JSON |
| `GET` | `/api/videos/:id/clips` | List detected clips |
| `GET` | `/api/videos/:id/exports` | List exported files |
| `GET` | `/api/clips/:id/file` | Stream clip video (`?variant=raw\|subtitled`) |

## Configuration

Copy `.env.example` to `.env`. Key settings:

| Variable | Default | Description |
| --- | --- | --- |
| `DATA_DIR` | `~/.ai-clipper/data` | Where videos and clips are stored |
| `WHISPER_MODEL` | `base` | Whisper model size (`tiny` for fast tests) |
| `OLLAMA_MODEL` | `qwen3:8b` | LLM for clip detection |
| `OLLAMA_TIMEOUT_MS` | `600000` | Ollama request timeout (10 min) |
| `EXPORT_FORMAT` | `vertical` | `vertical` (9:16) or `original` |
| `CLIP_MAX_COUNT` | `10` | Max clips per detection run |

Media files are stored under `DATA_DIR` (outside the project folder by default) so large videos don't sync to cloud drives.

## Project structure

```
AI-Clipper/
├── src/                    # Backend (TypeScript, Express)
│   ├── controllers/        # HTTP adapters
│   ├── jobs/               # Background pipeline jobs
│   ├── services/           # Download, transcribe, detect, cut, export
│   ├── lib/                # DI container (composition root)
│   └── ...
├── frontend/               # React dashboard
│   └── src/
│       ├── api/            # Typed REST client
│       ├── components/     # UI components
│       ├── context/        # Global state (Context + useReducer)
│       └── hooks/          # Polling, auto-pilot, health
├── .env.example
└── .github/workflows/      # CI (typecheck + build + lint)
```

## Architecture

The backend follows **Clean Architecture** with dependency inversion:

- **Controllers** translate HTTP ↔ domain calls
- **Jobs** run long work off the request cycle
- **Services** wrap external tools (yt-dlp, Whisper, Ollama, FFmpeg)
- **Interfaces** define contracts; implementations are wired in `src/lib/container.ts`

```
Request → middleware → routes → controllers → jobs → services → external tools
```

## Known limitations

- **In-memory state** — Restarting the backend clears the video list (persistence is on disk under `DATA_DIR`, but the index is in-memory)
- **Localhost only** — No auth; designed for single-user local use
- **No CORS** — Frontend uses a Vite dev proxy; production needs a reverse proxy
- **CPU/GPU bound** — Transcription and LLM inference can take several minutes on long videos

## Roadmap

- [ ] SQLite persistence for video/clip index
- [ ] Docker Compose setup
- [ ] Unit tests for clip detection chunking and sanitization
- [ ] Production static serving (serve `frontend/dist` behind nginx)

## License

[MIT](LICENSE)
