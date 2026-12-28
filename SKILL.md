---
name: arrange
description: >-
  Creates on-demand, playable sheet music arrangements of classical works, Christmas carols,
  folk tunes, hymns, or popular songs for any user-specified combination of instruments,
  producing print-ready vector PDFs (full score + individual transposed parts), MuseScore-compatible
  MusicXML (.mxl / .musicxml), MIDI, and MP3 audio previews. Use whenever the user asks to arrange or transcribe a song
  for specific instruments, re-arrange an uploaded MIDI/MusicXML/ABC file, or generate printable
  sheet music PDFs or MuseScore files.
---

# FastArrange — AI-Powered Music Arrangement Skill

Produce playable, publication-grade sheet music arrangements for any custom ensemble by combining your own musical research & orchestration reasoning with deterministic `music21` compilation/transposition and Verovio vector PDF engraving.

All helper scripts live inside this skill's directory (`SKILL_DIR`, the folder containing this `SKILL.md`).

## Step 0: Copyright Check (Fail Fast)

If the user requested a song by title **without** supplying their own MIDI, MusicXML, MXL, or ABC file, check immediately whether the piece is under copyright (e.g., modern popular songs, film/Broadway soundtracks, or works not yet in the public domain).
- **If the piece is copyrighted (or you determine during Step 2 that no public-domain score exists because it is under copyright)**: **stop immediately**. Do **not** run `setup.sh`, do **not** scrape copyrighted sheet music, and do **not** generate, compile, engrave, render, or publish a stylistic or original substitute.
- Warn the user right away that the piece cannot be arranged because of copyright restrictions, let them know they can either provide their own MIDI/MusicXML/ABC file to re-arrange or request a public-domain work instead, and terminate.

## Step 1: Ensure Toolchain Is Ready (Idempotent)

Check whether `.venv/bin/python` and `node_modules/verovio` exist inside `SKILL_DIR`. If not, run:

```bash
bash <SKILL_DIR>/scripts/setup.sh
```

## Step 2: Research the Song & Extract a Musical Blueprint

### Option A — User provided a song title
1. Search the built-in public-domain repertoire (`music21.corpus` + curated Christmas carols & classical themes) and open online archives (CPDL ChoralWiki, TheSession.org, MusicBrainz):
   ```bash
   <SKILL_DIR>/.venv/bin/python <SKILL_DIR>/scripts/research.py search "<song title>"
   ```
2. If a public-domain symbolic score is found (`corpusHits` or `symbolicUrl`), extract its exact melody, bass, key, meter, tempo, and chord progression into a compact Musical Blueprint. **Prefer notation-native symbolic sources** (MusicXML, `.mxl`, ABC, Kern) over sequenced MIDI whenever available, since sequenced MIDI often truncates note-off durations and omits explicit articulations:
   ```bash
   <SKILL_DIR>/.venv/bin/python <SKILL_DIR>/scripts/research.py analyze --corpus "<corpus_id>"
   # or --url "<public_domain_symbolic_url>"
   ```
3. **Copyrighted works**: Never scrape copyrighted sheet music files, and never silently or proactively substitute an original "stylistic" arrangement. As soon as you recognize that a piece cannot be arranged due to copyright, warn the user clearly and terminate immediately (inviting them to supply their own MIDI/MusicXML/ABC file or choose a public-domain piece).

### Option B — User supplied a local MIDI, MusicXML, MXL, or ABC file
Analyze it directly:
```bash
<SKILL_DIR>/.venv/bin/python <SKILL_DIR>/scripts/research.py analyze --file "<path_to_file>"
```

## Step 3: Plan Orchestration & Author Concert-Pitch `ScoreIR` JSON

Before writing notes, consult:
- [Instrument Ranges, Transpositions & Idioms](./references/instruments.md) — exact `instrumentId` values, difficulty-scaled concert ranges, and grand-staff rules.
- [ScoreIR JSON Schema & Beat-Math Rules](./references/score-ir-schema.md) — exact JSON format and measure duration rules.
- [Silent Night Trio Example](./examples/silent-night-trio.score.json) — golden reference structure.

Key rules when writing `<output_dir>/score.json`:
1. **Always write ALL pitches in CONCERT PITCH** (e.g., `"Bb3"`, `"F#4"`, `"C5"`). `compile.py` automatically applies exact written transpositions (B♭ Clarinet/Trumpet +M2, F Horn +P5, E♭ Alto Sax +M6, Guitar/Contrabass +P8, etc.) and transposed key signatures.
2. **Choose an ensemble-friendly concert key** so transposing instruments don't end up in extreme keys (e.g., B♭, F, C, G, or D major).
3. **Preserve authentic melodies** from the Musical Blueprint (transposed cleanly to the chosen concert key) while crafting idiomatic counter-melodies, inner harmonies, and bass lines tailored to each instrument's range and the requested difficulty (`beginner`, `intermediate`, `advanced`).
4. **Grand-staff instruments** (`piano`, `organ`, `harp`, `harpsichord`, `marimba`): populate **both** `events` (RH treble) and `bassEvents` (LH bass) on every measure.
5. **Tablature (TAB-only) for fretted instruments**: `ukulele` (4-line `G4–C4–E4–A4`), `acoustic-guitar`, and `classical-guitar` (6-line `E2–A2–D3–G3–B3–E4`) automatically compile and engrave as **TAB-only** with idiomatic open/low-position fret assignments (set `"tablature": false` on a part to force standard notation, or `"tablature": true` to enable TAB on `electric-bass` or `mandolin`). For chordal accompaniment parts (`role: "chords"`), write **one sustained chord per chord change** (e.g. a single full-bar chord when harmony stays the same, splitting only when the chord changes, plus rests where the instrument is silent) rather than busy repeated strum rhythms.
6. **Exact beat math**: Every measure's events must sum exactly to the time signature (`4/4` = 4.0, `3/4` = 3.0, `6/8` = 3.0, `2/4` = 2.0 quarter-notes).
6. **Rhythmic readability & source-faithful articulations**: Favor clean, sight-readable notation over literal MIDI gate lengths:
   - Never write detached short notes as `sixteenth` + `sixteenth` rest or `sixteenth` + complex dotted rest chains (e.g., `16th + half rest + dotted-eighth rest`). Write plain **`eighth`** notes followed by clean, beat-aligned rests.
   - Write beat-spanning `16th + 8th rest + 16th` figures as beamed **`dotted-eighth` + `sixteenth`** pairs.
   - Write `dotted-eighth + 16th rest` on a beat as a clean **`quarter`** note.
   - **Reference the source score before adding articulations or slurs**: Never infer `accent`, `marcato`, or `staccato` from raw MIDI velocity (sequencers boost solo melody velocities), and include authentic phrasing slurs (`"slur": "start"` / `"stop"`, including cross-barline slurs) matched to the source score.

## Step 4: Compile, Validate & Self-Heal in `music21`

1. First run in `--strict` mode to catch any beat-sum or out-of-range issues:
   ```bash
   <SKILL_DIR>/.venv/bin/python <SKILL_DIR>/scripts/compile.py <output_dir>/score.json --out <output_dir> --strict
   ```
2. If any `severity: "error"` issues are reported, fix those exact measures in `<output_dir>/score.json` and re-run without `--strict` (which keeps automatic safety-net guards enabled):
   ```bash
   <SKILL_DIR>/.venv/bin/python <SKILL_DIR>/scripts/compile.py <output_dir>/score.json --out <output_dir>
   ```
   *(Pass `--mscz` too if the user wants a native `.mscz` file and MuseScore CLI is installed locally; otherwise `.mxl` and `.musicxml` open natively in MuseScore 3 & 4.)*

## Step 5: Engrave Vector PDFs & Visually Verify

Engrave the full score and every individual instrument part into print-ready vector PDFs, plus a PNG preview of the full score:

```bash
node <SKILL_DIR>/scripts/engrave.mjs --dir <output_dir> --png
```

Inspect the generated `*-full-score.pdf.png` using `read_file` to verify that staves, clefs, key signatures, transpositions, noteheads, beams, and dynamics look crisp and uncluttered.

## Step 6: Render MP3 Audio Preview

Synthesize the compiled MIDI file into a peak-normalized stereo MP3 audio preview (uses macOS CoreAudio General MIDI DLS synth with chamber reverb on macOS, or FluidSynth on Linux):

```bash
<SKILL_DIR>/.venv/bin/python <SKILL_DIR>/scripts/render_audio.py <output_dir>/<slug>.mid
```

This writes `<output_dir>/<slug>.mp3` (192 kbps stereo) and prints duration, peak level, and file size as JSON.

## Step 7: Deliver Outputs

Present clickable `file://` links to the user for:
- **Full Conductor Score PDF** (`*-full-score.pdf`)
- **Individual Transposed Part PDFs** (`parts/*.pdf`)
- **MuseScore / MusicXML files** (`*-full-score.mxl`, `parts/*.mxl`, and `.musicxml`)
- **Audio Preview MP3** (`*.mp3`) and **Standard MIDI** (`*.mid`)
- Plus a concise summary of the researched source, chosen key/tempo, and any transpositions applied.

## Step 8: Publish to the iPad Web App (Optional / When Configured)

If `FASTARRANGE_WEB_URL` and `FASTARRANGE_PUBLISH_TOKEN` are configured (or the user asks to publish to their iPad viewer), upload the arrangement bundle live to Vercel Blob:

```bash
<SKILL_DIR>/.venv/bin/python <SKILL_DIR>/scripts/publish.py <output_dir>
```

- When `FASTARRANGE_WEB_URL` is set (or `--url <https://...>` is passed), `publish.py` uploads each PDF, MusicXML/MXL, MP3, and `manifest.json` to `/api/publish/*` and prints a live `viewerUrl` ready to open on an iPad.
- Pass `--local` (or omit `FASTARRANGE_WEB_URL`) to publish directly into `web/public/library/` for local preview.

