#!/usr/bin/env bash
set -euo pipefail

SKILL_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$SKILL_DIR"

if [ ! -x ".venv/bin/python" ]; then
  echo "[fastarrange] Creating Python virtual environment..."
  python3 -m venv .venv
fi

echo "[fastarrange] Installing Python music21 dependencies..."
.venv/bin/pip install -q -r requirements.txt

if [ ! -d "node_modules/verovio" ]; then
  echo "[fastarrange] Installing Verovio + PDFKit dependencies..."
  npm install --no-audit --no-fund
fi

if [ "$(uname -s)" = "Darwin" ] && command -v clang >/dev/null 2>&1; then
  if [ ! -x "scripts/.midi2wav" ] || [ "scripts/midi2wav.m" -nt "scripts/.midi2wav" ]; then
    echo "[fastarrange] Building macOS CoreAudio MIDI renderer..."
    clang -fobjc-arc -O2 -framework Foundation -framework AVFoundation -framework AudioToolbox \
      scripts/midi2wav.m -o scripts/.midi2wav
  fi
fi

echo "[fastarrange] Setup complete."
