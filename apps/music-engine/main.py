from __future__ import annotations

import music21
from fastapi import FastAPI, HTTPException

from engine.analyzer import analyze_score
from engine.compiler import compile_score
from engine.corpus import search_corpus
from engine.models import (
    AnalyzeRequest,
    CompileRequest,
    CompileResponse,
    ConvertMsczRequest,
    ConvertMsczResponse,
    CorpusSearchRequest,
    CorpusSearchResponse,
    MusicalBlueprint,
)
from engine.musescore_cli import convert_musicxml_to_mscz, find_musescore_cli

app = FastAPI(title="FastArrange Music Engine", version="0.1.0")


@app.get("/health")
def health() -> dict[str, object]:
    return {
        "status": "ok",
        "music21Version": music21.__version__,
        "musescoreCliAvailable": find_musescore_cli() is not None,
    }


@app.post("/corpus/search", response_model=CorpusSearchResponse)
def corpus_search(req: CorpusSearchRequest) -> CorpusSearchResponse:
    return CorpusSearchResponse(hits=search_corpus(req.query, req.limit))


@app.post("/analyze", response_model=MusicalBlueprint)
def analyze(req: AnalyzeRequest) -> MusicalBlueprint:
    try:
        return analyze_score(req)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=422, detail=f"Score analysis failed: {exc}") from exc


@app.post("/compile", response_model=CompileResponse)
def compile_endpoint(req: CompileRequest) -> CompileResponse:
    try:
        return compile_score(req)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=422, detail=f"Score compilation failed: {exc}") from exc


@app.post("/convert/mscz", response_model=ConvertMsczResponse)
def convert_mscz(req: ConvertMsczRequest) -> ConvertMsczResponse:
    return convert_musicxml_to_mscz(req.musicXml, req.filename)
