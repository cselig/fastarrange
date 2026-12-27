from __future__ import annotations

import json
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

from music21 import converter, note

ROOT = Path(__file__).resolve().parent.parent
PYTHON = sys.executable


def test_research_search_and_analyze() -> None:
    proc = subprocess.run(
        [PYTHON, str(ROOT / "scripts/research.py"), "search", "Silent Night", "--offline"],
        capture_output=True,
        text=True,
        check=True,
    )
    data = json.loads(proc.stdout)
    assert data["corpusHits"][0]["id"] == "curated:silent-night"

    proc2 = subprocess.run(
        [PYTHON, str(ROOT / "scripts/research.py"), "analyze", "--corpus", "curated:silent-night"],
        capture_output=True,
        text=True,
        check=True,
    )
    bp = json.loads(proc2.stdout)
    assert bp["timeSignature"] == "6/8"
    assert bp["analyzedMeasures"] >= 8


def test_compile_and_engrave_pdf_end_to_end() -> None:
    example = ROOT / "examples/silent-night-trio.score.json"
    with tempfile.TemporaryDirectory() as tmpdir:
        out_dir = Path(tmpdir)
        comp = subprocess.run(
            [PYTHON, str(ROOT / "scripts/compile.py"), str(example), "--out", str(out_dir), "--strict"],
            capture_output=True,
            text=True,
            check=True,
        )
        summary = json.loads(comp.stdout)
        assert summary["valid"] is True
        files = summary["files"]

        full_xml = Path(files["fullScoreMusicXml"])
        full_mxl = Path(files["fullScoreMxl"])
        midi_file = Path(files["midi"])
        assert full_xml.exists()
        assert full_mxl.exists()
        assert midi_file.exists()
        assert len(files["parts"]) == 3

        # Verify MXL is a valid compressed MusicXML container
        with zipfile.ZipFile(full_mxl, "r") as zf:
            assert "META-INF/container.xml" in zf.namelist()
            assert "score.musicxml" in zf.namelist()

        # Verify Bb Clarinet concert D4 transposed to written E4 (+M2)
        cl_part = next(p for p in files["parts"] if p["partId"] == "clarinet-1")
        cl_score = converter.parse(cl_part["musicXml"])
        first_note = list(cl_score.flatten().getElementsByClass(note.Note))[0]
        assert first_note.pitch.nameWithOctave == "E4"

        # Engrave full score + all 3 parts to vector PDF via Verovio WASM
        eng = subprocess.run(
            ["node", str(ROOT / "scripts/engrave.mjs"), "--dir", str(out_dir)],
            capture_output=True,
            text=True,
            check=True,
        )
        eng_summary = json.loads(eng.stdout)
        assert len(eng_summary["outputs"]) == 4  # 1 full score + 3 individual parts
        for item in eng_summary["outputs"]:
            pdf_path = Path(item["pdfPath"])
            assert pdf_path.exists()
            assert pdf_path.read_bytes()[:5] == b"%PDF-"
            assert item["bytes"] > 2000


def test_readability_normalization_patterns() -> None:
    sys.path.insert(0, str(ROOT / "scripts"))
    from lib.compiler import compile_score
    from lib.models import CompileRequest, MeasureIR, NoteEventIR, PartIR, ScoreIR

    score = ScoreIR(
        title="Readability Test",
        keySignature="D major",
        timeSignature="3/4",
        tempoBpm=100,
        difficulty="advanced",
        parts=[
            PartIR(
                id="cello-1",
                instrumentId="cello",
                name="Cello I",
                role="melody",
                measures=[
                    # m.1: Pattern B — alternating 16th + 16th rest -> plain 8th notes (no invented staccato)
                    MeasureIR(
                        number=1,
                        events=[
                            NoteEventIR(pitches=["D3"], duration="sixteenth"),
                            NoteEventIR(pitches=[], duration="sixteenth"),
                            NoteEventIR(pitches=["E3"], duration="sixteenth"),
                            NoteEventIR(pitches=[], duration="sixteenth"),
                            NoteEventIR(pitches=["F#3"], duration="sixteenth"),
                            NoteEventIR(pitches=[], duration="sixteenth"),
                            NoteEventIR(pitches=["G3"], duration="sixteenth"),
                            NoteEventIR(pitches=[], duration="sixteenth"),
                            NoteEventIR(pitches=["A3"], duration="sixteenth"),
                            NoteEventIR(pitches=[], duration="sixteenth"),
                            NoteEventIR(pitches=["B3"], duration="sixteenth"),
                            NoteEventIR(pitches=[], duration="sixteenth"),
                        ],
                    ),
                    # m.2: Pattern B + beat-aligned rests — 16th + half rest + dotted-eighth rest -> 8th + 8th rest + half rest
                    MeasureIR(
                        number=2,
                        events=[
                            NoteEventIR(pitches=["A2"], duration="sixteenth"),
                            NoteEventIR(pitches=[], duration="half"),
                            NoteEventIR(pitches=[], duration="dotted-eighth"),
                        ],
                    ),
                    # m.3: Pattern A + Pattern C — (16th + 8th rest + 16th) + (dotted-8th + quarter rest + 16th rest)
                    # -> (dotted-8th + 16th) + (quarter + quarter rest)
                    MeasureIR(
                        number=3,
                        events=[
                            NoteEventIR(pitches=["A3"], duration="sixteenth"),
                            NoteEventIR(pitches=[], duration="eighth"),
                            NoteEventIR(pitches=["F#4"], duration="sixteenth"),
                            NoteEventIR(pitches=["D4"], duration="dotted-eighth"),
                            NoteEventIR(pitches=[], duration="quarter"),
                            NoteEventIR(pitches=[], duration="sixteenth"),
                        ],
                    ),
                    # m.4: Genuine 16th-note run + genuine dotted-8th + 16th must be untouched
                    MeasureIR(
                        number=4,
                        events=[
                            NoteEventIR(pitches=["D3"], duration="sixteenth"),
                            NoteEventIR(pitches=["E3"], duration="sixteenth"),
                            NoteEventIR(pitches=["F#3"], duration="sixteenth"),
                            NoteEventIR(pitches=["G3"], duration="sixteenth"),
                            NoteEventIR(pitches=["A3"], duration="dotted-eighth"),
                            NoteEventIR(pitches=["B3"], duration="sixteenth"),
                            NoteEventIR(pitches=["A3"], duration="quarter"),
                        ],
                    ),
                ],
            )
        ],
    )

    res = compile_score(CompileRequest(score=score, autoFixRanges=True, autoFixRhythm=True))
    assert res.valid is True
    parsed = converter.parse(res.fullScoreConcertXml)
    measures = list(parsed.parts[0].getElementsByClass("Measure"))

    # m.1: 6 plain 8th notes, zero rests, zero invented staccatos
    m1_els = list(measures[0].notesAndRests)
    assert [(isinstance(el, note.Note), el.quarterLength) for el in m1_els] == [(True, 0.5)] * 6
    assert all(len(el.articulations) == 0 for el in m1_els)

    # m.2: 8th note + 8th rest + half rest
    m2_els = list(measures[1].notesAndRests)
    assert [(isinstance(el, note.Note), el.quarterLength) for el in m2_els] == [
        (True, 0.5),
        (False, 0.5),
        (False, 2.0),
    ]

    # m.3: dotted-8th + 16th + quarter + quarter rest
    m3_els = list(measures[2].notesAndRests)
    assert [(isinstance(el, note.Note), el.quarterLength) for el in m3_els] == [
        (True, 0.75),
        (True, 0.25),
        (True, 1.0),
        (False, 1.0),
    ]

    # m.4: untouched genuine 16ths + dotted-8th + 16th + quarter
    m4_els = list(measures[3].notesAndRests)
    assert [(isinstance(el, note.Note), el.quarterLength) for el in m4_els] == [
        (True, 0.25),
        (True, 0.25),
        (True, 0.25),
        (True, 0.25),
        (True, 0.75),
        (True, 0.25),
        (True, 1.0),
    ]


def test_cross_barline_slurs() -> None:
    sys.path.insert(0, str(ROOT / "scripts"))
    from music21 import spanner
    from lib.compiler import compile_score
    from lib.models import CompileRequest, MeasureIR, NoteEventIR, PartIR, ScoreIR

    score = ScoreIR(
        title="Cross-Barline Slur Test",
        keySignature="D major",
        timeSignature="3/4",
        tempoBpm=100,
        difficulty="advanced",
        parts=[
            PartIR(
                id="cello-1",
                instrumentId="cello",
                name="Cello I",
                role="melody",
                measures=[
                    MeasureIR(
                        number=1,
                        events=[
                            NoteEventIR(pitches=["C#4"], duration="half", slur="start"),
                            NoteEventIR(pitches=["A3"], duration="eighth"),
                            NoteEventIR(pitches=["B3"], duration="eighth"),
                        ],
                    ),
                    MeasureIR(
                        number=2,
                        events=[
                            NoteEventIR(pitches=["C#4"], duration="half"),
                            NoteEventIR(pitches=["A3"], duration="eighth"),
                            NoteEventIR(pitches=["C#4"], duration="eighth", slur="stop"),
                        ],
                    ),
                ],
            )
        ],
    )

    res = compile_score(CompileRequest(score=score, autoFixRanges=True, autoFixRhythm=True))
    assert res.valid is True
    assert '<slur' in res.fullScoreConcertXml
    assert 'type="start"' in res.fullScoreConcertXml
    assert 'type="stop"' in res.fullScoreConcertXml
    parsed = converter.parse(res.fullScoreConcertXml)
    slurs = list(parsed.recurse().getElementsByClass(spanner.Slur))
    assert len(slurs) == 1
    assert slurs[0].getFirst().pitch.nameWithOctave == "C#4"
    assert slurs[0].getLast().pitch.nameWithOctave == "C#4"


def test_measure_level_clef_changes() -> None:
    sys.path.insert(0, str(ROOT / "scripts"))
    from music21 import clef
    from lib.compiler import compile_score
    from lib.models import CompileRequest, MeasureIR, NoteEventIR, PartIR, ScoreIR

    score = ScoreIR(
        title="Clef Change Test",
        keySignature="G major",
        timeSignature="6/8",
        tempoBpm=72,
        difficulty="intermediate",
        parts=[
            PartIR(
                id="cello-1",
                instrumentId="cello",
                name="Cello I",
                role="melody",
                measures=[
                    MeasureIR(
                        number=1,
                        events=[NoteEventIR(pitches=["G2"], duration="dotted-half")],
                    ),
                    MeasureIR(
                        number=2,
                        clef="tenor",
                        events=[NoteEventIR(pitches=["A4"], duration="dotted-half")],
                    ),
                    MeasureIR(
                        number=3,
                        clef="bass",
                        events=[NoteEventIR(pitches=["G2"], duration="dotted-half")],
                    ),
                ],
            )
        ],
    )

    res = compile_score(CompileRequest(score=score, autoFixRanges=False, autoFixRhythm=False))
    assert res.valid is True
    parsed = converter.parse(res.fullScoreConcertXml)
    measures = list(parsed.parts[0].getElementsByClass("Measure"))
    assert isinstance(measures[0].getElementsByClass(clef.Clef)[0], clef.BassClef)
    assert isinstance(measures[1].getElementsByClass(clef.Clef)[0], clef.TenorClef)
    assert isinstance(measures[2].getElementsByClass(clef.Clef)[0], clef.BassClef)

