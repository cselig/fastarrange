from __future__ import annotations

import base64
import io
import zipfile

from fastapi.testclient import TestClient
from music21 import converter, note

from main import app

client = TestClient(app)


def test_health_endpoint() -> None:
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert "music21Version" in body


def test_corpus_search_curated_and_music21() -> None:
    res = client.post("/corpus/search", json={"query": "Silent Night", "limit": 5})
    assert res.status_code == 200
    hits = res.json()["hits"]
    assert len(hits) >= 1
    assert hits[0]["id"] == "curated:silent-night"

    res_bach = client.post("/corpus/search", json={"query": "bach", "limit": 5})
    assert res_bach.status_code == 200
    assert len(res_bach.json()["hits"]) >= 1


def test_analyze_curated_silent_night() -> None:
    res = client.post("/analyze", json={"corpusId": "curated:silent-night", "maxMeasures": 16})
    assert res.status_code == 200
    bp = res.json()
    assert bp["title"].startswith("Silent Night")
    assert bp["timeSignature"] == "6/8"
    assert bp["analyzedMeasures"] >= 8
    assert len(bp["measures"][0]["melody"]) >= 2


def test_compile_transposing_ensemble_and_grand_staff() -> None:
    payload = {
        "score": {
            "title": "Test Carol Arrangement",
            "composer": "Traditional",
            "arranger": "FastArrange Test",
            "keySignature": "C major",
            "timeSignature": "4/4",
            "tempoBpm": 100,
            "difficulty": "intermediate",
            "parts": [
                {
                    "id": "clarinet-1",
                    "instrumentId": "clarinet-bb",
                    "name": "Bb Clarinet",
                    "role": "melody",
                    "measures": [
                        {
                            "number": 1,
                            "rehearsalMark": "A",
                            "chordSymbols": ["C"],
                            "events": [
                                {"pitches": ["C4"], "duration": "quarter", "dynamic": "mf"},
                                {"pitches": ["E4"], "duration": "quarter"},
                                {"pitches": ["G4"], "duration": "half"},
                            ],
                        },
                        {
                            "number": 2,
                            "chordSymbols": ["G7", "C"],
                            "events": [
                                {"pitches": ["B4"], "duration": "half"},
                                {"pitches": ["C5"], "duration": "half"},
                            ],
                        },
                    ],
                },
                {
                    "id": "horn-1",
                    "instrumentId": "french-horn",
                    "name": "French Horn in F",
                    "role": "harmony",
                    "measures": [
                        {
                            "number": 1,
                            "events": [
                                {"pitches": ["C4"], "duration": "whole"},
                            ],
                        },
                        {
                            "number": 2,
                            "events": [
                                {"pitches": ["G3"], "duration": "half"},
                                {"pitches": ["C4"], "duration": "half"},
                            ],
                        },
                    ],
                },
                {
                    "id": "piano-1",
                    "instrumentId": "piano",
                    "name": "Piano",
                    "role": "accompaniment",
                    "measures": [
                        {
                            "number": 1,
                            "events": [
                                {"pitches": ["E4", "G4"], "duration": "half"},
                                {"pitches": ["E4", "G4"], "duration": "half"},
                            ],
                            "bassEvents": [
                                {"pitches": ["C3"], "duration": "whole"},
                            ],
                        },
                        {
                            "number": 2,
                            "events": [
                                {"pitches": ["D4", "F4"], "duration": "half"},
                                {"pitches": ["E4", "G4"], "duration": "half"},
                            ],
                            "bassEvents": [
                                {"pitches": ["G2"], "duration": "half"},
                                {"pitches": ["C3"], "duration": "half"},
                            ],
                        },
                    ],
                },
            ],
        },
        "autoFixRanges": True,
        "autoFixRhythm": True,
    }

    res = client.post("/compile", json=payload)
    assert res.status_code == 200
    body = res.json()
    assert body["valid"] is True
    assert "<score-partwise" in body["fullScoreTransposedXml"]
    assert "<score-partwise" in body["fullScoreConcertXml"]
    assert len(body["parts"]) == 3
    assert len(body["playbackEvents"]) > 0
    assert body["totalDurationSec"] > 0

    # Verify MXL is a valid MusicXML zip container
    mxl_bytes = base64.b64decode(body["fullScoreTransposedMxlBase64"])
    with zipfile.ZipFile(io.BytesIO(mxl_bytes), "r") as zf:
        names = zf.namelist()
        assert "META-INF/container.xml" in names
        assert "score.musicxml" in names

    # Verify exact written transposition math:
    # Bb Clarinet concert C4 -> written D4 (+M2)
    cl_part = next(p for p in body["parts"] if p["partId"] == "clarinet-1")
    cl_score = converter.parseData(cl_part["musicXml"], format="musicxml")
    cl_first_note = list(cl_score.flatten().getElementsByClass(note.Note))[0]
    assert cl_first_note.pitch.nameWithOctave == "D4"

    # French Horn in F concert C4 -> written G4 (+P5)
    hn_part = next(p for p in body["parts"] if p["partId"] == "horn-1")
    hn_score = converter.parseData(hn_part["musicXml"], format="musicxml")
    hn_first_note = list(hn_score.flatten().getElementsByClass(note.Note))[0]
    assert hn_first_note.pitch.nameWithOctave == "G4"


def test_validator_catches_rhythm_and_range_errors_when_autofix_off() -> None:
    payload = {
        "score": {
            "title": "Malformed Test",
            "keySignature": "C major",
            "timeSignature": "4/4",
            "tempoBpm": 100,
            "difficulty": "beginner",
            "parts": [
                {
                    "id": "vln-1",
                    "instrumentId": "violin",
                    "name": "Violin",
                    "role": "melody",
                    "measures": [
                        {
                            "number": 1,
                            "events": [
                                # Way below violin G3 + only 2 beats in 4/4
                                {"pitches": ["C2"], "duration": "half"},
                            ],
                        }
                    ],
                }
            ],
        },
        "autoFixRanges": False,
        "autoFixRhythm": False,
    }
    res = client.post("/compile", json=payload)
    assert res.status_code == 200
    body = res.json()
    assert body["valid"] is False
    codes = {issue["code"] for issue in body["issues"]}
    assert "OUT_OF_RANGE" in codes
    assert "MEASURE_DURATION_MISMATCH" in codes
