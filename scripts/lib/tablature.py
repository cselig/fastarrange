"""MusicXML tablature (TAB-only) post-processor for fretted plucked instruments."""
from __future__ import annotations

import itertools
import xml.etree.ElementTree as ET
from dataclasses import dataclass

STEP_TO_SEMITONE = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}


@dataclass(frozen=True)
class TabTuning:
    """Fretted instrument tuning ordered from lowest-numbered staff line (bottom) to top.

    In MusicXML:
      - `<staff-tuning line="1">` is the bottom line (highest string number, e.g. string 6 on guitar / string 4 on uke).
      - `<staff-tuning line="N">` is the top line (string 1, e.g. high E4 on guitar / A4 on uke).
    """

    strings_bottom_to_top: tuple[tuple[str, int, int], ...]  # (step, alter, octave)
    max_fret: int = 15
    written_octave_offset: int = 0  # +12 if written score was transposed +P8 (guitar/bass)

    @property
    def num_strings(self) -> int:
        return len(self.strings_bottom_to_top)

    def string_midi_map(self) -> dict[int, int]:
        """Map MusicXML string number (1 = top/highest line, N = bottom line) -> open MIDI pitch."""
        n = self.num_strings
        result: dict[int, int] = {}
        for idx, (step, alter, octave) in enumerate(self.strings_bottom_to_top):
            string_num = n - idx
            midi = (octave + 1) * 12 + STEP_TO_SEMITONE[step] + alter
            result[string_num] = midi
        return result


# Default TAB-only instruments (ukulele & guitars) + optional TAB tunings for bass & mandolin
TAB_TUNINGS: dict[str, TabTuning] = {
    # Standard soprano/concert/tenor ukulele (re-entrant G4-C4-E4-A4)
    "ukulele": TabTuning(
        strings_bottom_to_top=(("G", 0, 4), ("C", 0, 4), ("E", 0, 4), ("A", 0, 4)),
        max_fret=15,
        written_octave_offset=0,
    ),
    # Standard 6-string guitar (E2-A2-D3-G3-B3-E4); written 8vb (+P8 in transposed score)
    "acoustic-guitar": TabTuning(
        strings_bottom_to_top=(
            ("E", 0, 2),
            ("A", 0, 2),
            ("D", 0, 3),
            ("G", 0, 3),
            ("B", 0, 3),
            ("E", 0, 4),
        ),
        max_fret=18,
        written_octave_offset=12,
    ),
    "classical-guitar": TabTuning(
        strings_bottom_to_top=(
            ("E", 0, 2),
            ("A", 0, 2),
            ("D", 0, 3),
            ("G", 0, 3),
            ("B", 0, 3),
            ("E", 0, 4),
        ),
        max_fret=18,
        written_octave_offset=12,
    ),
    # Standard 4-string electric bass (E1-A1-D2-G2); written 8vb (+P8)
    "electric-bass": TabTuning(
        strings_bottom_to_top=(("E", 0, 1), ("A", 0, 1), ("D", 0, 2), ("G", 0, 2)),
        max_fret=20,
        written_octave_offset=12,
    ),
    # Standard mandolin (G3-D4-A4-E5)
    "mandolin": TabTuning(
        strings_bottom_to_top=(("G", 0, 3), ("D", 0, 4), ("A", 0, 4), ("E", 0, 5)),
        max_fret=17,
        written_octave_offset=0,
    ),
}

DEFAULT_TAB_INSTRUMENTS = frozenset({"ukulele", "acoustic-guitar", "classical-guitar"})


def should_render_as_tab(instrument_id: str, explicit_flag: bool | None) -> bool:
    if explicit_flag is not None:
        return explicit_flag and instrument_id in TAB_TUNINGS
    return instrument_id in DEFAULT_TAB_INSTRUMENTS


def _note_midi(note_el: ET.Element, octave_offset: int) -> int | None:
    pitch_el = note_el.find("pitch")
    if pitch_el is None:
        return None
    step_el = pitch_el.find("step")
    oct_el = pitch_el.find("octave")
    if step_el is None or oct_el is None or not step_el.text or not oct_el.text:
        return None
    alter_el = pitch_el.find("alter")
    alter = int(round(float(alter_el.text))) if (alter_el is not None and alter_el.text) else 0
    midi = (int(oct_el.text) + 1) * 12 + STEP_TO_SEMITONE[step_el.text.strip()] + alter
    return midi - octave_offset


def _solve_chord_frets(
    pitches_midi: list[int],
    tuning: TabTuning,
) -> list[tuple[int, int]]:
    """Assign each MIDI pitch in a simultaneous note/chord to a (string_num, fret) pair.

    Prefers open strings, low hand positions (first position), compact fret spans (<=4),
    and contiguous string groupings.
    """
    open_map = tuning.string_midi_map()
    candidates_per_note: list[list[tuple[int, int]]] = []

    for target_midi in pitches_midi:
        opts: list[tuple[int, int]] = []
        for s_num, open_midi in open_map.items():
            fret = target_midi - open_midi
            if 0 <= fret <= tuning.max_fret:
                opts.append((s_num, fret))
        if not opts:
            # Octave-fold into playable range as a last resort
            folded = target_midi
            min_open = min(open_map.values())
            max_play = max(open_map.values()) + tuning.max_fret
            while folded < min_open:
                folded += 12
            while folded > max_play:
                folded -= 12
            for s_num, open_midi in open_map.items():
                fret = folded - open_midi
                if 0 <= fret <= tuning.max_fret:
                    opts.append((s_num, fret))
        if not opts:
            # Absolute fallback: clamp to closest string
            best_s = min(open_map, key=lambda s: abs(target_midi - open_map[s]))
            opts.append((best_s, max(0, min(tuning.max_fret, target_midi - open_map[best_s]))))
        candidates_per_note.append(opts)

    best_assignment: list[tuple[int, int]] | None = None
    best_cost = float("inf")

    for combo in itertools.product(*candidates_per_note):
        strings_used = [s for s, _ in combo]
        if len(set(strings_used)) < len(strings_used):
            # Avoid duplicate string in the same chord unless unavoidable
            if len(pitches_midi) <= tuning.num_strings:
                continue

        frets = [f for _, f in combo]
        fretted = [f for f in frets if f > 0]
        span = (max(fretted) - min(fretted)) if len(fretted) >= 2 else 0
        span_penalty = span * 3.0 + (20.0 if span > 4 else 0.0)
        avg_fret = sum(frets) / max(len(frets), 1)
        open_bonus = -0.8 * sum(1 for f in frets if f == 0)

        # Prefer contiguous strings when playing chords
        sorted_s = sorted(set(strings_used))
        gap_penalty = 0.0
        if len(sorted_s) >= 2:
            gaps = (sorted_s[-1] - sorted_s[0] + 1) - len(sorted_s)
            gap_penalty = gaps * 2.5

        cost = span_penalty + avg_fret * 1.4 + open_bonus + gap_penalty
        if cost < best_cost:
            best_cost = cost
            best_assignment = list(combo)

    if best_assignment is None:
        # Fallback if more notes than strings
        best_assignment = [opts[0] for opts in candidates_per_note]
    return best_assignment


def _ensure_tab_attributes(measure_el: ET.Element, tuning: TabTuning, is_first: bool) -> None:
    attrs = measure_el.find("attributes")
    if is_first and attrs is None:
        attrs = ET.Element("attributes")
        measure_el.insert(0, attrs)

    if attrs is not None:
        # Remove key signatures on TAB staves
        for key_el in list(attrs.findall("key")):
            attrs.remove(key_el)

        # Remove transpose elements on TAB staves so fret numbers are unambiguous
        for tr_el in list(attrs.findall("transpose")):
            attrs.remove(tr_el)

        if is_first:
            # Replace clef with TAB clef
            for clef_el in list(attrs.findall("clef")):
                attrs.remove(clef_el)
            clef_el = ET.SubElement(attrs, "clef")
            ET.SubElement(clef_el, "sign").text = "TAB"
            ET.SubElement(clef_el, "line").text = "5"

            # Add staff-details with tuning
            for sd_el in list(attrs.findall("staff-details")):
                attrs.remove(sd_el)
            sd_el = ET.SubElement(attrs, "staff-details")
            ET.SubElement(sd_el, "staff-lines").text = str(tuning.num_strings)
            for line_idx, (step, alter, octave) in enumerate(tuning.strings_bottom_to_top, start=1):
                st_el = ET.SubElement(sd_el, "staff-tuning", {"line": str(line_idx)})
                ET.SubElement(st_el, "tuning-step").text = step
                if alter != 0:
                    ET.SubElement(st_el, "tuning-alter").text = str(alter)
                ET.SubElement(st_el, "tuning-octave").text = str(octave)
        else:
            # Remove any mid-piece clef changes on TAB
            for clef_el in list(attrs.findall("clef")):
                attrs.remove(clef_el)


def _attach_string_fret(note_el: ET.Element, string_num: int, fret_num: int) -> None:
    # Remove written accidentals on TAB notes
    for acc in list(note_el.findall("accidental")):
        note_el.remove(acc)

    notations = note_el.find("notations")
    if notations is None:
        notations = ET.SubElement(note_el, "notations")

    technical = notations.find("technical")
    if technical is None:
        technical = ET.SubElement(notations, "technical")

    for tag in ("string", "fret"):
        for existing in list(technical.findall(tag)):
            technical.remove(existing)

    ET.SubElement(technical, "string").text = str(string_num)
    ET.SubElement(technical, "fret").text = str(fret_num)


def _duplicate_chord_note_for_string(
    template_note: ET.Element,
    string_num: int,
    fret_num: int,
    open_midi: int,
) -> ET.Element:
    """Create a sibling `<note>` with `<chord/>` to fill an interior skipped string in a strummed chord."""
    dup = ET.fromstring(ET.tostring(template_note, encoding="unicode"))
    if dup.find("chord") is None:
        dup.insert(0, ET.Element("chord"))
    # Remove lyrics/dynamics/slurs/ties/fermatas from the doubled chord tone
    for tag in ("lyric", "tie"):
        for el in list(dup.findall(tag)):
            dup.remove(el)
    notations = dup.find("notations")
    if notations is not None:
        dup.remove(notations)
    # Update <pitch> to match the actual sounding pitch on that string/fret
    pitch_el = dup.find("pitch")
    if pitch_el is not None:
        target_midi = open_midi + fret_num
        pc_to_step = {
            0: ("C", 0), 1: ("C", 1), 2: ("D", 0), 3: ("E", -1),
            4: ("E", 0), 5: ("F", 0), 6: ("F", 1), 7: ("G", 0),
            8: ("A", -1), 9: ("A", 0), 10: ("B", -1), 11: ("B", 0),
        }
        step, alter = pc_to_step[target_midi % 12]
        octave = (target_midi // 12) - 1
        pitch_el.clear()
        ET.SubElement(pitch_el, "step").text = step
        if alter != 0:
            ET.SubElement(pitch_el, "alter").text = str(alter)
        ET.SubElement(pitch_el, "octave").text = str(octave)
    _attach_string_fret(dup, string_num, fret_num)
    return dup


def _convert_part_element_to_tab(
    part_el: ET.Element,
    tuning: TabTuning,
    is_written_transposed: bool,
) -> None:
    octave_offset = tuning.written_octave_offset if is_written_transposed else 0
    open_map = tuning.string_midi_map()
    measures = part_el.findall("measure")

    for m_idx, measure_el in enumerate(measures):
        _ensure_tab_attributes(measure_el, tuning, is_first=(m_idx == 0))

        # Group simultaneous notes (a base note followed by <chord/> notes)
        groups: list[list[ET.Element]] = []
        for child in list(measure_el):
            if child.tag != "note":
                continue
            if child.find("rest") is not None:
                continue
            if child.find("chord") is not None and groups:
                groups[-1].append(child)
            else:
                groups.append([child])

        for grp in groups:
            midis: list[int] = []
            valid_notes: list[ET.Element] = []
            for n_el in grp:
                m_val = _note_midi(n_el, octave_offset)
                if m_val is not None:
                    midis.append(m_val)
                    valid_notes.append(n_el)
            if not valid_notes:
                continue
            assignments = _solve_chord_frets(midis, tuning)
            for n_el, (s_num, f_num) in zip(valid_notes, assignments):
                _attach_string_fret(n_el, s_num, f_num)

            # For strummed chords (>=3 notes) with an interior skipped string (e.g. Ukulele G: 0-2-x-2),
            # fill the skipped string with a chord tone within the active fret hand span (producing 0-2-3-2).
            if len(valid_notes) >= 3:
                used_strings = {s for s, _ in assignments}
                min_s, max_s = min(used_strings), max(used_strings)
                chord_pcs = {m % 12 for m in midis}
                fretted = [f for _, f in assignments if f > 0]
                max_hand_fret = max(fretted, default=3) + 1
                insert_anchor = valid_notes[-1]
                for skipped_s in range(min_s + 1, max_s):
                    if skipped_s in used_strings:
                        continue
                    open_m = open_map[skipped_s]
                    # Pick the lowest fret (0..min(4, max_hand_fret)) matching any chord pitch class
                    best_f = None
                    for cand_f in range(0, min(5, max_hand_fret + 1)):
                        if (open_m + cand_f) % 12 in chord_pcs:
                            best_f = cand_f
                            break
                    if best_f is not None:
                        dup = _duplicate_chord_note_for_string(insert_anchor, skipped_s, best_f, open_m)
                        anchor_idx = list(measure_el).index(insert_anchor)
                        measure_el.insert(anchor_idx + 1, dup)
                        insert_anchor = dup


def apply_tablature_to_musicxml(
    xml_text: str,
    part_index_to_instrument: dict[int, str],
    is_written_transposed: bool = True,
) -> str:
    """Transform specified `<part>` elements (by 0-based index) into TAB-only notation."""
    if not part_index_to_instrument:
        return xml_text

    # Preserve XML declaration & DOCTYPE header if present
    header_end = xml_text.find("<score-partwise")
    header = xml_text[:header_end] if header_end > 0 else '<?xml version="1.0" encoding="utf-8"?>\n'

    root = ET.fromstring(xml_text)
    modified = False
    for idx, part_el in enumerate(root.findall("part")):
        inst_id = part_index_to_instrument.get(idx)
        if inst_id and inst_id in TAB_TUNINGS:
            _convert_part_element_to_tab(part_el, TAB_TUNINGS[inst_id], is_written_transposed)
            modified = True

    if not modified:
        return xml_text

    body = ET.tostring(root, encoding="unicode")
    return header + body
