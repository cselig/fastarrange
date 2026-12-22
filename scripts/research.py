#!/usr/bin/env python3
"""FastArrange research CLI: search public-domain symbolic scores & analyze into MusicalBlueprint JSON."""
from __future__ import annotations

import argparse
import base64
import json
import sys
from pathlib import Path
from urllib.parse import quote

import httpx

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from lib.analyzer import analyze_score  # noqa: E402
from lib.corpus import search_corpus  # noqa: E402
from lib.models import AnalyzeRequest  # noqa: E402

USER_AGENT = "FastArrange/1.0 (Antigravity Skill; public-domain music research)"


def _safe_get_json(client: httpx.Client, url: str) -> dict | None:
    try:
        r = client.get(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
        if r.status_code != 200:
            return None
        return r.json()
    except Exception:
        return None


def search_open_archives(query: str) -> dict[str, list[dict]]:
    results: dict[str, list[dict]] = {
        "cpdl": [],
        "thesession": [],
        "openscore": [],
        "musicbrainz": [],
    }
    with httpx.Client(timeout=6.0, follow_redirects=True) as client:
        # 1. CPDL ChoralWiki (carols, hymns, choral)
        cpdl = _safe_get_json(
            client,
            f"https://www.cpdl.org/wiki/api.php?action=query&list=search&srsearch={quote(query)}&srlimit=3&format=json",
        )
        for hit in (cpdl or {}).get("query", {}).get("search", [])[:3]:
            title = hit.get("title", "")
            page_url = f"https://www.cpdl.org/wiki/index.php/{quote(title.replace(' ', '_'))}"
            symbolic_url = None
            parsed = _safe_get_json(
                client,
                f"https://www.cpdl.org/wiki/api.php?action=parse&page={quote(title)}&prop=externallinks&format=json",
            )
            for link in (parsed or {}).get("parse", {}).get("externallinks", []):
                low = link.lower()
                if low.endswith((".mxl", ".musicxml", ".xml")):
                    symbolic_url = link
                    break
                if not symbolic_url and low.endswith((".mid", ".midi")):
                    symbolic_url = link
            results["cpdl"].append(
                {"title": title, "url": page_url, "symbolicUrl": symbolic_url}
            )

        # 2. TheSession.org (traditional/folk ABC)
        sess = _safe_get_json(
            client,
            f"https://thesession.org/tunes/search?q={quote(query)}&format=json",
        )
        for tune in (sess or {}).get("tunes", [])[:2]:
            results["thesession"].append(
                {
                    "id": tune.get("id"),
                    "title": tune.get("name"),
                    "type": tune.get("type"),
                    "url": tune.get("url"),
                }
            )

        # 3. MusicBrainz work metadata
        mb = _safe_get_json(
            client,
            f"https://musicbrainz.org/ws/2/work?query={quote(query)}&limit=3&fmt=json",
        )
        for w in (mb or {}).get("works", [])[:3]:
            composer = next(
                (
                    r.get("artist", {}).get("name")
                    for r in w.get("relations", [])
                    if r.get("type") == "composer" and r.get("artist")
                ),
                None,
            )
            results["musicbrainz"].append(
                {
                    "title": w.get("title"),
                    "composer": composer,
                    "type": w.get("type"),
                    "url": f"https://musicbrainz.org/work/{w.get('id')}",
                }
            )

    return results


def main() -> None:
    parser = argparse.ArgumentParser(description="FastArrange song research & symbolic score analyzer")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_search = sub.add_parser("search", help="Search built-in corpus and open public-domain archives")
    p_search.add_argument("query", help="Song title or composer keywords")
    p_search.add_argument("--limit", type=int, default=6)
    p_search.add_argument("--offline", action="store_true", help="Skip live online archive queries")

    p_analyze = sub.add_parser("analyze", help="Analyze a symbolic score into a compact MusicalBlueprint JSON")
    p_analyze.add_argument("--corpus", dest="corpus_id", help="Corpus ID from search (e.g. curated:silent-night or m21:...)")
    p_analyze.add_argument("--url", dest="remote_url", help="Public-domain symbolic score URL (.mxl, .musicxml, .mid)")
    p_analyze.add_argument("--file", dest="file_path", help="Local symbolic score path (.musicxml, .mxl, .mid, .abc, .krn)")
    p_analyze.add_argument("--max-measures", type=int, default=48)
    p_analyze.add_argument("--out", help="Optional path to write MusicalBlueprint JSON")

    args = parser.parse_args()

    if args.cmd == "search":
        corpus_hits = [h.model_dump() for h in search_corpus(args.query, limit=args.limit)]
        online = {} if args.offline else search_open_archives(args.query)
        payload = {"query": args.query, "corpusHits": corpus_hits, "onlineArchives": online}
        print(json.dumps(payload, indent=2))
        return

    if args.cmd == "analyze":
        req_kwargs: dict = {"maxMeasures": args.max_measures}
        if args.corpus_id:
            req_kwargs["corpusId"] = args.corpus_id
        elif args.remote_url:
            req_kwargs["remoteUrl"] = args.remote_url
        elif args.file_path:
            fp = Path(args.file_path)
            if not fp.exists():
                print(json.dumps({"error": f"File not found: {fp}"}), file=sys.stderr)
                sys.exit(1)
            req_kwargs["fileBase64"] = base64.b64encode(fp.read_bytes()).decode("ascii")
            req_kwargs["filename"] = fp.name
        else:
            print(json.dumps({"error": "Provide --corpus, --url, or --file"}), file=sys.stderr)
            sys.exit(1)

        blueprint = analyze_score(AnalyzeRequest(**req_kwargs))
        out_json = json.dumps(blueprint.model_dump(), indent=2)
        if args.out:
            Path(args.out).parent.mkdir(parents=True, exist_ok=True)
            Path(args.out).write_text(out_json, encoding="utf-8")
        print(out_json)


if __name__ == "__main__":
    main()
