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

echo "[fastarrange] Setup complete."
