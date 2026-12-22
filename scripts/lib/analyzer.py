from __future__ import annotations

import base64
import tempfile
from pathlib import Path
from urllib.parse import urlparse

import httpx
from music21 import chord, converter, harmony, meter, note, stream, tempo

from .corpus import load_corpus_score
from .models import (
    AnalyzeRequest,
    BlueprintMeasure,
    DurationName,
    MusicalBlueprint,
    NoteEventIR,
    PartSummary,
)

# Allowlist of open public-domain symbolic score hosts for safe remote fetches
ALLOWED_SCORE_HOSTS = {
    "www.cpdl.org",
    "cpdl.org",
    "raw.githubusercontent.com",
    "github.com",
    "thesession.org",
    "www.mutopiaproject.org",
    "mutopiaproject.org",
    "kern.humdrum.org",
}

DURATION_MAP: list[tuple[float, DurationName]] = [
    (6.0, "dotted-whole"),
    (4.0, "whole"),
    (3.0, "dotted-half"),
    (2.0, "half"),
    (1.5, "dotted-quarter"),
    (1.0, "quarter"),
    (0.75, "dotted-eighth"),
    (2.0 / 3.0, "triplet-quarter"),
    (0.5, "eighth"),
    (1.0 / 3.0, "triplet-eighth"),
    (0.25, "sixteenth"),
]


def quarter_length_to_duration(ql: float) -> DurationName:
    best_name: DurationName = "quarter"
    best_diff = 999.0
    for target_ql, name in DURATION_MAP:
        diff = abs(ql - target_ql)
        if diff < best_diff:
            best_diff = diff
            best_name = name
    return best_name


def _extract_measure_events(m: stream.Measure) -> list[NoteEventIR]:
    events: list[NoteEventIR] = []
    # Prefer the top voice if a measure has multiple voices
    source = m.voices[0] if len(m.voices) > 0 else m
    for el in source.notesAndRests:
        ql = float(el.duration.quarterLength)
        if ql <= 0.01:
            continue
        dur = quarter_length_to_duration(ql)
        tie_val = el.tie.type if getattr(el, "tie", None) else None
        if tie_val not in ("start", "continue", "stop"):
            tie_val = None
        if isinstance(el, note.Rest):
            events.append(NoteEventIR(pitches=[], duration=dur))
        elif isinstance(el, note.Note):
            events.append(
                NoteEventIR(
                    pitches=[el.pitch.nameWithOctave.replace("-", "b")],
                    duration=dur,
                    tie=tie_val,
                )
            )
        elif isinstance(el, chord.Chord):
            # Take top pitch for melodic clarity when extracting single line, or up to 3 notes
            pitches = [p.nameWithOctave.replace("-", "b") for p in sorted(el.pitches, key=lambda p: p.midi)]
            events.append(NoteEventIR(pitches=pitches[-3:], duration=dur, tie=tie_val))
    return events


def _extract_measure_chords(m: stream.Measure) -> list[str]:
    # First check explicit ChordSymbol markings (e.g. from ABC or lead sheets)
    explicit = [cs.figure for cs in m.recurse().getElementsByClass(harmony.ChordSymbol) if cs.figure]
    if explicit:
        return explicit[:4]
    return []


def _parse_input_score(req: AnalyzeRequest) -> tuple[stream.Score, str, str, str]:
    if req.corpusId:
        score, title, composer = load_corpus_score(req.corpusId)
        return score, req.corpusId, title, composer

    if req.abcText:
        parsed = converter.parseData(req.abcText, format="abc")
        score = parsed if isinstance(parsed, stream.Score) else stream.Score([parsed])
        title = (score.metadata.title if score.metadata and score.metadata.title else "Uploaded ABC Tune")
        composer = (score.metadata.composer if score.metadata and score.metadata.composer else "Traditional")
        return score, "abc-inline", str(title), str(composer)

    if req.fileBase64:
        raw = base64.b64decode(req.fileBase64)
        ext = Path(req.filename or "upload.musicxml").suffix.lower() or ".musicxml"
        with tempfile.NamedTemporaryFile(dir="/tmp", suffix=ext, delete=True) as tmp:
            tmp.write(raw)
            tmp.flush()
            parsed = converter.parse(tmp.name)
        score = parsed if isinstance(parsed, stream.Score) else stream.Score([parsed])
        title = (
            score.metadata.title
            if score.metadata and score.metadata.title
            else Path(req.filename or "Uploaded Score").stem
        )
        composer = (
            score.metadata.composer
            if score.metadata and score.metadata.composer
            else "Unknown"
        )
        return score, f"upload:{req.filename or 'file'}", str(title), str(composer)

    if req.remoteUrl:
        parsed_url = urlparse(req.remoteUrl)
        if parsed_url.scheme not in ("http", "https") or parsed_url.hostname not in ALLOWED_SCORE_HOSTS:
            raise ValueError(f"Remote score host not in allowlist: {parsed_url.hostname}")
        with httpx.Client(timeout=15.0, follow_redirects=True) as client:
            resp = client.get(req.remoteUrl, headers={"User-Agent": "FastArrange/0.1 (public-domain music arranger)"})
            resp.raise_for_status()
            content = resp.content
        ext = Path(parsed_url.path).suffix.lower() or ".musicxml"
        with tempfile.NamedTemporaryFile(dir="/tmp", suffix=ext, delete=True) as tmp:
            tmp.write(content)
            tmp.flush()
            parsed = converter.parse(tmp.name)
        score = parsed if isinstance(parsed, stream.Score) else stream.Score([parsed])
        title = (
            score.metadata.title
            if score.metadata and score.metadata.title
            else Path(parsed_url.path).stem
        )
        composer = (
            score.metadata.composer
            if score.metadata and score.metadata.composer
            else "Unknown"
        )
        return score, req.remoteUrl, str(title), str(composer)

    raise ValueError("Provide one of corpusId, abcText, fileBase64, or remoteUrl")


def analyze_score(req: AnalyzeRequest) -> MusicalBlueprint:
    score, source_id, title, composer = _parse_input_score(req)

    # Ensure measures exist (MIDI files sometimes lack explicit Measure containers)
    if not list(score.recurse().getElementsByClass(stream.Measure)):
        score = score.makeMeasures(inPlace=False)

    # Key analysis
    try:
        analyzed_key = score.analyze("key")
        key_str = f"{analyzed_key.tonic.name.replace('-', 'b')} {analyzed_key.mode}"
        mode = analyzed_key.mode
    except Exception:
        key_str = "C major"
        mode = "major"

    # Time signature
    ts_list = list(score.recurse().getElementsByClass(meter.TimeSignature))
    time_sig = ts_list[0].ratioString if ts_list else "4/4"

    # Tempo
    mm_list = list(score.recurse().getElementsByClass(tempo.MetronomeMark))
    tempo_bpm = 100
    for mm in mm_list:
        if mm.number and 30 <= mm.number <= 240:
            tempo_bpm = int(round(mm.number))
            break

    parts = list(score.parts) if len(score.parts) > 0 else [score]
    part_summaries: list[PartSummary] = []
    part_avg_midi: list[tuple[float, stream.Stream]] = []

    for idx, p in enumerate(parts):
        p_notes = list(p.flatten().notes)
        pitches = []
        for n in p_notes:
            if isinstance(n, note.Note):
                pitches.append(n.pitch)
            elif isinstance(n, chord.Chord):
                pitches.extend(n.pitches)
        low_p = min(pitches, key=lambda x: x.midi) if pitches else None
        high_p = max(pitches, key=lambda x: x.midi) if pitches else None
        avg_midi = sum(x.midi for x in pitches) / len(pitches) if pitches else 60.0
        inst = p.getInstrument(returnDefault=False)
        inst_name = inst.instrumentName if inst and inst.instrumentName else f"Part {idx + 1}"
        part_summaries.append(
            PartSummary(
                name=p.partName or inst_name,
                instrument=inst_name,
                lowestPitch=low_p.nameWithOctave.replace("-", "b") if low_p else None,
                highestPitch=high_p.nameWithOctave.replace("-", "b") if high_p else None,
                noteCount=len(p_notes),
            )
        )
        part_avg_midi.append((avg_midi, p))

    # Pick highest average pitch part as primary melody, lowest as bass (if >1 part)
    part_avg_midi.sort(key=lambda pair: pair[0], reverse=True)
    melody_part = part_avg_midi[0][1]
    bass_part = part_avg_midi[-1][1] if len(part_avg_midi) > 1 else None

    melody_measures = list(melody_part.getElementsByClass(stream.Measure))
    bass_measures = list(bass_part.getElementsByClass(stream.Measure)) if bass_part is not None else []
    total_measures = len(melody_measures)

    # Chordify for harmonic fallback if no explicit chord symbols exist
    try:
        chordified = score.chordify()
        chordified_measures = list(chordified.getElementsByClass(stream.Measure))
    except Exception:
        chordified_measures = []

    blueprint_measures: list[BlueprintMeasure] = []
    chord_summary: list[str] = []
    limit = min(total_measures, req.maxMeasures)

    for i in range(limit):
        m = melody_measures[i]
        m_num = m.number if isinstance(m.number, int) and m.number > 0 else i + 1
        chords_in_m = _extract_measure_chords(m)
        if not chords_in_m and i < len(chordified_measures):
            cm = chordified_measures[i]
            detected: list[str] = []
            for c in cm.recurse().getElementsByClass(chord.Chord):
                try:
                    fig = harmony.chordSymbolFigureFromChord(c)
                    if fig and fig != "Chord Symbol Cannot Be Identified" and (not detected or detected[-1] != fig):
                        detected.append(fig)
                except Exception:
                    continue
            chords_in_m = detected[:2]

        mel_events = _extract_measure_events(m)
        bass_events = _extract_measure_events(bass_measures[i]) if i < len(bass_measures) else []

        if chords_in_m:
            chord_summary.append(f"m.{m_num}: {' / '.join(chords_in_m)}")

        blueprint_measures.append(
            BlueprintMeasure(
                number=m_num,
                chords=chords_in_m,
                melody=mel_events,
                bass=bass_events,
            )
        )

    return MusicalBlueprint(
        sourceId=source_id,
        title=title,
        composer=composer,
        keySignature=key_str,
        mode=mode,
        timeSignature=time_sig,
        tempoBpm=tempo_bpm,
        totalMeasures=total_measures,
        analyzedMeasures=len(blueprint_measures),
        parts=part_summaries,
        chordProgression=chord_summary[:32],
        measures=blueprint_measures,
        notes=f"Analyzed {len(blueprint_measures)} of {total_measures} measures across {len(parts)} part(s).",
    )
