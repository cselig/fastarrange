#!/usr/bin/env python3
"""FastArrange audio renderer: MIDI (.mid) -> peak-normalized stereo MP3 (.mp3)."""
from __future__ import annotations

import argparse
import array
import json
import platform
import shutil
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
        wav_path = Path(tmpdir) / "render.wav"
        backend = _synthesize_wav(midi_path, wav_path, args.reverb)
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
