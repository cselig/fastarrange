from __future__ import annotations

import base64
import copy
import tempfile
import zipfile
from fractions import Fraction
from pathlib import Path

from music21 import (
    articulations,
    chord,
    clef,
    dynamics,
    expressions,
    harmony,
    interval,
    key,
    layout,
    metadata,
    meter,
    note,
    pitch,
    spanner,
    stream,
    tempo,
    tie,
)

from .instruments import InstrumentSpec, get_instrument_spec, get_range_for_difficulty
from .models import (
    CompiledPartOutput,
    CompileRequest,
    CompileResponse,
    DurationName,
    MeasureIR,
    NoteEventIR,
    PartIR,
    PlaybackNote,
    ScoreIR,
    ValidationIssue,
)

DURATION_TO_QL: dict[DurationName, Fraction] = {
    "dotted-whole": Fraction(6, 1),
    "whole": Fraction(4, 1),
    "dotted-half": Fraction(3, 1),
    "half": Fraction(2, 1),
    "dotted-quarter": Fraction(3, 2),
    "quarter": Fraction(1, 1),
    "dotted-eighth": Fraction(3, 4),
    "eighth": Fraction(1, 2),
    "sixteenth": Fraction(1, 4),
    "triplet-quarter": Fraction(2, 3),
    "triplet-eighth": Fraction(1, 3),
}

DYNAMIC_VELOCITY: dict[str, float] = {
    "ppp": 0.25,
    "pp": 0.35,
    "p": 0.48,
    "mp": 0.60,
    "mf": 0.72,
    "f": 0.85,
    "ff": 0.94,
    "fff": 1.0,
    "sfz": 0.95,
}


def parse_key_signature(key_str: str) -> key.Key:
    raw = key_str.strip()
    parts = raw.split()
    tonic = parts[0].replace("b", "-").replace("♭", "-").replace("♯", "#")
    mode = parts[1].lower() if len(parts) > 1 else "major"
    if mode not in ("major", "minor"):
        mode = "minor" if tonic.islower() else "major"
    try:
        return key.Key(tonic, mode)
    except Exception:
        return key.Key("C", "major")


def parse_pitch_safe(pitch_str: str) -> pitch.Pitch:
    cleaned = pitch_str.strip().replace("♭", "-").replace("♯", "#")
    # Convert trailing flat 'b' in pitch names like Bb4, Eb3, Ab4 -> B-4, E-3, A-4
    if len(cleaned) >= 2 and cleaned[1] == "b":
        cleaned = cleaned[0] + "-" + cleaned[2:]
    return pitch.Pitch(cleaned)


def _clamp_pitch_to_range(p: pitch.Pitch, low_midi: int, high_midi: int) -> tuple[pitch.Pitch, bool]:
    if low_midi <= p.midi <= high_midi:
        return p, False
    shifted = pitch.Pitch(p.nameWithOctave)
    while shifted.midi < low_midi and shifted.midi + 12 <= high_midi:
        shifted.octave = (shifted.octave or 4) + 1
    while shifted.midi > high_midi and shifted.midi - 12 >= low_midi:
        shifted.octave = (shifted.octave or 4) - 1
    return shifted, True


def _measure_target_ql(time_sig_str: str) -> Fraction:
    try:
        num_str, den_str = time_sig_str.strip().split("/")
        return Fraction(int(num_str) * 4, int(den_str))
    except Exception:
        return Fraction(4, 1)


def _decompose_rest_ql(ql: Fraction) -> list[Fraction]:
    """Break a positive remainder quarterLength into clean notation-friendly rest durations."""
    standard = [
        Fraction(4, 1),
        Fraction(3, 1),
        Fraction(2, 1),
        Fraction(3, 2),
        Fraction(1, 1),
        Fraction(3, 4),
        Fraction(1, 2),
        Fraction(1, 4),
    ]
    out: list[Fraction] = []
    remaining = ql
    for unit in standard:
        while remaining >= unit - Fraction(1, 64):
            out.append(unit)
            remaining -= unit
    if remaining > Fraction(1, 16):
        out.append(remaining)
    return out


def _apply_articulation(el: note.GeneralNote, art_name: str | None) -> None:
    if not art_name:
        return
    if art_name == "staccato":
        el.articulations.append(articulations.Staccato())
    elif art_name == "tenuto":
        el.articulations.append(articulations.Tenuto())
    elif art_name == "accent":
        el.articulations.append(articulations.Accent())
    elif art_name == "marcato":
        el.articulations.append(articulations.StrongAccent())
    elif art_name == "fermata":
        el.expressions.append(expressions.Fermata())


def _build_measure_stream(
    measure_ir: MeasureIR,
    events: list[NoteEventIR],
    spec: InstrumentSpec,
    part_id: str,
    difficulty: str,
    target_ql: Fraction,
    auto_fix_ranges: bool,
    auto_fix_rhythm: bool,
    issues: list[ValidationIssue],
    include_markings: bool = True,
) -> stream.Measure:
    m = stream.Measure(number=measure_ir.number)
    low_midi, high_midi = get_range_for_difficulty(spec, difficulty)

    if include_markings and measure_ir.rehearsalMark:
        m.insert(0.0, expressions.RehearsalMark(measure_ir.rehearsalMark))

    if include_markings and measure_ir.chordSymbols:
        step = float(target_ql) / max(len(measure_ir.chordSymbols), 1)
        for idx, sym in enumerate(measure_ir.chordSymbols):
            try:
                m.insert(idx * step, harmony.ChordSymbol(sym))
            except Exception:
                pass

    running_ql = Fraction(0, 1)
    slur_start_el: note.GeneralNote | None = None

    for ev in events:
        ev_ql = DURATION_TO_QL.get(ev.duration, Fraction(1, 1))
        if running_ql >= target_ql:
            if auto_fix_rhythm:
                issues.append(
                    ValidationIssue(
                        severity="autofix",
                        code="MEASURE_OVERFLOW_TRIMMED",
                        partId=part_id,
                        measureNumber=measure_ir.number,
                        message=f"Trimmed excess event(s) past {float(target_ql)} beats in m.{measure_ir.number}.",
                    )
                )
            else:
                issues.append(
                    ValidationIssue(
                        severity="error",
                        code="MEASURE_DURATION_MISMATCH",
                        partId=part_id,
                        measureNumber=measure_ir.number,
                        message=f"Measure {measure_ir.number} exceeds {float(target_ql)} beats.",
                    )
                )
            break

        if running_ql + ev_ql > target_ql:
            overflow = (running_ql + ev_ql) - target_ql
            if auto_fix_rhythm:
                ev_ql = target_ql - running_ql
                issues.append(
                    ValidationIssue(
                        severity="autofix",
                        code="MEASURE_EVENT_TRUNCATED",
                        partId=part_id,
                        measureNumber=measure_ir.number,
                        message=f"Shortened final event in m.{measure_ir.number} by {float(overflow):.2f} beats to fit barline.",
                    )
                )
            else:
                issues.append(
                    ValidationIssue(
                        severity="error",
                        code="MEASURE_DURATION_MISMATCH",
                        partId=part_id,
                        measureNumber=measure_ir.number,
                        message=f"Measure {measure_ir.number} overflows by {float(overflow):.2f} beats.",
                    )
                )

        if ev.dynamic:
            m.insert(float(running_ql), dynamics.Dynamic(ev.dynamic))

        el: note.GeneralNote
        if not ev.pitches:
            el = note.Rest(quarterLength=float(ev_ql))
        else:
            parsed_pitches: list[pitch.Pitch] = []
            for p_str in ev.pitches:
                try:
                    p_obj = parse_pitch_safe(p_str)
                except Exception:
                    issues.append(
                        ValidationIssue(
                            severity="warning",
                            code="INVALID_PITCH",
                            partId=part_id,
                            measureNumber=measure_ir.number,
                            message=f"Skipped unparseable pitch '{p_str}' in m.{measure_ir.number}.",
                        )
                    )
                    continue

                if p_obj.midi < low_midi or p_obj.midi > high_midi:
                    if auto_fix_ranges:
                        clamped, did_shift = _clamp_pitch_to_range(p_obj, low_midi, high_midi)
                        if did_shift:
                            issues.append(
                                ValidationIssue(
                                    severity="autofix",
                                    code="OUT_OF_RANGE",
                                    partId=part_id,
                                    measureNumber=measure_ir.number,
                                    message=f"Octave-adjusted {p_str} -> {clamped.nameWithOctave} for {spec.name} ({difficulty}) in m.{measure_ir.number}.",
                                )
                            )
                        p_obj = clamped
                    else:
                        issues.append(
                            ValidationIssue(
                                severity="error",
                                code="OUT_OF_RANGE",
                                partId=part_id,
                                measureNumber=measure_ir.number,
                                message=f"Pitch {p_str} is outside {spec.name} ({difficulty}) playable range in m.{measure_ir.number}.",
                            )
                        )
                parsed_pitches.append(p_obj)

            if not parsed_pitches:
                el = note.Rest(quarterLength=float(ev_ql))
            elif len(parsed_pitches) == 1:
                el = note.Note(parsed_pitches[0], quarterLength=float(ev_ql))
            else:
                el = chord.Chord(parsed_pitches, quarterLength=float(ev_ql))

            if ev.tie:
                el.tie = tie.Tie(ev.tie)
            _apply_articulation(el, ev.articulation)
            if ev.lyric and isinstance(el, (note.Note, chord.Chord)):
                el.lyric = ev.lyric

        m.insert(float(running_ql), el)

        if ev.slur == "start":
            slur_start_el = el
        elif ev.slur == "stop" and slur_start_el is not None:
            m.insert(0.0, spanner.Slur([slur_start_el, el]))
            slur_start_el = None

        running_ql += ev_ql

    # Handle underfull measure
    shortfall = target_ql - running_ql
    if shortfall > Fraction(1, 32):
        if auto_fix_rhythm:
            for rest_ql in _decompose_rest_ql(shortfall):
                m.insert(float(running_ql), note.Rest(quarterLength=float(rest_ql)))
                running_ql += rest_ql
            if events:  # Don't spam autofix notice on intentionally empty rest bars
                issues.append(
                    ValidationIssue(
                        severity="autofix",
                        code="MEASURE_UNDERFLOW_PADDED",
                        partId=part_id,
                        measureNumber=measure_ir.number,
                        message=f"Padded {float(shortfall):.2f} beat(s) of rest to complete m.{measure_ir.number}.",
                    )
                )
        else:
            issues.append(
                ValidationIssue(
                    severity="error",
                    code="MEASURE_DURATION_MISMATCH",
                    partId=part_id,
                    measureNumber=measure_ir.number,
                    message=f"Measure {measure_ir.number} is short by {float(shortfall):.2f} beats.",
                )
            )

    return m


def _create_clef(clef_name: str) -> clef.Clef:
    if clef_name == "bass":
        return clef.BassClef()
    if clef_name == "alto":
        return clef.AltoClef()
    if clef_name == "tenor":
        return clef.TenorClef()
    return clef.TrebleClef()


def _export_score_to_xml_and_mxl(sc: stream.Score) -> tuple[str, str]:
    with tempfile.TemporaryDirectory(dir="/tmp") as tmpdir:
        xml_path = Path(tmpdir) / "score.musicxml"
        sc.write("musicxml", fp=str(xml_path))
        xml_text = xml_path.read_text(encoding="utf-8")

        mxl_path = Path(tmpdir) / "score.mxl"
        container_xml = (
            '<?xml version="1.0" encoding="UTF-8"?>\n'
            '<container>\n'
            '  <rootfiles>\n'
            '    <rootfile full-path="score.musicxml" media-type="application/vnd.recordare.musicxml+xml"/>\n'
            '  </rootfiles>\n'
            '</container>\n'
        )
        with zipfile.ZipFile(mxl_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            zf.writestr("META-INF/container.xml", container_xml)
            zf.writestr("score.musicxml", xml_text)

        mxl_b64 = base64.b64encode(mxl_path.read_bytes()).decode("ascii")
        return xml_text, mxl_b64


def _export_score_to_midi_b64(sc: stream.Score) -> str:
    with tempfile.TemporaryDirectory(dir="/tmp") as tmpdir:
        midi_path = Path(tmpdir) / "score.mid"
        sc.write("midi", fp=str(midi_path))
        return base64.b64encode(midi_path.read_bytes()).decode("ascii")


def _extract_playback_events(
    concert_score: stream.Score,
    part_meta: list[tuple[str, str, str]],
    tempo_bpm: int,
) -> tuple[list[PlaybackNote], float]:
    sec_per_quarter = 60.0 / max(tempo_bpm, 30)
    events: list[PlaybackNote] = []
    max_end = 0.0

    for part_stream, (part_id, part_name, inst_id) in zip(concert_score.parts, part_meta):
        active_vel = 0.72
        # Walk measure-by-measure to track measure number & dynamics
        for m in part_stream.getElementsByClass(stream.Measure):
            m_offset = float(m.offset)
            m_num = m.number if isinstance(m.number, int) else 1
            for d in m.getElementsByClass(dynamics.Dynamic):
                if d.value in DYNAMIC_VELOCITY:
                    active_vel = DYNAMIC_VELOCITY[d.value]
            for el in m.notes:
                start_q = m_offset + float(el.offset)
                dur_q = float(el.duration.quarterLength)
                start_sec = round(start_q * sec_per_quarter, 4)
                dur_sec = round(max(dur_q * sec_per_quarter, 0.05), 4)
                end_sec = start_sec + dur_sec
                if end_sec > max_end:
                    max_end = end_sec
                if isinstance(el, note.Note):
                    events.append(
                        PlaybackNote(
                            partId=part_id,
                            partName=part_name,
                            instrumentId=inst_id,
                            midi=int(el.pitch.midi),
                            startSec=start_sec,
                            durationSec=dur_sec,
                            velocity=active_vel,
                            measureNumber=m_num,
                        )
                    )
                elif isinstance(el, chord.Chord):
                    for p_obj in el.pitches:
                        events.append(
                            PlaybackNote(
                                partId=part_id,
                                partName=part_name,
                                instrumentId=inst_id,
                                midi=int(p_obj.midi),
                                startSec=start_sec,
                                durationSec=dur_sec,
                                velocity=active_vel * 0.9,
                                measureNumber=m_num,
                            )
                        )

    events.sort(key=lambda e: (e.startSec, e.midi))
    return events, round(max_end, 3)


def _apply_written_transposition(part_stream: stream.Part, spec: InstrumentSpec) -> stream.Part:
    if not spec.concert_to_written:
        return part_stream
    iv = interval.Interval(spec.concert_to_written)
    transposed = part_stream.transpose(iv)
    return transposed


def _build_metadata(score_ir: ScoreIR, suffix: str | None = None) -> metadata.Metadata:
    md = metadata.Metadata()
    md.title = f"{score_ir.title} — {suffix}" if suffix else score_ir.title
    if score_ir.subtitle:
        md.movementName = score_ir.subtitle
    md.composer = score_ir.composer or "Traditional"
    md.arranger = score_ir.arranger
    return md


def _assemble_part_streams(
    part_ir: PartIR,
    spec: InstrumentSpec,
    score_ir: ScoreIR,
    concert_key: key.Key,
    target_ql: Fraction,
    auto_fix_ranges: bool,
    auto_fix_rhythm: bool,
    issues: list[ValidationIssue],
    is_top_part: bool,
) -> list[tuple[stream.Part, bool]]:
    """Returns 1 Part for single-staff instruments, or 2 Parts (RH + LH) for grand-staff instruments."""
    if spec.is_grand_staff:
        rh = stream.Part(id=f"{part_ir.id}-rh")
        rh.partName = part_ir.name
        rh.partAbbreviation = spec.abbreviation
        inst_rh = spec.m21_factory()
        inst_rh.partName = part_ir.name
        inst_rh.midiProgram = spec.midi_program

        lh = stream.Part(id=f"{part_ir.id}-lh")
        lh.partName = f"{part_ir.name} (LH)"
        lh.partAbbreviation = spec.abbreviation
        inst_lh = spec.m21_factory()
        inst_lh.partName = part_ir.name
        inst_lh.midiProgram = spec.midi_program

        for idx, m_ir in enumerate(part_ir.measures):
            m_rh = _build_measure_stream(
                m_ir, m_ir.events, spec, part_ir.id, score_ir.difficulty,
                target_ql, auto_fix_ranges, auto_fix_rhythm, issues,
                include_markings=is_top_part,
            )
            bass_evs = m_ir.bassEvents if m_ir.bassEvents is not None else []
            m_lh = _build_measure_stream(
                m_ir, bass_evs, spec, part_ir.id, score_ir.difficulty,
                target_ql, auto_fix_ranges, auto_fix_rhythm, issues,
                include_markings=False,
            )
            if idx == 0:
                m_rh.insert(0.0, inst_rh)
                m_rh.insert(0.0, clef.TrebleClef())
                m_rh.insert(0.0, key.Key(concert_key.tonic.name, concert_key.mode))
                m_rh.insert(0.0, meter.TimeSignature(score_ir.timeSignature))
                if is_top_part:
                    m_rh.insert(
                        0.0,
                        tempo.MetronomeMark(
                            text=score_ir.tempoMarking or None,
                            number=score_ir.tempoBpm,
                        ),
                    )
                m_lh.insert(0.0, inst_lh)
                m_lh.insert(0.0, clef.BassClef())
                m_lh.insert(0.0, key.Key(concert_key.tonic.name, concert_key.mode))
                m_lh.insert(0.0, meter.TimeSignature(score_ir.timeSignature))
            rh.append(m_rh)
            lh.append(m_lh)

        return [(rh, True), (lh, True)]

    p = stream.Part(id=part_ir.id)
    p.partName = part_ir.name
    p.partAbbreviation = spec.abbreviation
    inst = spec.m21_factory()
    inst.partName = part_ir.name
    inst.midiProgram = spec.midi_program

    for idx, m_ir in enumerate(part_ir.measures):
        m = _build_measure_stream(
            m_ir, m_ir.events, spec, part_ir.id, score_ir.difficulty,
            target_ql, auto_fix_ranges, auto_fix_rhythm, issues,
            include_markings=is_top_part,
        )
        if idx == 0:
            m.insert(0.0, inst)
            m.insert(0.0, _create_clef(spec.clef))
            m.insert(0.0, key.Key(concert_key.tonic.name, concert_key.mode))
            m.insert(0.0, meter.TimeSignature(score_ir.timeSignature))
            if is_top_part:
                m.insert(
                    0.0,
                    tempo.MetronomeMark(
                        text=score_ir.tempoMarking or None,
                        number=score_ir.tempoBpm,
                    ),
                )
        p.append(m)

    return [(p, False)]


def compile_score(req: CompileRequest) -> CompileResponse:
    score_ir = req.score
    issues: list[ValidationIssue] = []

    if not score_ir.parts:
        raise ValueError("ScoreIR must contain at least one part.")

    concert_key = parse_key_signature(score_ir.keySignature)
    target_ql = _measure_target_ql(score_ir.timeSignature)

    # Sort parts into canonical orchestral score order while preserving relative order within same instrument
    ordered_parts = sorted(
        enumerate(score_ir.parts),
        key=lambda pair: (get_instrument_spec(pair[1].instrumentId).score_order, pair[0]),
    )

    concert_score = stream.Score()
    concert_score.metadata = _build_metadata(score_ir)

    transposed_score = stream.Score()
    transposed_score.metadata = _build_metadata(score_ir)

    playback_meta: list[tuple[str, str, str]] = []
    compiled_parts: list[CompiledPartOutput] = []

    for rank, (_, part_ir) in enumerate(ordered_parts):
        if not part_ir.measures:
            issues.append(
                ValidationIssue(
                    severity="error",
                    code="EMPTY_PART",
                    partId=part_ir.id,
                    message=f"Part '{part_ir.name}' has no measures.",
                )
            )
            continue

        spec = get_instrument_spec(part_ir.instrumentId)
        built_staves = _assemble_part_streams(
            part_ir=part_ir,
            spec=spec,
            score_ir=score_ir,
            concert_key=concert_key,
            target_ql=target_ql,
            auto_fix_ranges=req.autoFixRanges,
            auto_fix_rhythm=req.autoFixRhythm,
            issues=issues,
            is_top_part=(rank == 0),
        )

        # Insert into concert score
        concert_staves = [st for st, _ in built_staves]
        for st in concert_staves:
            concert_score.insert(0.0, st)
            playback_meta.append((part_ir.id, part_ir.name, spec.id))

        if len(concert_staves) == 2:
            concert_score.insert(
                0.0,
                layout.StaffGroup(concert_staves, name=part_ir.name, symbol="brace", barTogether=True),
            )

        # Build transposed copy for written score & individual part export
        transposed_staves: list[stream.Part] = []
        for st in concert_staves:
            copied = copy.deepcopy(st)
            t_part = _apply_written_transposition(copied, spec)
            transposed_staves.append(t_part)
            transposed_score.insert(0.0, t_part)

        if len(transposed_staves) == 2:
            transposed_score.insert(
                0.0,
                layout.StaffGroup(transposed_staves, name=part_ir.name, symbol="brace", barTogether=True),
            )

        if spec.concert_to_written:
            issues.append(
                ValidationIssue(
                    severity="autofix",
                    code="TRANSPOSITION_APPLIED",
                    partId=part_ir.id,
                    message=f"Applied {spec.transposition_label} written transposition to {part_ir.name}.",
                )
            )

        # Extract standalone individual part score (written pitch, with tempo header)
        single_score = stream.Score()
        single_score.metadata = _build_metadata(score_ir, suffix=part_ir.name)
        for st_idx, t_st in enumerate(transposed_staves):
            part_copy = copy.deepcopy(t_st)
            if st_idx == 0:
                first_m = part_copy.measure(1)
                if first_m is not None and not list(first_m.getElementsByClass(tempo.MetronomeMark)):
                    first_m.insert(
                        0.0,
                        tempo.MetronomeMark(
                            text=score_ir.tempoMarking or None,
                            number=score_ir.tempoBpm,
                        ),
                    )
            single_score.insert(0.0, part_copy)

        if len(single_score.parts) == 2:
            single_score.insert(
                0.0,
                layout.StaffGroup(list(single_score.parts), name=part_ir.name, symbol="brace", barTogether=True),
            )

        part_xml, part_mxl_b64 = _export_score_to_xml_and_mxl(single_score)
        compiled_parts.append(
            CompiledPartOutput(
                partId=part_ir.id,
                name=part_ir.name,
                instrumentId=spec.id,
                transpositionLabel=spec.transposition_label,
                musicXml=part_xml,
                mxlBase64=part_mxl_b64,
            )
        )

    concert_xml, concert_mxl_b64 = _export_score_to_xml_and_mxl(concert_score)
    transposed_xml, transposed_mxl_b64 = _export_score_to_xml_and_mxl(transposed_score)
    midi_b64 = _export_score_to_midi_b64(concert_score)
    playback_events, total_duration = _extract_playback_events(
        concert_score, playback_meta, score_ir.tempoBpm
    )

    has_blocking_errors = any(i.severity == "error" for i in issues)

    return CompileResponse(
        valid=not has_blocking_errors,
        issues=issues,
        fullScoreTransposedXml=transposed_xml,
        fullScoreConcertXml=concert_xml,
        fullScoreTransposedMxlBase64=transposed_mxl_b64,
        fullScoreConcertMxlBase64=concert_mxl_b64,
        midiBase64=midi_b64,
        parts=compiled_parts,
        playbackEvents=playback_events,
        totalDurationSec=total_duration,
    )
