from __future__ import annotations

from dataclasses import dataclass
from typing import Callable
from music21 import instrument as m21_inst


@dataclass(frozen=True)
class InstrumentSpec:
    id: str
    name: str
    abbreviation: str
    family: str
    score_order: int
    clef: str  # "treble", "alto", "tenor", "bass", "grand"
    # Interval from CONCERT pitch to WRITTEN pitch (e.g. "M2" for Bb Clarinet: concert C4 -> written D4)
    concert_to_written: str | None
    transposition_label: str
    is_grand_staff: bool
    midi_program: int
    # Playable CONCERT MIDI ranges by difficulty: (low_midi, high_midi)
    range_beginner: tuple[int, int]
    range_intermediate: tuple[int, int]
    range_advanced: tuple[int, int]
    m21_factory: Callable[[], m21_inst.Instrument]


INSTRUMENT_SPECS: dict[str, InstrumentSpec] = {
    # --- Woodwinds ---
    "piccolo": InstrumentSpec(
        id="piccolo", name="Piccolo", abbreviation="Picc.", family="woodwinds", score_order=10,
        clef="treble", concert_to_written="-P8", transposition_label="sounds 8va",
        is_grand_staff=False, midi_program=72,
        range_beginner=(76, 98), range_intermediate=(74, 103), range_advanced=(74, 108),
        m21_factory=m21_inst.Piccolo,
    ),
    "flute": InstrumentSpec(
        id="flute", name="Flute", abbreviation="Fl.", family="woodwinds", score_order=11,
        clef="treble", concert_to_written=None, transposition_label="in C (Concert)",
        is_grand_staff=False, midi_program=73,
        range_beginner=(62, 88), range_intermediate=(60, 93), range_advanced=(59, 96),
        m21_factory=m21_inst.Flute,
    ),
    "oboe": InstrumentSpec(
        id="oboe", name="Oboe", abbreviation="Ob.", family="woodwinds", score_order=12,
        clef="treble", concert_to_written=None, transposition_label="in C (Concert)",
        is_grand_staff=False, midi_program=68,
        range_beginner=(60, 84), range_intermediate=(58, 88), range_advanced=(58, 91),
        m21_factory=m21_inst.Oboe,
    ),
    "clarinet-bb": InstrumentSpec(
        id="clarinet-bb", name="B♭ Clarinet", abbreviation="Cl. (B♭)", family="woodwinds", score_order=13,
        clef="treble", concert_to_written="M2", transposition_label="in B♭",
        is_grand_staff=False, midi_program=71,
        range_beginner=(53, 79), range_intermediate=(50, 86), range_advanced=(50, 91),
        m21_factory=m21_inst.Clarinet,
    ),
    "bass-clarinet": InstrumentSpec(
        id="bass-clarinet", name="Bass Clarinet", abbreviation="B. Cl. (B♭)", family="woodwinds", score_order=14,
        clef="treble", concert_to_written="M9", transposition_label="in B♭ (sounds M9 lower)",
        is_grand_staff=False, midi_program=71,
        range_beginner=(41, 65), range_intermediate=(38, 72), range_advanced=(36, 77),
        m21_factory=m21_inst.BassClarinet,
    ),
    "bassoon": InstrumentSpec(
        id="bassoon", name="Bassoon", abbreviation="Bsn.", family="woodwinds", score_order=15,
        clef="bass", concert_to_written=None, transposition_label="in C (Concert)",
        is_grand_staff=False, midi_program=70,
        range_beginner=(38, 65), range_intermediate=(34, 70), range_advanced=(34, 75),
        m21_factory=m21_inst.Bassoon,
    ),
    "soprano-sax": InstrumentSpec(
        id="soprano-sax", name="Soprano Saxophone", abbreviation="S. Sax (B♭)", family="woodwinds", score_order=16,
        clef="treble", concert_to_written="M2", transposition_label="in B♭",
        is_grand_staff=False, midi_program=64,
        range_beginner=(58, 82), range_intermediate=(56, 86), range_advanced=(56, 89),
        m21_factory=m21_inst.SopranoSaxophone,
    ),
    "alto-sax": InstrumentSpec(
        id="alto-sax", name="E♭ Alto Saxophone", abbreviation="A. Sax (E♭)", family="woodwinds", score_order=17,
        clef="treble", concert_to_written="M6", transposition_label="in E♭",
        is_grand_staff=False, midi_program=65,
        range_beginner=(51, 75), range_intermediate=(49, 80), range_advanced=(49, 82),
        m21_factory=m21_inst.AltoSaxophone,
    ),
    "tenor-sax": InstrumentSpec(
        id="tenor-sax", name="B♭ Tenor Saxophone", abbreviation="T. Sax (B♭)", family="woodwinds", score_order=18,
        clef="treble", concert_to_written="M9", transposition_label="in B♭",
        is_grand_staff=False, midi_program=66,
        range_beginner=(46, 70), range_intermediate=(44, 75), range_advanced=(44, 77),
        m21_factory=m21_inst.TenorSaxophone,
    ),
    "baritone-sax": InstrumentSpec(
        id="baritone-sax", name="E♭ Baritone Saxophone", abbreviation="B. Sax (E♭)", family="woodwinds", score_order=19,
        clef="treble", concert_to_written="M13", transposition_label="in E♭",
        is_grand_staff=False, midi_program=67,
        range_beginner=(39, 63), range_intermediate=(36, 68), range_advanced=(36, 70),
        m21_factory=m21_inst.BaritoneSaxophone,
    ),
    # --- Brass ---
    "french-horn": InstrumentSpec(
        id="french-horn", name="French Horn in F", abbreviation="Hn. (F)", family="brass", score_order=20,
        clef="treble", concert_to_written="P5", transposition_label="in F",
        is_grand_staff=False, midi_program=60,
        range_beginner=(48, 70), range_intermediate=(43, 74), range_advanced=(36, 77),
        m21_factory=m21_inst.Horn,
    ),
    "trumpet-bb": InstrumentSpec(
        id="trumpet-bb", name="B♭ Trumpet", abbreviation="Tpt. (B♭)", family="brass", score_order=21,
        clef="treble", concert_to_written="M2", transposition_label="in B♭",
        is_grand_staff=False, midi_program=56,
        range_beginner=(55, 76), range_intermediate=(53, 81), range_advanced=(52, 84),
        m21_factory=m21_inst.Trumpet,
    ),
    "trombone": InstrumentSpec(
        id="trombone", name="Trombone", abbreviation="Tbn.", family="brass", score_order=22,
        clef="bass", concert_to_written=None, transposition_label="in C (Concert)",
        is_grand_staff=False, midi_program=57,
        range_beginner=(43, 65), range_intermediate=(40, 70), range_advanced=(36, 74),
        m21_factory=m21_inst.Trombone,
    ),
    "euphonium": InstrumentSpec(
        id="euphonium", name="Euphonium", abbreviation="Euph.", family="brass", score_order=23,
        clef="bass", concert_to_written=None, transposition_label="in C (Concert)",
        is_grand_staff=False, midi_program=58,
        range_beginner=(41, 65), range_intermediate=(38, 70), range_advanced=(34, 74),
        m21_factory=m21_inst.Baritone,
    ),
    "tuba": InstrumentSpec(
        id="tuba", name="Tuba", abbreviation="Tba.", family="brass", score_order=24,
        clef="bass", concert_to_written=None, transposition_label="in C (Concert)",
        is_grand_staff=False, midi_program=58,
        range_beginner=(31, 53), range_intermediate=(28, 58), range_advanced=(26, 62),
        m21_factory=m21_inst.Tuba,
    ),
    # --- Percussion ---
    "timpani": InstrumentSpec(
        id="timpani", name="Timpani", abbreviation="Timp.", family="percussion", score_order=30,
        clef="bass", concert_to_written=None, transposition_label="in C (Concert)",
        is_grand_staff=False, midi_program=47,
        range_beginner=(41, 55), range_intermediate=(38, 57), range_advanced=(36, 60),
        m21_factory=m21_inst.Timpani,
    ),
    "glockenspiel": InstrumentSpec(
        id="glockenspiel", name="Glockenspiel", abbreviation="Glock.", family="percussion", score_order=31,
        clef="treble", concert_to_written="-P15", transposition_label="sounds 15ma",
        is_grand_staff=False, midi_program=9,
        range_beginner=(79, 103), range_intermediate=(79, 108), range_advanced=(77, 108),
        m21_factory=m21_inst.Glockenspiel,
    ),
    "marimba": InstrumentSpec(
        id="marimba", name="Marimba", abbreviation="Mar.", family="percussion", score_order=32,
        clef="grand", concert_to_written=None, transposition_label="in C (Concert)",
        is_grand_staff=True, midi_program=12,
        range_beginner=(48, 84), range_intermediate=(45, 91), range_advanced=(36, 96),
        m21_factory=m21_inst.Marimba,
    ),
    "vibraphone": InstrumentSpec(
        id="vibraphone", name="Vibraphone", abbreviation="Vib.", family="percussion", score_order=33,
        clef="treble", concert_to_written=None, transposition_label="in C (Concert)",
        is_grand_staff=False, midi_program=11,
        range_beginner=(55, 84), range_intermediate=(53, 89), range_advanced=(53, 89),
        m21_factory=m21_inst.Vibraphone,
    ),
    # --- Keyboards & Plucked ---
    "piano": InstrumentSpec(
        id="piano", name="Piano", abbreviation="Pno.", family="keyboards", score_order=40,
        clef="grand", concert_to_written=None, transposition_label="in C (Concert)",
        is_grand_staff=True, midi_program=0,
        range_beginner=(36, 84), range_intermediate=(28, 96), range_advanced=(21, 108),
        m21_factory=m21_inst.Piano,
    ),
    "organ": InstrumentSpec(
        id="organ", name="Organ", abbreviation="Org.", family="keyboards", score_order=41,
        clef="grand", concert_to_written=None, transposition_label="in C (Concert)",
        is_grand_staff=True, midi_program=19,
        range_beginner=(36, 84), range_intermediate=(36, 91), range_advanced=(36, 96),
        m21_factory=m21_inst.PipeOrgan,
    ),
    "harpsichord": InstrumentSpec(
        id="harpsichord", name="Harpsichord", abbreviation="Hpsd.", family="keyboards", score_order=42,
        clef="grand", concert_to_written=None, transposition_label="in C (Concert)",
        is_grand_staff=True, midi_program=6,
        range_beginner=(41, 84), range_intermediate=(36, 89), range_advanced=(33, 93),
        m21_factory=m21_inst.Harpsichord,
    ),
    "harp": InstrumentSpec(
        id="harp", name="Harp", abbreviation="Hp.", family="plucked", score_order=43,
        clef="grand", concert_to_written=None, transposition_label="in C (Concert)",
        is_grand_staff=True, midi_program=46,
        range_beginner=(40, 84), range_intermediate=(31, 96), range_advanced=(24, 103),
        m21_factory=m21_inst.Harp,
    ),
    "acoustic-guitar": InstrumentSpec(
        id="acoustic-guitar", name="Acoustic Guitar", abbreviation="Gtr.", family="plucked", score_order=44,
        clef="treble", concert_to_written="P8", transposition_label="sounds 8vb",
        is_grand_staff=False, midi_program=25,
        range_beginner=(40, 72), range_intermediate=(40, 79), range_advanced=(40, 84),
        m21_factory=m21_inst.AcousticGuitar,
    ),
    "classical-guitar": InstrumentSpec(
        id="classical-guitar", name="Classical Guitar", abbreviation="Cl. Gtr.", family="plucked", score_order=45,
        clef="treble", concert_to_written="P8", transposition_label="sounds 8vb",
        is_grand_staff=False, midi_program=24,
        range_beginner=(40, 72), range_intermediate=(40, 79), range_advanced=(40, 83),
        m21_factory=m21_inst.AcousticGuitar,
    ),
    "ukulele": InstrumentSpec(
        id="ukulele", name="Ukulele", abbreviation="Uke.", family="plucked", score_order=46,
        clef="treble", concert_to_written=None, transposition_label="in C (Concert)",
        is_grand_staff=False, midi_program=24,
        range_beginner=(60, 79), range_intermediate=(60, 84), range_advanced=(60, 88),
        m21_factory=m21_inst.Ukulele,
    ),
    "mandolin": InstrumentSpec(
        id="mandolin", name="Mandolin", abbreviation="Mand.", family="plucked", score_order=47,
        clef="treble", concert_to_written=None, transposition_label="in C (Concert)",
        is_grand_staff=False, midi_program=25,
        range_beginner=(55, 84), range_intermediate=(55, 91), range_advanced=(55, 96),
        m21_factory=m21_inst.Mandolin,
    ),
    "electric-bass": InstrumentSpec(
        id="electric-bass", name="Electric Bass", abbreviation="E. Bass", family="plucked", score_order=48,
        clef="bass", concert_to_written="P8", transposition_label="sounds 8vb",
        is_grand_staff=False, midi_program=33,
        range_beginner=(28, 52), range_intermediate=(28, 60), range_advanced=(28, 67),
        m21_factory=m21_inst.ElectricBass,
    ),
    # --- Voices ---
    "soprano": InstrumentSpec(
        id="soprano", name="Soprano", abbreviation="S.", family="voices", score_order=50,
        clef="treble", concert_to_written=None, transposition_label="in C (Concert)",
        is_grand_staff=False, midi_program=52,
        range_beginner=(60, 79), range_intermediate=(60, 81), range_advanced=(57, 84),
        m21_factory=m21_inst.Soprano,
    ),
    "alto": InstrumentSpec(
        id="alto", name="Alto", abbreviation="A.", family="voices", score_order=51,
        clef="treble", concert_to_written=None, transposition_label="in C (Concert)",
        is_grand_staff=False, midi_program=52,
        range_beginner=(55, 72), range_intermediate=(53, 74), range_advanced=(52, 77),
        m21_factory=m21_inst.Alto,
    ),
    "tenor": InstrumentSpec(
        id="tenor", name="Tenor", abbreviation="T.", family="voices", score_order=52,
        clef="treble", concert_to_written="P8", transposition_label="sounds 8vb",
        is_grand_staff=False, midi_program=52,
        range_beginner=(48, 67), range_intermediate=(48, 69), range_advanced=(45, 72),
        m21_factory=m21_inst.Tenor,
    ),
    "baritone": InstrumentSpec(
        id="baritone", name="Baritone", abbreviation="Bar.", family="voices", score_order=53,
        clef="bass", concert_to_written=None, transposition_label="in C (Concert)",
        is_grand_staff=False, midi_program=52,
        range_beginner=(45, 64), range_intermediate=(43, 65), range_advanced=(41, 69),
        m21_factory=m21_inst.Baritone,
    ),
    "bass-voice": InstrumentSpec(
        id="bass-voice", name="Bass Voice", abbreviation="B.", family="voices", score_order=54,
        clef="bass", concert_to_written=None, transposition_label="in C (Concert)",
        is_grand_staff=False, midi_program=52,
        range_beginner=(41, 60), range_intermediate=(40, 62), range_advanced=(36, 64),
        m21_factory=m21_inst.Bass,
    ),
    # --- Strings ---
    "violin": InstrumentSpec(
        id="violin", name="Violin", abbreviation="Vln.", family="strings", score_order=60,
        clef="treble", concert_to_written=None, transposition_label="in C (Concert)",
        is_grand_staff=False, midi_program=40,
        range_beginner=(55, 81), range_intermediate=(55, 88), range_advanced=(55, 96),
        m21_factory=m21_inst.Violin,
    ),
    "viola": InstrumentSpec(
        id="viola", name="Viola", abbreviation="Vla.", family="strings", score_order=61,
        clef="alto", concert_to_written=None, transposition_label="in C (Concert)",
        is_grand_staff=False, midi_program=41,
        range_beginner=(48, 72), range_intermediate=(48, 79), range_advanced=(48, 84),
        m21_factory=m21_inst.Viola,
    ),
    "cello": InstrumentSpec(
        id="cello", name="Cello", abbreviation="Vc.", family="strings", score_order=62,
        clef="bass", concert_to_written=None, transposition_label="in C (Concert)",
        is_grand_staff=False, midi_program=42,
        range_beginner=(36, 64), range_intermediate=(36, 72), range_advanced=(36, 79),
        m21_factory=m21_inst.Violoncello,
    ),
    "contrabass": InstrumentSpec(
        id="contrabass", name="Double Bass", abbreviation="Cb.", family="strings", score_order=63,
        clef="bass", concert_to_written="P8", transposition_label="sounds 8vb",
        is_grand_staff=False, midi_program=43,
        range_beginner=(28, 50), range_intermediate=(28, 55), range_advanced=(28, 60),
        m21_factory=m21_inst.Contrabass,
    ),
}


def get_instrument_spec(instrument_id: str) -> InstrumentSpec:
    normalized = instrument_id.strip().lower().replace("_", "-")
    if normalized in INSTRUMENT_SPECS:
        return INSTRUMENT_SPECS[normalized]
    # Soft aliases for common names
    aliases = {
        "clarinet": "clarinet-bb",
        "bb-clarinet": "clarinet-bb",
        "trumpet": "trumpet-bb",
        "bb-trumpet": "trumpet-bb",
        "horn": "french-horn",
        "horn-in-f": "french-horn",
        "f-horn": "french-horn",
        "violoncello": "cello",
        "double-bass": "contrabass",
        "upright-bass": "contrabass",
        "guitar": "acoustic-guitar",
        "bass": "bass-voice",
    }
    if normalized in aliases:
        return INSTRUMENT_SPECS[aliases[normalized]]
    return INSTRUMENT_SPECS["piano"]


def get_range_for_difficulty(spec: InstrumentSpec, difficulty: str) -> tuple[int, int]:
    if difficulty == "beginner":
        return spec.range_beginner
    if difficulty == "advanced":
        return spec.range_advanced
    return spec.range_intermediate
