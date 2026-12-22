from __future__ import annotations

import base64
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

from .models import ConvertMsczResponse


def find_musescore_cli() -> str | None:
    env_path = os.environ.get("MUSESCORE_CLI_PATH")
    if env_path and Path(env_path).exists():
        return env_path
    for candidate in ("mscore", "mscore4", "musescore", "musescore3", "/Applications/MuseScore 4.app/Contents/MacOS/mscore"):
        found = shutil.which(candidate) if not candidate.startswith("/") else (candidate if Path(candidate).exists() else None)
        if found:
            return found
    return None


def convert_musicxml_to_mscz(music_xml: str, filename: str = "arrangement") -> ConvertMsczResponse:
    cli = find_musescore_cli()
    if not cli:
        return ConvertMsczResponse(
            available=False,
            msczBase64=None,
            message="MuseScore CLI is not configured in this environment. Use the compressed MusicXML (.mxl) download, which MuseScore 3 & 4 open natively, or set MUSESCORE_CLI_PATH / deploy with Dockerfile.vercel.",
        )

    safe_name = "".join(c for c in filename if c.isalnum() or c in ("-", "_")) or "arrangement"
    with tempfile.TemporaryDirectory(dir="/tmp") as tmpdir:
        in_path = Path(tmpdir) / f"{safe_name}.musicxml"
        out_path = Path(tmpdir) / f"{safe_name}.mscz"
        in_path.write_text(music_xml, encoding="utf-8")

        env = os.environ.copy()
        env.setdefault("QT_QPA_PLATFORM", "offscreen")

        proc = subprocess.run(
            [cli, "-o", str(out_path), str(in_path)],
            env=env,
            capture_output=True,
            text=True,
            timeout=45,
            check=False,
        )
        if proc.returncode != 0 or not out_path.exists():
            return ConvertMsczResponse(
                available=True,
                msczBase64=None,
                message=f"MuseScore CLI conversion failed (exit {proc.returncode}): {proc.stderr.strip()[:300]}",
            )

        return ConvertMsczResponse(
            available=True,
            msczBase64=base64.b64encode(out_path.read_bytes()).decode("ascii"),
            message="Converted to native MuseScore (.mscz) via headless MuseScore CLI.",
        )
