#!/usr/bin/env python3
"""FastArrange audio renderer: MIDI (.mid) -> peak-normalized stereo MP3 (.mp3)."""
from __future__ import annotations

import argparse
import array
import json
import platform
import shutil
import struct
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

import lameenc

SCRIPT_DIR = Path(__file__).resolve().parent
MIDI2WAV_SRC = SCRIPT_DIR / "midi2wav.m"
MIDI2WAV_BIN = SCRIPT_DIR / ".midi2wav"


def _ensure_macos_midi2wav() -> Path:
    needs_build = (
        not MIDI2WAV_BIN.exists()
        or MIDI2WAV_SRC.stat().st_mtime > MIDI2WAV_BIN.stat().st_mtime
    )
    if needs_build:
        clang = shutil.which("clang")
        if not clang:
            raise RuntimeError("clang is required on macOS to compile midi2wav.m")
        subprocess.run(
            [
                clang,
                "-fobjc-arc",
                "-O2",
                "-framework",
                "Foundation",
                "-framework",
                "AVFoundation",
                "-framework",
                "AudioToolbox",
                str(MIDI2WAV_SRC),
                "-o",
                str(MIDI2WAV_BIN),
            ],
            check=True,
        )
    return MIDI2WAV_BIN


def _find_soundfont() -> Path | None:
    candidates = [
        Path("/usr/share/sounds/sf2/FluidR3_GM.sf2"),
        Path("/usr/share/soundfonts/FluidR3_GM.sf2"),
        Path("/usr/share/sounds/sf2/default-GM.sf2"),
        Path("/opt/homebrew/share/soundfonts/default.sf2"),
        Path("/usr/local/share/soundfonts/default.sf2"),
    ]
    for p in candidates:
        if p.exists():
            return p
    return None


def _gm_channel_volume(program: int) -> int:
    """Per-instrument GM CC7 balance so decaying instruments (piano/harp/guitar)
    are not buried by sustained bowed strings or brass in General MIDI synths."""
    if program <= 15 or 24 <= program <= 31 or program in (45, 46):
        return 127  # Piano, mallets, plucked guitars/ukulele, harp
    if program in (40, 41, 42, 43, 48, 49, 50, 51):
        return 76   # Bowed strings (sustained RMS is ~10 dB louder in DLSSynth)
    if 56 <= program <= 63:
        return 84   # Brass
    return 96       # Woodwinds, organs, voices, other


def _read_vlq(data: bytes, pos: int) -> tuple[int, int]:
    val = 0
    while pos < len(data):
        b = data[pos]
        pos += 1
        val = (val << 7) | (b & 0x7F)
        if not (b & 0x80):
            break
    return val, pos


def _balance_smf_track(track_data: bytes, channel_pans: dict[int, int]) -> bytes:
    """Insert GM CC7 (volume) and CC10 (pan) after the first Program Change in a track
    if the track does not already set CC7 explicitly."""
    pos = 0
    n = len(track_data)
    running_status = 0
    has_cc7 = False
    first_pc_insert_pos: int | None = None
    first_pc_ch: int = 0
    first_pc_prog: int = 0
    next_event_needs_status_at: int | None = None
    next_event_status_byte: int = 0

    while pos < n:
        _, pos = _read_vlq(track_data, pos)
        if pos >= n:
            break
        ev_start = pos
        b = track_data[pos]
        used_running = False
        if b & 0x80:
            status = b
            pos += 1
            if status < 0xF0:
                running_status = status
            elif status in (0xF0, 0xF7):
                running_status = 0
        else:
            status = running_status
            used_running = True

        if first_pc_insert_pos is not None and next_event_needs_status_at is None and used_running:
            next_event_needs_status_at = ev_start
            next_event_status_byte = status

        if status == 0xFF:
            if pos >= n:
                break
            pos += 1  # meta type
            meta_len, pos = _read_vlq(track_data, pos)
            pos += meta_len
        elif status in (0xF0, 0xF7):
            sysex_len, pos = _read_vlq(track_data, pos)
            pos += sysex_len
        else:
            high = status & 0xF0
            if high in (0xC0, 0xD0):
                if pos >= n:
                    break
                d1 = track_data[pos]
                pos += 1
                if high == 0xC0 and first_pc_insert_pos is None:
                    first_pc_insert_pos = pos
                    first_pc_ch = status & 0x0F
                    first_pc_prog = d1
            elif high in (0x80, 0x90, 0xA0, 0xB0, 0xE0):
                if pos + 1 >= n:
                    break
                d1 = track_data[pos]
                pos += 2
                if high == 0xB0 and d1 == 7:
                    has_cc7 = True
            else:
                break

    if has_cc7 or first_pc_insert_pos is None:
        return track_data

    vol = _gm_channel_volume(first_pc_prog)
    if first_pc_ch not in channel_pans:
        if first_pc_prog <= 7 or 16 <= first_pc_prog <= 23 or 32 <= first_pc_prog <= 39:
            channel_pans[first_pc_ch] = 64  # Center pianos, organs, bass
        else:
            spread = [48, 80, 40, 88, 54, 74]
            non_center = sum(1 for p in channel_pans.values() if p != 64)
            channel_pans[first_pc_ch] = spread[non_center % len(spread)]
    pan = channel_pans[first_pc_ch]

    injected = bytes([0x00, 0xB0 | first_pc_ch, 7, vol, 0x00, 0xB0 | first_pc_ch, 10, pan])
    if next_event_needs_status_at is not None:
        return (
            track_data[:first_pc_insert_pos]
            + injected
            + track_data[first_pc_insert_pos:next_event_needs_status_at]
            + bytes([next_event_status_byte])
            + track_data[next_event_needs_status_at:]
        )
    return track_data[:first_pc_insert_pos] + injected + track_data[first_pc_insert_pos:]


def _prepare_balanced_midi(midi_path: Path, out_midi_path: Path) -> Path:
    """Write a balanced copy of a Standard MIDI File with per-instrument CC7 & stereo pan."""
    raw = midi_path.read_bytes()
    if len(raw) < 14 or raw[:4] != b"MThd":
        return midi_path

    out = bytearray()
    pos = 0
    channel_pans: dict[int, int] = {}
    while pos + 8 <= len(raw):
        chunk_id = raw[pos : pos + 4]
        chunk_len = struct.unpack(">I", raw[pos + 4 : pos + 8])[0]
        chunk_body = raw[pos + 8 : pos + 8 + chunk_len]
        pos += 8 + chunk_len
        if chunk_id == b"MTrk":
            patched = _balance_smf_track(chunk_body, channel_pans)
            out.extend(b"MTrk")
            out.extend(struct.pack(">I", len(patched)))
            out.extend(patched)
        else:
            out.extend(chunk_id)
            out.extend(struct.pack(">I", len(chunk_body)))
            out.extend(chunk_body)

    out_midi_path.write_bytes(bytes(out))
    return out_midi_path


def _synthesize_wav(midi_path: Path, wav_path: Path, reverb_wet: float) -> str:
    if platform.system() == "Darwin":
        binary = _ensure_macos_midi2wav()
        subprocess.run(
            [str(binary), str(midi_path), str(wav_path), str(reverb_wet)],
            check=True,
        )
        return "macos-coreaudio-dls"

    fluidsynth = shutil.which("fluidsynth")
    sf = _find_soundfont()
    if fluidsynth and sf:
        subprocess.run(
            [
                fluidsynth,
                "-ni",
                "-F",
                str(wav_path),
                "-r",
                "44100",
                str(sf),
                str(midi_path),
            ],
            check=True,
        )
        return f"fluidsynth:{sf.name}"

    raise RuntimeError(
        "No MIDI synthesizer available. On macOS, CoreAudio + clang is used automatically; "
        "on Linux, install fluidsynth and a General MIDI soundfont (e.g. fluid-soundfont-gm)."
    )


def _encode_wav_to_mp3(
    wav_path: Path, mp3_path: Path, bitrate: int, target_peak: int = 27500
) -> dict:
    with wave.open(str(wav_path), "rb") as w:
        nch = w.getnchannels()
        sr = w.getframerate()
        nframes = w.getnframes()
        pcm = w.readframes(nframes)

    samples = array.array("h")
    samples.frombytes(pcm)
    raw_peak = max((abs(x) for x in samples), default=0)
    if raw_peak < 100:
        raise RuntimeError(f"Synthesized audio appears silent (peak={raw_peak}/32767)")

    gain = 1.0
    if raw_peak != target_peak:
        gain = min(target_peak / raw_peak, 4.0)
        samples = array.array(
            "h", (max(-32768, min(32767, int(s * gain))) for s in samples)
        )
        pcm = samples.tobytes()

    enc = lameenc.Encoder()
    enc.set_bit_rate(bitrate)
    enc.set_in_sample_rate(sr)
    enc.set_channels(nch)
    enc.set_quality(2)
    mp3_bytes = enc.encode(pcm) + enc.flush()
    mp3_path.parent.mkdir(parents=True, exist_ok=True)
    mp3_path.write_bytes(mp3_bytes)

    return {
        "durationSec": round(nframes / sr, 2),
        "sampleRateHz": sr,
        "channels": nch,
        "bitrateKbps": bitrate,
        "bytes": len(mp3_bytes),
        "rawPeak": raw_peak,
        "normalizationGain": round(gain, 2),
    }


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Render a MIDI file to a normalized stereo MP3 audio preview"
    )
    parser.add_argument("midi_path", help="Input .mid file")
    parser.add_argument(
        "--out",
        help="Output .mp3 path (default: same path as input with .mp3 extension)",
    )
    parser.add_argument(
        "--bitrate", type=int, default=192, help="MP3 bitrate in kbps (default: 192)"
    )
    parser.add_argument(
        "--reverb",
        type=float,
        default=22.0,
        help="Chamber reverb wet mix percentage on macOS CoreAudio (default: 22.0)",
    )
    args = parser.parse_args()

    midi_path = Path(args.midi_path).resolve()
    if not midi_path.exists():
        print(json.dumps({"error": f"MIDI file not found: {midi_path}"}), file=sys.stderr)
        sys.exit(1)

    mp3_path = (
        Path(args.out).resolve()
        if args.out
        else midi_path.with_suffix(".mp3")
    )

    with tempfile.TemporaryDirectory(dir="/tmp") as tmpdir:
        balanced_mid = _prepare_balanced_midi(midi_path, Path(tmpdir) / "balanced.mid")
        wav_path = Path(tmpdir) / "render.wav"
        backend = _synthesize_wav(balanced_mid, wav_path, args.reverb)
        stats = _encode_wav_to_mp3(wav_path, mp3_path, args.bitrate)

    result = {
        "midiPath": str(midi_path),
        "mp3Path": str(mp3_path),
        "synthBackend": backend,
        **stats,
    }
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
