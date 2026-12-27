#!/usr/bin/env python3
"""FastArrange compiler CLI: ScoreIR JSON -> validated, transposed MusicXML (.musicxml/.mxl), MIDI, parts & optional .mscz."""
from __future__ import annotations

import argparse
import base64
import json
import re
import sys
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from lib.compiler import compile_score  # noqa: E402
from lib.models import CompileRequest, ScoreIR  # noqa: E402
from lib.musescore_cli import convert_musicxml_to_mscz  # noqa: E402


def slugify(text: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return s[:60] or "arrangement"


def main() -> None:
    parser = argparse.ArgumentParser(description="Compile ScoreIR JSON into MusicXML, MXL, MIDI, and individual parts")
    parser.add_argument("score_json", help="Path to ScoreIR JSON file")
    parser.add_argument("--out", required=True, help="Output directory for generated sheet music files")
    parser.add_argument("--strict", action="store_true", help="Disable autofix to report raw beat/range validation errors")
    parser.add_argument("--mscz", action="store_true", help="Also convert to native .mscz if MuseScore CLI is installed")
    args = parser.parse_args()

    score_path = Path(args.score_json)
    if not score_path.exists():
        print(json.dumps({"error": f"ScoreIR file not found: {score_path}"}), file=sys.stderr)
        sys.exit(1)

    raw_data = json.loads(score_path.read_text(encoding="utf-8"))
    score_ir = ScoreIR.model_validate(raw_data)

    res = compile_score(
        CompileRequest(
            score=score_ir,
            autoFixRanges=not args.strict,
            autoFixRhythm=not args.strict,
        )
    )

    out_dir = Path(args.out).resolve()
    parts_dir = out_dir / "parts"
    parts_dir.mkdir(parents=True, exist_ok=True)
    stem = slugify(score_ir.title)

    full_xml_path = out_dir / f"{stem}-full-score.musicxml"
    concert_xml_path = out_dir / f"{stem}-concert-score.musicxml"
    full_mxl_path = out_dir / f"{stem}-full-score.mxl"
    midi_path = out_dir / f"{stem}.mid"

    full_xml_path.write_text(res.fullScoreTransposedXml, encoding="utf-8")
    concert_xml_path.write_text(res.fullScoreConcertXml, encoding="utf-8")
    full_mxl_path.write_bytes(base64.b64decode(res.fullScoreTransposedMxlBase64))
    midi_path.write_bytes(base64.b64decode(res.midiBase64))

    part_files: list[dict] = []
    for part in res.parts:
        p_slug = slugify(part.name)
        p_xml = parts_dir / f"{stem}-{p_slug}.musicxml"
        p_mxl = parts_dir / f"{stem}-{p_slug}.mxl"
        p_xml.write_text(part.musicXml, encoding="utf-8")
        p_mxl.write_bytes(base64.b64decode(part.mxlBase64))
        part_files.append(
            {
                "partId": part.partId,
                "name": part.name,
                "transposition": part.transpositionLabel,
                "musicXml": str(p_xml),
                "mxl": str(p_mxl),
            }
        )

    mscz_path: str | None = None
    mscz_note: str | None = None
    if args.mscz:
        conv = convert_musicxml_to_mscz(res.fullScoreTransposedXml, stem)
        mscz_note = conv.message
        if conv.available and conv.msczBase64:
            target_mscz = out_dir / f"{stem}-full-score.mscz"
            target_mscz.write_bytes(base64.b64decode(conv.msczBase64))
            mscz_path = str(target_mscz)

    summary = {
        "valid": res.valid,
        "title": score_ir.title,
        "totalDurationSec": res.totalDurationSec,
        "issues": [i.model_dump() for i in res.issues],
        "files": {
            "fullScoreMusicXml": str(full_xml_path),
            "concertScoreMusicXml": str(concert_xml_path),
            "fullScoreMxl": str(full_mxl_path),
            "midi": str(midi_path),
            "mscz": mscz_path,
            "msczNote": mscz_note,
            "parts": part_files,
        },
    }
    (out_dir / "compile-meta.json").write_text(
        json.dumps(summary, indent=2), encoding="utf-8"
    )
    print(json.dumps(summary, indent=2))
    if args.strict and not res.valid:
        sys.exit(2)


if __name__ == "__main__":
    main()
