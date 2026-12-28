from __future__ import annotations

import xml.etree.ElementTree as ET
from pathlib import Path
import sys

SCRIPTS_DIR = Path(__file__).resolve().parent.parent / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from lib.compiler import compile_score
from lib.models import CompileRequest, MeasureIR, NoteEventIR, PartIR, ScoreIR


def test_ukulele_renders_as_tab_only_with_standard_chords() -> None:
    score = ScoreIR(
        title="Uke Tab Test",
        keySignature="G major",
        timeSignature="6/8",
        tempoBpm=60,
        parts=[
            PartIR(
                id="uke-1",
                instrumentId="ukulele",
                name="Ukulele",
                role="chords",
                measures=[
                    MeasureIR(
                        number=1,
                        chordSymbols=["G", "D7"],
                        events=[
                            NoteEventIR(pitches=["D4", "G4", "B4"], duration="dotted-quarter"),
                            NoteEventIR(pitches=["D4", "F#4", "A4", "C5"], duration="dotted-quarter"),
                        ],
                    ),
                    MeasureIR(
                        number=2,
                        chordSymbols=["C"],
                        events=[
                            NoteEventIR(pitches=["C4", "E4", "G4", "C5"], duration="dotted-half"),
                        ],
                    ),
                ],
            )
        ],
    )
    res = compile_score(CompileRequest(score=score))
    assert res.valid
    root = ET.fromstring(res.parts[0].musicXml)
    part = root.find("part")
    assert part is not None
    m1 = part.find("measure")
    assert m1 is not None
    assert m1.find("attributes/clef/sign").text == "TAB"
    assert m1.find("attributes/staff-details/staff-lines").text == "4"
    assert m1.find("attributes/key") is None

    # First chord (G major): should fill all 4 strings as 0-2-3-2 (string 4..1 -> frets 0, 2, 3, 2)
    notes_m1 = m1.findall("note")
    g_frets = {
        int(n.find("notations/technical/string").text): int(n.find("notations/technical/fret").text)
        for n in notes_m1[:4]
    }
    assert g_frets == {4: 0, 3: 2, 2: 3, 1: 2}


def test_guitar_renders_as_6_line_tab_only() -> None:
    score = ScoreIR(
        title="Guitar Tab Test",
        keySignature="G major",
        timeSignature="4/4",
        tempoBpm=80,
        parts=[
            PartIR(
                id="gtr-1",
                instrumentId="acoustic-guitar",
                name="Acoustic Guitar",
                role="chords",
                measures=[
                    MeasureIR(
                        number=1,
                        chordSymbols=["G"],
                        events=[
                            NoteEventIR(pitches=["G2", "B2", "D3", "G3", "B3", "G4"], duration="whole"),
                        ],
                    )
                ],
            )
        ],
    )
    res = compile_score(CompileRequest(score=score))
    assert res.valid
    root = ET.fromstring(res.parts[0].musicXml)
    part = root.find("part")
    assert part is not None
    m1 = part.find("measure")
    assert m1 is not None
    assert m1.find("attributes/clef/sign").text == "TAB"
    assert m1.find("attributes/staff-details/staff-lines").text == "6"

    g_frets = {
        int(n.find("notations/technical/string").text): int(n.find("notations/technical/fret").text)
        for n in m1.findall("note")
    }
    assert g_frets == {6: 3, 5: 2, 4: 0, 3: 0, 2: 0, 1: 3}
