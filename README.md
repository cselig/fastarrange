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
   ln -sfn ~/src/fastarrange ~/.gemini/config/skills/fastarrange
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
- Run tests: `npm test` (runs `.venv/bin/pytest tests/ -v`).
