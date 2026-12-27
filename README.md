# FastArrange — Antigravity Skill for AI Music Arrangements

**FastArrange** is a self-contained Antigravity skill that produces on-demand, playable sheet music arrangements of classical works, Christmas carols, folk tunes, hymns, and songs for any user-specified combination of instruments.

Because Antigravity itself acts as the musicological researcher and arranger, **no web server, hosting, or separate API key is required**. Bundled CLI scripts handle deterministic `music21` compilation, beat-sum & playable-range validation, automatic concert-to-written transposition, MuseScore-ready MusicXML (`.mxl` / `.musicxml`), MIDI, and Verovio vector PDF engraving.

## Installation

1. Bootstrap dependencies (Python `music21` + Node `verovio`/`pdfkit`):
   ```bash
   bash ~/src/fastarrange/scripts/setup.sh
   ```
2. Symlink into Antigravity's global skills directory (automatically discovered in every workspace):
   ```bash
   mkdir -p ~/.gemini/config/skills
   ln -sfn ~/src/fastarrange ~/.gemini/config/skills/arrange
   ```

## Usage

Just ask Antigravity in any conversation:
- *"Arrange Silent Night for Violin, B♭ Clarinet, and Cello and export PDF + MuseScore files"*
- *"Make a beginner Brass Quartet arrangement of Jingle Bells"*
- *"Re-arrange `my-song.mid` for Flute, Classical Guitar, and Piano"*

## Scripts & Tests

- `scripts/research.py` — Search curated public-domain repertoire, `music21.corpus`, CPDL, TheSession, and MusicBrainz, and analyze symbolic scores into compact `MusicalBlueprint` JSON.
- `scripts/compile.py` — Compile concert-pitch `ScoreIR` JSON via `music21` into validated, transposed `.musicxml`, `.mxl` (MuseScore 3 & 4), `.mid`, individual parts, and optional `.mscz`.
- `scripts/engrave.mjs` — Engrave MusicXML into publication-grade vector PDFs (Full Score + all Individual Parts) via Verovio WASM + PDFKit, with optional PNG preview.
- `scripts/publish.py` — Publish any output folder live to the Vercel + Vercel Blob iPad web app (or local `web/public/library/`).
- Run tests: `npm test` (runs `.venv/bin/pytest tests/ -v`).

## iPad Sheet Music Web App (`web/`)

The [`web/`](./web) directory is a Next.js App Router iPad sheet music library and PDF.js Stand Mode viewer backed by **Vercel Blob** (with automatic local filesystem fallback for development).

### Features
- **Public Sheet Music Library**: Search by title/composer/key, filter by instrument, pin your default instrument (*My Part*), and preview synthesized MP3s inline.
- **iPad Music Stand Viewer**: Retina-sharp `pdfjs-dist` canvas rendering, automatic **2-page spread in landscape**, tap left/right edge or swipe or use a **Bluetooth page-turn pedal**, tap center to hide controls, **Screen Wake Lock**, 1-tap raw PDF (AirPrint / forScore), `.mxl` download, and PWA *Add to Home Screen* support.

### Deploying to Vercel + Vercel Blob
1. Import this repository in Vercel and set **Root Directory** to `web`.
2. In the Vercel project's **Storage** tab, create and connect a **Vercel Blob** store (this automatically adds `BLOB_READ_WRITE_TOKEN`).
3. Add one Environment Variable in Vercel:
   - `FASTARRANGE_PUBLISH_TOKEN` — a random secret (e.g. `openssl rand -hex 32`) used to authorize `scripts/publish.py`.
4. Deploy!

### Publishing Arrangements from the Skill
Set these environment variables locally (or pass `--url` / `--token`):
```bash
export FASTARRANGE_WEB_URL="https://your-app.vercel.app"
export FASTARRANGE_PUBLISH_TOKEN="your-secret-token"
.venv/bin/python scripts/publish.py output/silent-night
```
Arrangements go live immediately (~2 seconds) with a shareable URL like `https://your-app.vercel.app/a/silent-night`.

