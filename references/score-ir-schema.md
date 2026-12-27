# ScoreIR JSON Schema & Beat-Math Rules

`scripts/compile.py` accepts a single JSON file conforming to `ScoreIR`:

```json
{
  "title": "Silent Night",
  "subtitle": "Chamber Trio Arrangement",
  "composer": "Franz Xaver Gruber",
  "arranger": "FastArrange",
  "keySignature": "Bb major",
  "timeSignature": "6/8",
  "tempoBpm": 72,
  "tempoMarking": "Andante pastorale",
  "difficulty": "intermediate",
  "parts": [
    {
      "id": "violin-1",
      "instrumentId": "violin",
      "name": "Violin",
      "role": "melody",
      "measures": [
        {
          "number": 1,
          "rehearsalMark": "A",
          "chordSymbols": ["Bb"],
          "events": [
            { "pitches": ["F4"], "duration": "dotted-eighth", "dynamic": "mp", "slur": "start" },
            { "pitches": ["G4"], "duration": "sixteenth" },
            { "pitches": ["F4"], "duration": "eighth" },
            { "pitches": ["D4"], "duration": "dotted-quarter", "slur": "stop" }
          ]
        }
      ]
    }
  ]
}
```

## Allowed `duration` Values (in Quarter-Note Lengths)

| `duration` | Quarter-Notes | Common Use |
| --- | --- | --- |
| `dotted-whole` | `6.0` | Full bar in 6/4 or 12/8 |
| `whole` | `4.0` | Full bar in 4/4 |
| `dotted-half` | `3.0` | Full bar in 3/4 or 6/8 |
| `half` | `2.0` | Half bar in 4/4, full bar in 2/4 |
| `dotted-quarter` | `1.5` | 1 compound beat in 6/8 |
| `quarter` | `1.0` | 1 beat in 4/4, 3/4, 2/4 |
| `dotted-eighth` | `0.75` | Dotted-eighth + sixteenth pair |
| `triplet-quarter` | `0.6667` | Quarter-note triplet |
| `eighth` | `0.5` | Half beat in 4/4, 1 eighth in 6/8 |
| `triplet-eighth` | `0.3333` | Eighth-note triplet (3 = 1.0) |
| `sixteenth` | `0.25` | Quarter of a beat |

## Measure Beat-Sum Totals
- `4/4` → `4.0` quarter-notes per measure
- `3/4` → `3.0` quarter-notes per measure
- `2/4` → `2.0` quarter-notes per measure
- `6/8` → `3.0` quarter-notes per measure (6 eighths = 3.0)
- `3/8` → `1.5` quarter-notes per measure (3 eighths = 1.5)

## Event Fields
- `pitches`: array of concert pitch strings (`["C4"]`, `["C4", "E4", "G4"]`), or `[]` for a rest. Use `b` for flats (`"Bb3"`, `"Eb4"`) and `#` for sharps (`"F#4"`).
- `duration`: one of the allowed strings above.
- `tie` *(optional)*: `"start" | "continue" | "stop"`
- `slur` *(optional)*: `"start" | "stop"` (supports both within-measure and cross-barline slurs)
- `articulation` *(optional)*: `"staccato" | "tenuto" | "accent" | "marcato" | "fermata"`
- `dynamic` *(optional)*: `"ppp" | "pp" | "p" | "mp" | "mf" | "f" | "ff" | "fff" | "sfz"`
- `lyric` *(optional)*: syllable string (e.g., `"Si-"`, `"lent"`)
- `clef` *(measure-level, optional)*: `"treble" | "alto" | "tenor" | "bass"` for mid-piece clef changes (e.g., switching Cello to `"tenor"` clef for high passages and back to `"bass"`).
- `bassEvents` *(measure-level, optional)*: left-hand bass staff events **only** for grand-staff instruments (`piano`, `organ`, `harpsichord`, `harp`, `marimba`).

## Rhythmic Readability Rules
Favor clean, idiomatic engraving over literal MIDI note-off truncation:
- **Detached 16th + rest → 8th note**: On an eighth-note boundary (`0.0`, `0.5`, `1.0`, …), replace `sixteenth` + `sixteenth` rest with a plain `eighth` note. Replace `sixteenth` + complex rest chains (e.g., `sixteenth` + `half` rest + `dotted-eighth` rest in 3/4) with `eighth` + beat-aligned rests (`eighth` rest + `half` rest).
- **16th + 8th rest + 16th → dotted-eighth + sixteenth**: When spanning a full beat, write `dotted-eighth` + `sixteenth` so they beam together cleanly.
- **Dotted-eighth + 16th rest → quarter note**: When starting on a beat, promote to a `quarter` note (and clean beat-aligned following rests).
- **Source-faithful articulations**: Do not automatically invent `staccato` dots when simplifying detached durations—consult the source score to decide whether `staccato`, `tenuto`, or `accent` belongs on a passage.
