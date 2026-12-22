import type { ScoreIR } from '@/lib/ai/schemas';

export interface EngineHealth {
  status: string;
  music21Version: string;
  musescoreCliAvailable: boolean;
}

export interface CorpusHit {
  id: string;
  source: 'curated-public-domain' | 'music21-corpus';
  title: string;
  composer: string;
  category: string;
  format: string;
  summary: string;
}

export interface MusicalBlueprint {
  sourceId: string;
  title: string;
  composer: string;
  keySignature: string;
  mode: string;
  timeSignature: string;
  tempoBpm: number;
  totalMeasures: number;
  analyzedMeasures: number;
  parts: {
    name: string;
    instrument: string;
    lowestPitch: string | null;
    highestPitch: string | null;
    noteCount: number;
  }[];
  chordProgression: string[];
  measures: {
    number: number;
    chords: string[];
    melody: { pitches: string[]; duration: string; tie?: string | null }[];
    bass: { pitches: string[]; duration: string; tie?: string | null }[];
  }[];
  notes: string;
}

export interface ValidationIssue {
  severity: 'error' | 'warning' | 'autofix';
  code: string;
  partId: string;
  measureNumber?: number | null;
  message: string;
}

export interface PlaybackNote {
  partId: string;
  partName: string;
  instrumentId: string;
  midi: number;
  startSec: number;
  durationSec: number;
  velocity: number;
  measureNumber: number;
}

export interface CompiledPartOutput {
  partId: string;
  name: string;
  instrumentId: string;
  transpositionLabel: string;
  musicXml: string;
  mxlBase64: string;
}

export interface CompileResult {
  valid: boolean;
  issues: ValidationIssue[];
  fullScoreTransposedXml: string;
  fullScoreConcertXml: string;
  fullScoreTransposedMxlBase64: string;
  fullScoreConcertMxlBase64: string;
  midiBase64: string;
  parts: CompiledPartOutput[];
  playbackEvents: PlaybackNote[];
  totalDurationSec: number;
}

export interface ConvertMsczResult {
  available: boolean;
  msczBase64: string | null;
  message: string;
}

function getEngineBaseUrl(): string {
  return process.env.MUSIC_ENGINE_INTERNAL_URL || 'http://127.0.0.1:8000';
}

async function engineFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const url = new URL(path, getEngineBaseUrl());
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    cache: 'no-store',
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Music engine ${path} failed (${res.status}): ${text.slice(0, 300)}`);
  }
  return (await res.json()) as T;
}

export async function getEngineHealth(): Promise<EngineHealth> {
  return engineFetch<EngineHealth>('/health', { method: 'GET' });
}

export async function searchBuiltInCorpus(query: string, limit = 8): Promise<CorpusHit[]> {
  const res = await engineFetch<{ hits: CorpusHit[] }>('/corpus/search', {
    method: 'POST',
    body: JSON.stringify({ query, limit }),
  });
  return res.hits;
}

export async function analyzeSymbolicScore(params: {
  corpusId?: string;
  remoteUrl?: string;
  fileBase64?: string;
  filename?: string;
  abcText?: string;
  maxMeasures?: number;
}): Promise<MusicalBlueprint> {
  return engineFetch<MusicalBlueprint>('/analyze', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function compileScoreIR(params: {
  score: ScoreIR;
  autoFixRanges?: boolean;
  autoFixRhythm?: boolean;
}): Promise<CompileResult> {
  return engineFetch<CompileResult>('/compile', {
    method: 'POST',
    body: JSON.stringify({
      score: params.score,
      autoFixRanges: params.autoFixRanges ?? true,
      autoFixRhythm: params.autoFixRhythm ?? true,
    }),
  });
}

export async function convertToMscz(musicXml: string, filename: string): Promise<ConvertMsczResult> {
  return engineFetch<ConvertMsczResult>('/convert/mscz', {
    method: 'POST',
    body: JSON.stringify({ musicXml, filename }),
  });
}
