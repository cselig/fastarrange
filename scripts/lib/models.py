from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field


DurationName = Literal[
    "dotted-whole",
    "whole",
    "dotted-half",
    "half",
    "dotted-quarter",
    "quarter",
    "dotted-eighth",
    "eighth",
    "sixteenth",
    "triplet-quarter",
    "triplet-eighth",
]


class NoteEventIR(BaseModel):
    pitches: list[str] = Field(
        default_factory=list,
        description="Concert pitch strings such as ['C4'] or ['C4', 'E4', 'G4']; empty list represents a rest.",
    )
    duration: DurationName = "quarter"
    tie: Literal["start", "continue", "stop"] | None = None
    articulation: Literal["staccato", "tenuto", "accent", "marcato", "fermata"] | None = None
    dynamic: Literal["ppp", "pp", "p", "mp", "mf", "f", "ff", "fff", "sfz"] | None = None
    lyric: str | None = None
    slur: Literal["start", "stop"] | None = None


class MeasureIR(BaseModel):
    number: int = Field(..., ge=1)
    rehearsalMark: str | None = None
    clef: Literal["treble", "alto", "tenor", "bass"] | None = None
    chordSymbols: list[str] = Field(default_factory=list)
    events: list[NoteEventIR] = Field(default_factory=list)
    bassEvents: list[NoteEventIR] | None = None


class PartIR(BaseModel):
    id: str
    instrumentId: str
    name: str
    role: str = "harmony"
    tablature: bool | None = Field(
        default=None,
        description="Render as TAB-only for supported fretted instruments (defaults to true for ukulele and guitars).",
    )
    measures: list[MeasureIR] = Field(default_factory=list)


class ScoreIR(BaseModel):
    title: str
    subtitle: str | None = None
    composer: str | None = None
    arranger: str = "FastArrange AI"
    keySignature: str = "C major"
    timeSignature: str = "4/4"
    tempoBpm: int = Field(default=100, ge=30, le=240)
    tempoMarking: str | None = None
    difficulty: Literal["beginner", "intermediate", "advanced"] = "intermediate"
    parts: list[PartIR] = Field(default_factory=list)


class ValidationIssue(BaseModel):
    severity: Literal["error", "warning", "autofix"]
    code: str
    partId: str
    measureNumber: int | None = None
    message: str


class PlaybackNote(BaseModel):
    partId: str
    partName: str
    instrumentId: str
    midi: int
    startSec: float
    durationSec: float
    velocity: float = 0.75
    measureNumber: int = 1


class CompiledPartOutput(BaseModel):
    partId: str
    name: str
    instrumentId: str
    transpositionLabel: str
    musicXml: str
    mxlBase64: str


class CompileRequest(BaseModel):
    score: ScoreIR
    autoFixRanges: bool = True
    autoFixRhythm: bool = True


class CompileResponse(BaseModel):
    valid: bool
    issues: list[ValidationIssue]
    fullScoreTransposedXml: str
    fullScoreConcertXml: str
    fullScoreTransposedMxlBase64: str
    fullScoreConcertMxlBase64: str
    midiBase64: str
    parts: list[CompiledPartOutput]
    playbackEvents: list[PlaybackNote]
    totalDurationSec: float


class CorpusSearchRequest(BaseModel):
    query: str
    limit: int = Field(default=8, ge=1, le=25)


class CorpusHit(BaseModel):
    id: str
    source: Literal["curated-public-domain", "music21-corpus"]
    title: str
    composer: str
    category: str
    format: str
    summary: str


class CorpusSearchResponse(BaseModel):
    hits: list[CorpusHit]


class AnalyzeRequest(BaseModel):
    corpusId: str | None = None
    remoteUrl: str | None = None
    fileBase64: str | None = None
    filename: str | None = None
    abcText: str | None = None
    maxMeasures: int = Field(default=48, ge=4, le=128)


class BlueprintMeasure(BaseModel):
    number: int
    chords: list[str]
    melody: list[NoteEventIR]
    bass: list[NoteEventIR]


class PartSummary(BaseModel):
    name: str
    instrument: str
    lowestPitch: str | None
    highestPitch: str | None
    noteCount: int


class MusicalBlueprint(BaseModel):
    sourceId: str
    title: str
    composer: str
    keySignature: str
    mode: str
    timeSignature: str
    tempoBpm: int
    totalMeasures: int
    analyzedMeasures: int
    parts: list[PartSummary]
    chordProgression: list[str]
    measures: list[BlueprintMeasure]
    notes: str = ""


class ConvertMsczRequest(BaseModel):
    musicXml: str
    filename: str = "arrangement"


class ConvertMsczResponse(BaseModel):
    available: bool
    msczBase64: str | None = None
    message: str
