# FastArrange Instrument Reference (37 Supported Instruments)

Always author `ScoreIR` in **CONCERT PITCH**. `scripts/compile.py` automatically applies the written transposition listed below and orders staves in standard orchestral score order (Woodwinds → Brass → Percussion → Keyboards/Plucked → Voices → Strings).

## Woodwinds
| `instrumentId` | Name | Written Transposition | Clef | Beginner | Intermediate | Advanced |
| --- | --- | --- | --- | --- | --- | --- |
| `piccolo` | Piccolo | sounds 8va (`-P8`) | Treble | E5–D7 | D5–G7 | D5–C8 |
| `flute` | Flute | Concert | Treble | D4–E6 | C4–A6 | B3–C7 |
| `oboe` | Oboe | Concert | Treble | C4–C6 | Bb3–E6 | Bb3–G6 |
| `clarinet-bb` | B♭ Clarinet | in B♭ (`+M2`) | Treble | F3–G5 | D3–D6 | D3–G6 |
| `bass-clarinet` | Bass Clarinet | in B♭ (`+M9`) | Treble | F2–F4 | D2–C5 | C2–F5 |
| `bassoon` | Bassoon | Concert | Bass | D2–F4 | Bb1–Bb4 | Bb1–Eb5 |
| `soprano-sax` | Soprano Saxophone | in B♭ (`+M2`) | Treble | Bb3–Bb5 | Ab3–D6 | Ab3–F6 |
| `alto-sax` | E♭ Alto Saxophone | in E♭ (`+M6`) | Treble | Eb3–Eb5 | Db3–Ab5 | Db3–Bb5 |
| `tenor-sax` | B♭ Tenor Saxophone | in B♭ (`+M9`) | Treble | Bb2–Bb4 | Ab2–Eb5 | Ab2–F5 |
| `baritone-sax` | E♭ Baritone Saxophone | in E♭ (`+M13`) | Treble | Eb2–Eb4 | C2–Ab4 | C2–Bb4 |

## Brass
| `instrumentId` | Name | Written Transposition | Clef | Beginner | Intermediate | Advanced |
| --- | --- | --- | --- | --- | --- | --- |
| `french-horn` | French Horn in F | in F (`+P5`) | Treble | C3–Bb4 | G2–D5 | C2–F5 |
| `trumpet-bb` | B♭ Trumpet | in B♭ (`+M2`) | Treble | G3–E5 | F3–A5 | E3–C6 |
| `trombone` | Trombone | Concert | Bass | G2–F4 | E2–Bb4 | C2–D5 |
| `euphonium` | Euphonium | Concert | Bass | F2–F4 | D2–Bb4 | Bb1–D5 |
| `tuba` | Tuba | Concert | Bass | G1–F3 | E1–Bb3 | D1–D4 |

## Pitched Percussion
| `instrumentId` | Name | Written Transposition | Clef | Beginner | Intermediate | Advanced |
| --- | --- | --- | --- | --- | --- | --- |
| `timpani` | Timpani | Concert | Bass | F2–G3 | D2–A3 | C2–C4 |
| `glockenspiel` | Glockenspiel | sounds 15ma (`-P15`) | Treble | G5–G7 | G5–C8 | F5–C8 |
| `marimba` | Marimba | Concert | **Grand** | C3–C6 | A2–G6 | C2–C7 |
| `vibraphone` | Vibraphone | Concert | Treble | G3–C6 | F3–F6 | F3–F6 |

## Keyboards & Plucked
| `instrumentId` | Name | Written Transposition | Clef | Beginner | Intermediate | Advanced |
| --- | --- | --- | --- | --- | --- | --- |
| `piano` | Piano | Concert | **Grand** | C2–C6 | E1–C7 | A0–C8 |
| `organ` | Organ | Concert | **Grand** | C2–C6 | C2–G6 | C2–C7 |
| `harpsichord` | Harpsichord | Concert | **Grand** | F2–C6 | C2–F6 | A1–A6 |
| `harp` | Harp | Concert | **Grand** | E2–C6 | G1–C7 | C1–G7 |
| `acoustic-guitar` | Acoustic Guitar | sounds 8vb (`+P8`) | Treble | E2–C5 | E2–G5 | E2–C6 |
| `classical-guitar` | Classical Guitar | sounds 8vb (`+P8`) | Treble | E2–C5 | E2–G5 | E2–B5 |
| `ukulele` | Ukulele | Concert | Treble | C4–G5 | C4–C6 | C4–E6 |
| `mandolin` | Mandolin | Concert | Treble | G3–C6 | G3–G6 | G3–C7 |
| `electric-bass` | Electric Bass | sounds 8vb (`+P8`) | Bass | E1–E3 | E1–C4 | E1–G4 |

## Voices
| `instrumentId` | Name | Written Transposition | Clef | Beginner | Intermediate | Advanced |
| --- | --- | --- | --- | --- | --- | --- |
| `soprano` | Soprano | Concert | Treble | C4–G5 | C4–A5 | A3–C6 |
| `alto` | Alto | Concert | Treble | G3–C5 | F3–D5 | E3–F5 |
| `tenor` | Tenor | sounds 8vb (`+P8`) | Treble | C3–G4 | C3–A4 | A2–C5 |
| `baritone` | Baritone | Concert | Bass | A2–E4 | G2–F4 | F2–A4 |
| `bass-voice` | Bass Voice | Concert | Bass | F2–C4 | E2–D4 | C2–E4 |

## Strings
| `instrumentId` | Name | Written Transposition | Clef | Beginner | Intermediate | Advanced |
| --- | --- | --- | --- | --- | --- | --- |
| `violin` | Violin | Concert | Treble | G3–A5 | G3–E6 | G3–C7 |
| `viola` | Viola | Concert | Alto | C3–C5 | C3–G5 | C3–C6 |
| `cello` | Cello | Concert | Bass | C2–E4 | C2–C5 | C2–G5 |
| `contrabass` | Double Bass | sounds 8vb (`+P8`) | Bass | E1–D3 | E1–G3 | E1–C4 |

> **Grand-staff note:** For `piano`, `organ`, `harpsichord`, `harp`, and `marimba`, populate **both** `events` (right-hand treble staff) and `bassEvents` (left-hand bass staff) in every measure.
