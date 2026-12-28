#!/usr/bin/env python3
"""Publish a compiled FastArrange output directory to the Vercel + Blob web app (or local web/public/library)."""
from __future__ import annotations

import argparse
import datetime as dt
import json
import mimetypes
import os
import re
import shutil
import sys
from pathlib import Path
from typing import Any

import httpx

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent
DEFAULT_LOCAL_LIBRARY = REPO_ROOT / "web" / "public" / "library"

# Map common instrumentIds to friendly transposition labels when compile-meta.json isn't present
TRANSPOSITION_HINTS: dict[str, str] = {
    "clarinet-bb": "B♭",
    "trumpet-bb": "B♭",
    "cornet-bb": "B♭",
    "soprano-sax": "B♭",
    "tenor-sax": "B♭",
    "bass-clarinet": "B♭",
    "horn-f": "F",
    "english-horn": "F",
    "alto-sax": "E♭",
    "baritone-sax": "E♭",
    "eb-clarinet": "E♭",
}


def slugify(text: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return s[:60] or "arrangement"


def load_json_if_exists(path: Path) -> dict[str, Any] | None:
    if path.exists():
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except Exception:
            return None
    return None


def discover_bundle(
    output_dir: Path, custom_slug: str | None = None
) -> tuple[dict[str, Any], list[tuple[str, Path]]]:
    """Inspect a FastArrange output folder and build a manifest + list of (rel_path, local_path) files."""
    score_json = load_json_if_exists(output_dir / "score.json") or {}
    compile_meta = load_json_if_exists(output_dir / "compile-meta.json") or {}

    full_pdfs = sorted(output_dir.glob("*-full-score.pdf"))
    if not full_pdfs:
        raise FileNotFoundError(
            f"No '*-full-score.pdf' found in {output_dir}. Run scripts/engrave.mjs --dir first."
        )
    full_pdf = full_pdfs[0]
    stem = full_pdf.name.removesuffix("-full-score.pdf")

    title = (
        score_json.get("title")
        or compile_meta.get("title")
        or stem.replace("-", " ").title()
    )
    slug = slugify(custom_slug or stem or title)

    files_to_upload: list[tuple[str, Path]] = []

    def queue(local_path: Path, rel_path: str) -> str:
        files_to_upload.append((rel_path, local_path))
        return rel_path

    full_score_asset: dict[str, str] = {
        "pdf": queue(full_pdf, full_pdf.name),
    }
    full_xml = output_dir / f"{stem}-full-score.musicxml"
    full_mxl = output_dir / f"{stem}-full-score.mxl"
    if full_xml.exists():
        full_score_asset["musicXml"] = queue(full_xml, full_xml.name)
    if full_mxl.exists():
        full_score_asset["mxl"] = queue(full_mxl, full_mxl.name)

    # Optional audio & MIDI
    audio_rel: str | None = None
    midi_rel: str | None = None
    mp3s = sorted(output_dir.glob("*.mp3"))
    if mp3s:
        audio_rel = queue(mp3s[0], mp3s[0].name)
    mids = sorted(output_dir.glob("*.mid"))
    if mids:
        midi_rel = queue(mids[0], mids[0].name)

    # Build lookup maps from score.json and compile-meta.json for clean part labels & transpositions
    score_parts_by_slug: dict[str, dict[str, Any]] = {}
    for p in score_json.get("parts", []):
        p_name = p.get("name") or p.get("id") or ""
        score_parts_by_slug[slugify(p_name)] = p

    meta_parts_by_slug: dict[str, dict[str, Any]] = {}
    for p in (compile_meta.get("files") or {}).get("parts", []):
        p_name = p.get("name") or p.get("partId") or ""
        meta_parts_by_slug[slugify(p_name)] = p

    parts_dir = output_dir / "parts"
    part_entries: list[dict[str, Any]] = []
    if parts_dir.is_dir():
        # Order parts by score.json order when available, then alphabetical fallback
        ordered_pdfs = sorted(parts_dir.glob("*.pdf"))
        score_order = [
            slugify(p.get("name") or p.get("id") or "")
            for p in score_json.get("parts", [])
        ]

        def part_sort_key(pdf_path: Path) -> tuple[int, str]:
            p_stem = pdf_path.stem
            p_slug = p_stem.removeprefix(f"{stem}-")
            if p_slug in score_order:
                return (score_order.index(p_slug), p_slug)
            return (999, p_slug)

        for part_pdf in sorted(ordered_pdfs, key=part_sort_key):
            p_stem = part_pdf.stem
            p_slug = p_stem.removeprefix(f"{stem}-")
            s_part = score_parts_by_slug.get(p_slug, {})
            m_part = meta_parts_by_slug.get(p_slug, {})

            inst_id = s_part.get("instrumentId")
            part_name = (
                s_part.get("name")
                or m_part.get("name")
                or p_slug.replace("-", " ").title()
            )
            transposition = (
                m_part.get("transposition")
                or (TRANSPOSITION_HINTS.get(inst_id) if inst_id else None)
                or "C"
            )
            part_id = s_part.get("id") or m_part.get("partId") or p_slug

            entry: dict[str, Any] = {
                "id": part_id,
                "name": part_name,
                "transposition": transposition,
                "pdf": queue(part_pdf, f"parts/{part_pdf.name}"),
            }
            if inst_id:
                entry["instrumentId"] = inst_id
            if s_part.get("role"):
                entry["role"] = s_part["role"]

            part_xml = parts_dir / f"{p_stem}.musicxml"
            part_mxl = parts_dir / f"{p_stem}.mxl"
            if part_xml.exists():
                entry["musicXml"] = queue(part_xml, f"parts/{part_xml.name}")
            if part_mxl.exists():
                entry["mxl"] = queue(part_mxl, f"parts/{part_mxl.name}")

            part_entries.append(entry)

    manifest: dict[str, Any] = {
        "id": slug,
        "title": title,
        "publishedAt": dt.datetime.now(dt.timezone.utc).isoformat(),
        "fullScore": full_score_asset,
        "parts": part_entries,
    }
    for key in (
        "subtitle",
        "composer",
        "arranger",
        "keySignature",
        "timeSignature",
        "tempoBpm",
        "tempoMarking",
        "difficulty",
    ):
        if score_json.get(key) is not None:
            manifest[key] = score_json[key]

    if compile_meta.get("totalDurationSec"):
        manifest["durationSec"] = compile_meta["totalDurationSec"]
    if audio_rel:
        manifest["audio"] = audio_rel
    if midi_rel:
        manifest["midi"] = midi_rel

    return manifest, files_to_upload


def rewrite_manifest_urls(
    manifest: dict[str, Any], url_map: dict[str, str]
) -> dict[str, Any]:
    out = json.loads(json.dumps(manifest))

    def map_ref(ref: str | None) -> str | None:
        if not ref:
            return ref
        return url_map.get(ref, ref)

    for k in ("pdf", "musicXml", "mxl"):
        if k in out["fullScore"]:
            out["fullScore"][k] = map_ref(out["fullScore"][k])
    if "audio" in out:
        out["audio"] = map_ref(out["audio"])
    if "midi" in out:
        out["midi"] = map_ref(out["midi"])
    for part in out.get("parts", []):
        for k in ("pdf", "musicXml", "mxl"):
            if k in part:
                part[k] = map_ref(part[k])
    return out


def publish_remote(
    base_url: str,
    token: str | None,
    manifest: dict[str, Any],
    files: list[tuple[str, Path]],
) -> dict[str, Any]:
    base = base_url.rstrip("/")
    headers: dict[str, str] = {}
    if token:
        headers["Authorization"] = f"Bearer {token}"

    slug = manifest["id"]
    url_map: dict[str, str] = {}
    cache_bust = str(int(dt.datetime.now(dt.timezone.utc).timestamp()))

    with httpx.Client(timeout=120.0) as client:
        for rel_path, local_path in files:
            content_type = (
                mimetypes.guess_type(local_path.name)[0]
                or "application/octet-stream"
            )
            with local_path.open("rb") as fh:
                resp = client.post(
                    f"{base}/api/publish/file",
                    headers=headers,
                    data={"slug": slug, "relPath": rel_path},
                    files={"file": (local_path.name, fh, content_type)},
                )
            if resp.status_code >= 400:
                raise RuntimeError(
                    f"Upload failed for {rel_path} (HTTP {resp.status_code}): {resp.text}"
                )
            payload = resp.json()
            raw_url = payload["url"]
            sep = "&" if "?" in raw_url else "?"
            url_map[rel_path] = f"{raw_url}{sep}v={cache_bust}"

        final_manifest = rewrite_manifest_urls(manifest, url_map)
        m_resp = client.post(
            f"{base}/api/publish/manifest",
            headers={**headers, "Content-Type": "application/json"},
            json=final_manifest,
        )
        if m_resp.status_code >= 400:
            raise RuntimeError(
                f"Manifest commit failed (HTTP {m_resp.status_code}): {m_resp.text}"
            )
        result = m_resp.json()

    viewer_url = f"{base}{result.get('viewerPath', f'/a/{slug}')}"
    return {
        "ok": True,
        "target": "remote",
        "mode": result.get("mode", "blob"),
        "id": slug,
        "title": manifest["title"],
        "partsCount": len(manifest["parts"]),
        "filesUploaded": len(files),
        "viewerUrl": viewer_url,
    }


def publish_local(
    library_dir: Path,
    manifest: dict[str, Any],
    files: list[tuple[str, Path]],
) -> dict[str, Any]:
    slug = manifest["id"]
    dest_root = library_dir / slug
    dest_root.mkdir(parents=True, exist_ok=True)

    url_map: dict[str, str] = {}
    for rel_path, local_path in files:
        dest = dest_root / rel_path
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(local_path, dest)
        url_map[rel_path] = f"/library/{slug}/{rel_path}"

    final_manifest = rewrite_manifest_urls(manifest, url_map)
    (dest_root / "manifest.json").write_text(
        json.dumps(final_manifest, indent=2), encoding="utf-8"
    )

    return {
        "ok": True,
        "target": "local",
        "id": slug,
        "title": manifest["title"],
        "partsCount": len(manifest["parts"]),
        "filesCopied": len(files),
        "directory": str(dest_root),
        "viewerPath": f"/a/{slug}",
    }


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Publish a FastArrange output folder to the Vercel + Blob web app or local library."
    )
    parser.add_argument("output_dir", help="Path to compiled & engraved arrangement folder")
    parser.add_argument("--slug", help="Override arrangement URL slug")
    parser.add_argument(
        "--url",
        default=os.environ.get("FASTARRANGE_WEB_URL", "").strip(),
        help="Base URL of deployed FastArrange Vercel app (or set FASTARRANGE_WEB_URL)",
    )
    parser.add_argument(
        "--token",
        default=os.environ.get("FASTARRANGE_PUBLISH_TOKEN", "").strip(),
        help="Publish secret token (or set FASTARRANGE_PUBLISH_TOKEN)",
    )
    parser.add_argument(
        "--local",
        action="store_true",
        help="Publish directly into local web/public/library/ instead of remote HTTP upload",
    )
    parser.add_argument(
        "--local-dir",
        default=str(DEFAULT_LOCAL_LIBRARY),
        help="Target directory for --local publishing",
    )
    args = parser.parse_args()

    out_dir = Path(args.output_dir).resolve()
    if not out_dir.is_dir():
        print(json.dumps({"error": f"Output directory not found: {out_dir}"}), file=sys.stderr)
        sys.exit(1)

    manifest, files = discover_bundle(out_dir, custom_slug=args.slug)

    if args.local or not args.url:
        if not args.local and not args.url:
            # Default to local library if web/ exists and no remote URL configured
            result = publish_local(Path(args.local_dir).resolve(), manifest, files)
        else:
            result = publish_local(Path(args.local_dir).resolve(), manifest, files)
    else:
        result = publish_remote(args.url, args.token or None, manifest, files)

    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
