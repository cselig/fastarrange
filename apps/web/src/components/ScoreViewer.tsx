'use client';

import { useState } from 'react';
import { Loader2, Printer, ZoomIn, ZoomOut } from 'lucide-react';
import type { CompiledPartOutput } from '@/lib/clients/music-engine';

export type ActiveScoreView =
  | { kind: 'full'; pitchMode: 'transposed' | 'concert' }
  | { kind: 'part'; partId: string };

interface ScoreViewerProps {
  title: string;
  fullScoreTransposedXml: string;
  fullScoreConcertXml: string;
  parts: CompiledPartOutput[];
  initialSvgs: string[];
  activeView: ActiveScoreView;
  onActiveViewChange: (view: ActiveScoreView) => void;
}

export function ScoreViewer({
  title,
  fullScoreTransposedXml,
  fullScoreConcertXml,
  parts,
  initialSvgs,
  activeView,
  onActiveViewChange,
}: ScoreViewerProps) {
  const [svgCache, setSvgCache] = useState<Record<string, string[]>>({
    'full:transposed': initialSvgs,
  });
  const [loadingView, setLoadingView] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [engraveError, setEngraveError] = useState<string | null>(null);

  const viewKey =
    activeView.kind === 'full' ? `full:${activeView.pitchMode}` : `part:${activeView.partId}`;
  const activeSvgs = svgCache[viewKey] ?? initialSvgs;

  const switchView = async (next: ActiveScoreView) => {
    onActiveViewChange(next);
    const key = next.kind === 'full' ? `full:${next.pitchMode}` : `part:${next.partId}`;
    if (svgCache[key]) return;

    const xml =
      next.kind === 'full'
        ? next.pitchMode === 'transposed'
          ? fullScoreTransposedXml
          : fullScoreConcertXml
        : parts.find((p) => p.partId === next.partId)?.musicXml;

    if (!xml) return;

    setLoadingView(true);
    setEngraveError(null);
    try {
      const res = await fetch('/api/engrave', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ musicXml: xml, mode: 'screen' }),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || 'Failed to engrave selected part');
      }
      const data = (await res.json()) as { svgs: string[] };
      setSvgCache((prev) => ({ ...prev, [key]: data.svgs }));
    } catch (err) {
      setEngraveError(err instanceof Error ? err.message : 'Engraving error');
    } finally {
      setLoadingView(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#161b24] p-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              void switchView({
                kind: 'full',
                pitchMode: activeView.kind === 'full' ? activeView.pitchMode : 'transposed',
              })
            }
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              activeView.kind === 'full'
                ? 'bg-amber-400 text-slate-950'
                : 'bg-white/5 text-slate-300 hover:bg-white/10'
            }`}
          >
            Full Score
          </button>
          {parts.map((part) => (
            <button
              key={part.partId}
              type="button"
              onClick={() => void switchView({ kind: 'part', partId: part.partId })}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                activeView.kind === 'part' && activeView.partId === part.partId
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-white/5 text-slate-300 hover:bg-white/10'
              }`}
            >
              {part.name}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {activeView.kind === 'full' && (
            <div className="inline-flex rounded-lg border border-white/10 bg-slate-900 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => void switchView({ kind: 'full', pitchMode: 'transposed' })}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  activeView.pitchMode === 'transposed'
                    ? 'bg-white/15 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Transposed
              </button>
              <button
                type="button"
                onClick={() => void switchView({ kind: 'full', pitchMode: 'concert' })}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  activeView.pitchMode === 'concert'
                    ? 'bg-white/15 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Concert Pitch
              </button>
            </div>
          )}

          <div className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-slate-900 px-1.5 py-1 text-xs text-slate-300">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(70, z - 10))}
              className="p-0.5 hover:text-white"
              aria-label="Zoom out"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="w-9 text-center font-mono text-[11px]">{zoom}%</span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(140, z + 10))}
              className="p-0.5 hover:text-white"
              aria-label="Zoom in"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            title="Print or Save PDF directly via browser"
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-white/10"
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </button>
        </div>
      </div>

      {engraveError && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
          {engraveError}
        </div>
      )}

      {/* Sheet Music Canvas */}
      <div className="relative overflow-x-auto rounded-2xl border border-white/10 bg-slate-900/70 p-4 sm:p-6">
        {loadingView && (
          <div className="absolute inset-0 z-10 flex items-center justify-center rounded-2xl bg-slate-950/60 backdrop-blur-xs">
            <div className="flex items-center gap-2 rounded-full border border-white/10 bg-slate-900 px-4 py-2 text-xs text-amber-200">
              <Loader2 className="h-4 w-4 animate-spin" />
              Engraving part with Verovio...
            </div>
          </div>
        )}

        <div
          className="mx-auto space-y-6 transition-all"
          style={{ maxWidth: `${Math.round(8.4 * zoom)}px` }}
          aria-label={`Sheet music preview for ${title}`}
        >
          {activeSvgs.map((svg, idx) => (
            <div
              key={`${viewKey}-page-${idx + 1}`}
              className="print-score-page score-svg-container overflow-hidden rounded-lg bg-white p-3 shadow-2xl ring-1 ring-black/10 sm:p-5"
              dangerouslySetInnerHTML={{ __html: svg }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
