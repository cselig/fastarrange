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
