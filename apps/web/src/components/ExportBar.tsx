'use client';

import { useState } from 'react';
import {
  Archive,
  Download,
  FileAudio,
  FileCode2,
  FileMusic,
  FileText,
  Loader2,
} from 'lucide-react';
import type { CompileResult } from '@/lib/clients/music-engine';
import type { ActiveScoreView } from './ScoreViewer';

interface ExportBarProps {
  title: string;
  composer?: string;
  compiled: CompileResult;
  activeView: ActiveScoreView;
  musescoreCliAvailable: boolean;
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function base64ToBlob(b64: string, mime: string): Blob {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

function slug(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'arrangement'
  );
}

export function ExportBar({
  title,
  composer,
  compiled,
  activeView,
  musescoreCliAvailable,
}: ExportBarProps) {
  const [busy, setBusy] = useState<string | null>(null);
  const [exportMsg, setExportMsg] = useState<string | null>(null);

  const activeXmlAndName = (() => {
    if (activeView.kind === 'part') {
      const part = compiled.parts.find((p) => p.partId === activeView.partId);
      if (part) {
        return {
          xml: part.musicXml,
          mxlB64: part.mxlBase64,
          label: part.name,
          fileStem: `${slug(title)}-${slug(part.name)}`,
        };
      }
    }
    const isConcert = activeView.kind === 'full' && activeView.pitchMode === 'concert';
    return {
      xml: isConcert ? compiled.fullScoreConcertXml : compiled.fullScoreTransposedXml,
      mxlB64: isConcert
        ? compiled.fullScoreConcertMxlBase64
        : compiled.fullScoreTransposedMxlBase64,
      label: isConcert ? 'Full Score (Concert)' : 'Full Score',
      fileStem: `${slug(title)}-${isConcert ? 'concert-score' : 'full-score'}`,
    };
  })();

  const downloadPdf = async () => {
    setBusy('pdf');
    setExportMsg(null);
    try {
      const res = await fetch('/api/export/pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          musicXml: activeXmlAndName.xml,
          title: `${title} — ${activeXmlAndName.label}`,
          composer,
          filename: activeXmlAndName.fileStem,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'PDF export failed');
      }
      const blob = await res.blob();
      triggerBlobDownload(blob, `${activeXmlAndName.fileStem}.pdf`);
    } catch (err) {
      setExportMsg(err instanceof Error ? err.message : 'PDF export error');
    } finally {
      setBusy(null);
    }
  };

  const downloadCompleteBundle = async () => {
    setBusy('bundle');
    setExportMsg(null);
    try {
      const res = await fetch('/api/export/bundle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          composer,
          fullScoreTransposedXml: compiled.fullScoreTransposedXml,
          fullScoreConcertXml: compiled.fullScoreConcertXml,
          fullScoreTransposedMxlBase64: compiled.fullScoreTransposedMxlBase64,
          midiBase64: compiled.midiBase64,
          parts: compiled.parts.map((p) => ({
            partId: p.partId,
            name: p.name,
            musicXml: p.musicXml,
            mxlBase64: p.mxlBase64,
          })),
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'ZIP bundle export failed');
      }
      const blob = await res.blob();
      triggerBlobDownload(blob, `${slug(title)}-complete-pack.zip`);
    } catch (err) {
      setExportMsg(err instanceof Error ? err.message : 'Bundle export error');
    } finally {
      setBusy(null);
    }
  };

  const downloadMxl = () => {
    const blob = base64ToBlob(
      activeXmlAndName.mxlB64,
      'application/vnd.recordare.musicxml'
    );
    triggerBlobDownload(blob, `${activeXmlAndName.fileStem}.mxl`);
  };

  const downloadMusicXml = () => {
    const blob = new Blob([activeXmlAndName.xml], {
      type: 'application/vnd.recordare.musicxml+xml',
    });
    triggerBlobDownload(blob, `${activeXmlAndName.fileStem}.musicxml`);
  };

  const downloadMidi = () => {
    const blob = base64ToBlob(compiled.midiBase64, 'audio/midi');
    triggerBlobDownload(blob, `${slug(title)}.mid`);
  };

  const downloadMscz = async () => {
    setBusy('mscz');
    setExportMsg(null);
    try {
      const res = await fetch('/api/export/mscz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          musicXml: activeXmlAndName.xml,
          filename: activeXmlAndName.fileStem,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setExportMsg(body.message || body.error || 'Native .mscz CLI unavailable; use .mxl in MuseScore.');
        return;
      }
      const blob = await res.blob();
      triggerBlobDownload(blob, `${activeXmlAndName.fileStem}.mscz`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="no-print space-y-2 rounded-xl border border-amber-400/20 bg-[#161b24] p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-amber-300">
          Export Sheet Music ({activeXmlAndName.label})
        </span>
        <span className="text-[11px] text-slate-400">
          .mxl &amp; .musicxml open natively in MuseScore 3 &amp; 4, Dorico, Sibelius, and Finale
        </span>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void downloadPdf()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3.5 py-2 text-xs font-semibold text-slate-950 shadow transition hover:bg-amber-300 disabled:opacity-60"
        >
          {busy === 'pdf' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
          Download PDF
        </button>

        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void downloadCompleteBundle()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-400/10 px-3.5 py-2 text-xs font-semibold text-amber-200 transition hover:bg-amber-400/20 disabled:opacity-60"
        >
          {busy === 'bundle' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Archive className="h-3.5 w-3.5" />}
          All PDFs + Parts (ZIP)
        </button>

        <button
          type="button"
          onClick={downloadMxl}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium text-slate-100 transition hover:bg-white/10"
        >
          <FileMusic className="h-3.5 w-3.5 text-sky-400" />
          MuseScore / MusicXML (.mxl)
        </button>

        <button
          type="button"
          onClick={downloadMusicXml}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/10"
        >
          <FileCode2 className="h-3.5 w-3.5 text-slate-400" />
          .musicxml
        </button>

        <button
          type="button"
          onClick={downloadMidi}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/10"
        >
          <FileAudio className="h-3.5 w-3.5 text-emerald-400" />
          MIDI (.mid)
        </button>

        {musescoreCliAvailable && (
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void downloadMscz()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/35 bg-sky-500/10 px-3 py-2 text-xs font-medium text-sky-200 transition hover:bg-sky-500/20 disabled:opacity-60"
          >
            {busy === 'mscz' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
            Native MuseScore (.mscz)
          </button>
        )}
      </div>

      {exportMsg && (
        <p className="text-xs text-amber-200/90">{exportMsg}</p>
      )}
    </div>
  );
}
