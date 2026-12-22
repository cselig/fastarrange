# FastArrange — AI-Powered Sheet Music Arrangement Studio

FastArrange generates on-demand, playable musical arrangements of classical works, Christmas carols, folk tunes, and songs for any user-specified combination of instruments. It exports **print-ready vector PDFs** (Full Conductor Score + Individual Instrument Parts) and **MuseScore-compatible MusicXML (`.mxl` / `.musicxml`)**, plus standard MIDI and an in-browser Web Audio preview.

## Architecture

FastArrange is structured as a single-project **Vercel Services** polyglot monorepo:

- **`apps/web` (Next.js + TypeScript + Vercel AI SDK)**
  - Autonomous **Research Agent** (`ToolLoopAgent`) that searches the built-in public-domain corpus, CPDL (ChoralWiki), TheSession.org, OpenScore/Mutopia GitHub repos, and MusicBrainz — or accepts user-uploaded MIDI/MusicXML/ABC files.
  - **Orchestration & Arranger Agent** (`Output.object()`) that plans voice roles and writes concert-pitch structured `ScoreIR`, with a self-healing repair loop driven by `music21` validation.
  - **Verovio WASM** engraving + **PDFKit / `svg-to-pdfkit`** vector PDF & ZIP bundle export.
  - **Studio UI** with 37 instruments, ensemble presets, part/transposition viewer, and Web Audio playback with per-part muting.
- **`apps/music-engine` (Python 3.12 + FastAPI + `music21`)**
  - Built-in curated public-domain repertoire + full `music21.corpus` search.
  - Symbolic score analysis (key, meter, tempo, harmony, melody/bass extraction).
  - Deterministic compilation, beat-sum & playable-range validation, automatic concert-to-written transposition (B♭, E♭, F, 8vb/8va), grand-staff formatting, `.mxl` packaging, and individual part extraction.
  - Optional headless MuseScore CLI adapter (`MUSESCORE_CLI_PATH` or `Dockerfile.vercel`) for native `.mscz` export.

## Local Quickstart

### 1. Configure your AI API Key

Create `apps/web/.env.local` with your **Google AI Studio Gemini key**:

```bash
GOOGLE_GENERATIVE_AI_API_KEY=your_gemini_api_key_here
```

*(You can also use `GEMINI_API_KEY`, `AI_GATEWAY_API_KEY` for Vercel AI Gateway, `ANTHROPIC_API_KEY`, or `OPENAI_API_KEY`.)*

### 2. Run Both Services Locally

```bash
npm run dev
```

This launches:
- **Studio Web App:** http://localhost:3000
- **Python `music21` Engine:** http://127.0.0.1:8000

### 3. Run Tests & Typechecks

```bash
npm run typecheck
npm test
```

## Deploying to Vercel

`vercel.json` is preconfigured for **Vercel Services** *(Beta on all plans)*, deploying both `apps/web` (Next.js) and private `apps/music-engine` (Python FastAPI) together with a private `MUSIC_ENGINE_INTERNAL_URL` binding.

1. Run `vercel` (or connect this Git repository in the Vercel dashboard).
2. Add `AI_GATEWAY_API_KEY` (or `GOOGLE_GENERATIVE_AI_API_KEY`) to your Vercel project environment variables.
3. *(Optional native `.mscz` mode)*: Switch `music-engine` in `vercel.json` to `"runtime": "container"` with `"entrypoint": "Dockerfile.vercel"` to include headless MuseScore CLI inside the container service.
