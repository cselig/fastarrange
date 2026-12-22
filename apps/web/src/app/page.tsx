'use client';

import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Music,
  Sparkles,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { EnsemblePicker } from '@/components/EnsemblePicker';
import { ExportBar } from '@/components/ExportBar';
import { MidiPlayer } from '@/components/MidiPlayer';
import { ResearchTracePanel, type ProgressStep } from '@/components/ResearchTracePanel';
import { ScoreViewer, type ActiveScoreView } from '@/components/ScoreViewer';
import type { ArrangementPlan, ResearchDossier, TargetInstrument } from '@/lib/ai/schemas';
import type { CompileResult } from '@/lib/clients/music-engine';
import type { ModelOption } from '@/lib/ai/provider';

interface SystemStatus {
  provider: {
    gatewayConfigured: boolean;
    googleConfigured: boolean;
    anthropicConfigured: boolean;
    openaiConfigured: boolean;
    defaultModel: string;
    availableModels: ModelOption[];
  };
  engine: {
    online: boolean;
    music21Version?: string;
    musescoreCliAvailable?: boolean;
    error?: string;
  };
}

interface CompletedArrangement {
  elapsedMs: number;
  dossier: ResearchDossier;
  plan: ArrangementPlan;
  repairPasses: number;
  compiled: CompileResult;
  initialSvgs: string[];
  verovioVersion: string;
}

const EXAMPLE_SONGS = [
  'Silent Night',
  'Canon in D',
  'Jingle Bells',
  'Greensleeves',
  'Ode to Joy',
  'Joy to the World',
  'Amazing Grace',
  'Für Elise',
];

const INITIAL_ENSEMBLE: TargetInstrument[] = [
  { id: 'violin-1', instrumentId: 'violin', name: 'Violin' },
  { id: 'clarinet-bb-1', instrumentId: 'clarinet-bb', name: 'B♭ Clarinet' },
  { id: 'cello-1', instrumentId: 'cello', name: 'Cello' },
];

export default function StudioPage() {
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [songQuery, setSongQuery] = useState('Silent Night');
  const [instruments, setInstruments] = useState<TargetInstrument[]>(INITIAL_ENSEMBLE);
  const [style, setStyle] = useState<'classical' | 'chamber' | 'holiday-choral' | 'jazz-swing' | 'pop-acoustic' | 'cinematic'>('chamber');
  const [difficulty, setDifficulty] = useState<'beginner' | 'intermediate' | 'advanced'>('intermediate');
  const [targetKey, setTargetKey] = useState('');
  const [targetMeasures, setTargetMeasures] = useState(16);
  const [selectedModel, setSelectedModel] = useState('');
  const [arrangementNotes, setArrangementNotes] = useState('');
  const [uploadedFile, setUploadedFile] = useState<{ filename: string; base64: string } | null>(null);

  const [isGenerating, setIsGenerating] = useState(false);
  const [steps, setSteps] = useState<ProgressStep[]>([]);
  const [liveDossier, setLiveDossier] = useState<ResearchDossier | null>(null);
  const [result, setResult] = useState<CompletedArrangement | null>(null);
  const [activeView, setActiveView] = useState<ActiveScoreView>({ kind: 'full', pitchMode: 'transposed' });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/status')
      .then((r) => r.json())
      .then((data: SystemStatus) => {
        setStatus(data);
        setSelectedModel(data.provider.defaultModel);
      })
      .catch(() => undefined);
  }, []);

  const hasAnyAiKey =
    status == null
      ? true
      : status.provider.gatewayConfigured ||
        status.provider.googleConfigured ||
        status.provider.anthropicConfigured ||
        status.provider.openaiConfigured;

  const handleFileUpload = async (file: File | null) => {
    if (!file) return;
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i += 1) {
      binary += String.fromCharCode(bytes[i]);
    }
    setUploadedFile({ filename: file.name, base64: btoa(binary) });
    if (!songQuery.trim()) {
      setSongQuery(file.name.replace(/\.[^.]+$/, ''));
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!songQuery.trim() || instruments.length === 0) return;

    setIsGenerating(true);
    setErrorMsg(null);
    setResult(null);
    setLiveDossier(null);
    setSteps([]);
    setActiveView({ kind: 'full', pitchMode: 'transposed' });

    try {
      const res = await fetch('/api/arrange', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          songQuery: songQuery.trim(),
          instruments,
          style,
          difficulty,
          targetKey: targetKey.trim() || undefined,
          targetMeasures,
          model: selectedModel || undefined,
          arrangementNotes: arrangementNotes.trim() || undefined,
          uploadedFile: uploadedFile || undefined,
        }),
      });

      if (!res.ok || !res.body) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || `Request failed (${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split('\n\n');
        buffer = frames.pop() ?? '';

        for (const frame of frames) {
          const lines = frame.split('\n');
          let eventType = 'message';
          let dataStr = '';
          for (const line of lines) {
            if (line.startsWith('event:')) eventType = line.slice(6).trim();
            if (line.startsWith('data:')) dataStr += line.slice(5).trim();
          }
          if (!dataStr) continue;
          const payload = JSON.parse(dataStr);

          if (eventType === 'progress') {
            setSteps((prev) => [...prev, { ...payload, ts: Date.now() }]);
          } else if (eventType === 'research') {
            setLiveDossier(payload.dossier);
          } else if (eventType === 'complete') {
            setResult(payload as CompletedArrangement);
          } else if (eventType === 'error') {
            throw new Error(payload.message || 'Arrangement generation failed');
          }
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unexpected error generating arrangement');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0e1117] text-slate-100">
      {/* Studio Header */}
      <header className="no-print border-b border-white/10 bg-[#12161f]/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-400/15 ring-1 ring-amber-400/40">
              <Music className="h-5 w-5 text-amber-400" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-white">FastArrange</h1>
              <p className="text-xs text-slate-400">
                AI-Powered Sheet Music Arranger · PDF &amp; MuseScore Export
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 ${
                status?.engine.online
                  ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200'
                  : 'border-rose-400/30 bg-rose-500/10 text-rose-200'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  status?.engine.online ? 'bg-emerald-400' : 'bg-rose-400'
                }`}
              />
              {status?.engine.online
                ? `music21 v${status.engine.music21Version}`
                : 'Python engine offline'}
            </span>

            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 ${
                hasAnyAiKey
                  ? 'border-amber-400/30 bg-amber-400/10 text-amber-200'
                  : 'border-rose-400/30 bg-rose-500/10 text-rose-200'
              }`}
            >
              {hasAnyAiKey ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-amber-400" />
                  {status?.provider.gatewayConfigured
                    ? 'AI Gateway'
                    : status?.provider.googleConfigured
                      ? 'Gemini AI Studio'
                      : 'AI Key Ready'}
                </>
              ) : (
                <>
                  <AlertCircle className="h-3.5 w-3.5 text-rose-400" />
                  Set GOOGLE_GENERATIVE_AI_API_KEY
                </>
              )}
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {!hasAnyAiKey && (
          <div className="no-print mb-5 flex items-start gap-3 rounded-xl border border-amber-400/35 bg-amber-400/10 p-3.5 text-xs text-amber-100">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
            <div>
              <strong>Add your Gemini AI Studio key to generate arrangements:</strong> Create{' '}
              <code className="rounded bg-black/40 px-1.5 py-0.5 text-amber-200">
                apps/web/.env.local
              </code>{' '}
              with <code className="rounded bg-black/40 px-1.5 py-0.5 text-amber-200">GOOGLE_GENERATIVE_AI_API_KEY=your_key</code>{' '}
              (or <code className="rounded bg-black/40 px-1.5 py-0.5 text-amber-200">AI_GATEWAY_API_KEY</code>) and restart the dev server.
            </div>
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left Studio Commission Panel */}
          <form
            onSubmit={handleGenerate}
            className="no-print space-y-5 rounded-2xl border border-white/10 bg-[#161b24] p-5 lg:col-span-5 xl:col-span-4"
          >
            {/* Song Input */}
            <div>
              <label htmlFor="songQuery" className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-300">
                Song or Piece
              </label>
              <input
                id="songQuery"
                type="text"
                required
                value={songQuery}
                onChange={(e) => setSongQuery(e.target.value)}
                placeholder="e.g. Silent Night, Canon in D, Greensleeves..."
                className="w-full rounded-xl border border-white/15 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-amber-400/70 focus:outline-none"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {EXAMPLE_SONGS.map((title) => (
                  <button
                    key={title}
                    type="button"
                    disabled={isGenerating}
                    onClick={() => {
                      setSongQuery(title);
                      setUploadedFile(null);
                    }}
                    className="rounded-md bg-white/[0.04] px-2 py-0.5 text-[11px] text-slate-300 transition hover:bg-amber-400/15 hover:text-amber-200"
                  >
                    {title}
                  </button>
                ))}
              </div>
            </div>

            {/* Optional Source Upload */}
            <div className="rounded-xl border border-dashed border-white/15 bg-slate-950/40 p-3">
              {uploadedFile ? (
                <div className="flex items-center justify-between text-xs">
                  <span className="truncate font-medium text-sky-300">
                    Uploaded: {uploadedFile.filename}
                  </span>
                  <button
                    type="button"
                    onClick={() => setUploadedFile(null)}
                    className="text-slate-400 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <label className="flex cursor-pointer items-center justify-between gap-2 text-xs text-slate-400 hover:text-slate-200">
                  <span className="flex items-center gap-2">
                    <Upload className="h-3.5 w-3.5 text-amber-400" />
                    Optional: upload MIDI, MusicXML, or ABC to re-arrange
                  </span>
                  <input
                    type="file"
                    accept=".mid,.midi,.xml,.musicxml,.mxl,.abc"
                    className="hidden"
                    onChange={(e) => void handleFileUpload(e.target.files?.[0] ?? null)}
                  />
                </label>
              )}
            </div>

            {/* Ensemble Picker */}
            <EnsemblePicker
              selected={instruments}
              onChange={setInstruments}
              disabled={isGenerating}
            />

            {/* Arrangement Controls */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Style
                </label>
                <select
                  value={style}
                  onChange={(e) => setStyle(e.target.value as typeof style)}
                  className="w-full rounded-lg border border-white/10 bg-slate-950 px-2.5 py-2 text-xs text-slate-100 focus:border-amber-400/60 focus:outline-none"
                >
                  <option value="chamber">Chamber / Intimate</option>
                  <option value="classical">Classical / Baroque</option>
                  <option value="holiday-choral">Holiday / Choral</option>
                  <option value="jazz-swing">Jazz / Swing</option>
                  <option value="pop-acoustic">Pop / Acoustic</option>
                  <option value="cinematic">Cinematic / Lush</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Difficulty
                </label>
                <select
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as typeof difficulty)}
                  className="w-full rounded-lg border border-white/10 bg-slate-950 px-2.5 py-2 text-xs text-slate-100 focus:border-amber-400/60 focus:outline-none"
                >
                  <option value="beginner">Beginner (Easy Ranges)</option>
                  <option value="intermediate">Intermediate</option>
                  <option value="advanced">Advanced / Concert</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Length
                </label>
                <select
                  value={targetMeasures}
                  onChange={(e) => setTargetMeasures(Number(e.target.value))}
                  className="w-full rounded-lg border border-white/10 bg-slate-950 px-2.5 py-2 text-xs text-slate-100 focus:border-amber-400/60 focus:outline-none"
                >
                  <option value={12}>Compact (~12 bars)</option>
                  <option value={16}>Standard (~16 bars)</option>
                  <option value={24}>Extended (~24 bars)</option>
                  <option value={32}>Full (~32 bars)</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Concert Key
                </label>
                <input
                  type="text"
                  value={targetKey}
                  onChange={(e) => setTargetKey(e.target.value)}
                  placeholder="Auto (ensemble-friendly)"
                  className="w-full rounded-lg border border-white/10 bg-slate-950 px-2.5 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-400/60 focus:outline-none"
                />
              </div>
            </div>

            {/* Model + Custom Instructions */}
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  AI Model
                </label>
                <select
                  value={selectedModel}
                  onChange={(e) => setSelectedModel(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-slate-950 px-2.5 py-2 text-xs text-slate-100 focus:border-amber-400/60 focus:outline-none"
                >
                  {(status?.provider.availableModels ?? []).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label} ({m.id})
                    </option>
                  ))}
                  {(!status || status.provider.availableModels.length === 0) && (
                    <option value="google/gemini-3.5-flash">Gemini 3.5 Flash (google/gemini-3.5-flash)</option>
                  )}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Arranger Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  value={arrangementNotes}
                  onChange={(e) => setArrangementNotes(e.target.value)}
                  placeholder="e.g. Give the cello the melody in the second half; gentle pizzicato intro..."
                  className="w-full rounded-lg border border-white/10 bg-slate-950 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-400/60 focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isGenerating || instruments.length === 0 || !songQuery.trim()}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-3 text-sm font-bold text-slate-950 shadow-lg shadow-amber-500/15 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Researching &amp; Arranging...
                </>
              ) : (
                <>
                  <Wand2 className="h-4 w-4" />
                  Generate Arrangement
                </>
              )}
            </button>
          </form>

          {/* Right Workspace: Trace, Playback, Exports & Interactive Engraved Score */}
          <div className="space-y-4 lg:col-span-7 xl:col-span-8">
            {errorMsg && (
              <div className="no-print flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                <div>{errorMsg}</div>
              </div>
            )}

            <ResearchTracePanel
              isGenerating={isGenerating}
              steps={steps}
              dossier={result?.dossier ?? liveDossier}
              plan={result?.plan ?? null}
              issues={result?.compiled.issues ?? []}
              repairPasses={result?.repairPasses ?? 0}
              elapsedMs={result?.elapsedMs ?? null}
            />

            {result ? (
              <>
                <ExportBar
                  title={result.dossier.canonicalTitle}
                  composer={result.dossier.composer}
                  compiled={result.compiled}
                  activeView={activeView}
                  musescoreCliAvailable={Boolean(status?.engine.musescoreCliAvailable)}
                />

                <MidiPlayer
                  events={result.compiled.playbackEvents}
                  totalDurationSec={result.compiled.totalDurationSec}
                  parts={result.compiled.parts.map((p) => ({
                    partId: p.partId,
                    name: p.name,
                    instrumentId: p.instrumentId,
                  }))}
                  tempoBpm={result.plan.tempoBpm}
                />

                <ScoreViewer
                  title={result.dossier.canonicalTitle}
                  fullScoreTransposedXml={result.compiled.fullScoreTransposedXml}
                  fullScoreConcertXml={result.compiled.fullScoreConcertXml}
                  parts={result.compiled.parts}
                  initialSvgs={result.initialSvgs}
                  activeView={activeView}
                  onActiveViewChange={setActiveView}
                />
              </>
            ) : !isGenerating ? (
              <div className="no-print flex min-h-[460px] flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-[#161b24]/50 p-10 text-center">
                <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-400/10 ring-1 ring-amber-400/30">
                  <Sparkles className="h-7 w-7 text-amber-400" />
                </div>
                <h2 className="text-lg font-semibold text-white">
                  Ready to Arrange Any Ensemble
                </h2>
                <p className="mt-2 max-w-md text-sm text-slate-400">
                  Enter a classical piece, Christmas carol, folk tune, or song title and pick your exact instruments. FastArrange researches open symbolic scores, orchestrates idiomatic parts, applies automatic B♭/F/E♭ transpositions in <code className="text-amber-300">music21</code>, and engraves vector PDFs + MuseScore files.
                </p>
              </div>
            ) : null}
          </div>
        </div>
      </main>
    </div>
  );
}
