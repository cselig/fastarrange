'use client';

import { useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Info,
  Loader2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { ArrangementPlan, ResearchDossier } from '@/lib/ai/schemas';
import type { ValidationIssue } from '@/lib/clients/music-engine';

export interface ProgressStep {
  stage: string;
  message: string;
  detail?: string;
  ts: number;
}

interface ResearchTracePanelProps {
  isGenerating: boolean;
  steps: ProgressStep[];
  dossier: ResearchDossier | null;
  plan: ArrangementPlan | null;
  issues: ValidationIssue[];
  repairPasses: number;
  elapsedMs: number | null;
}

export function ResearchTracePanel({
  isGenerating,
  steps,
  dossier,
  plan,
  issues,
  repairPasses,
  elapsedMs,
}: ResearchTracePanelProps) {
  const [expanded, setExpanded] = useState(true);

  if (!isGenerating && !dossier && steps.length === 0) return null;

  const provenanceMeta = dossier
    ? dossier.provenanceType === 'public-domain-symbolic'
      ? { label: 'Public-Domain Symbolic Source', cls: 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200' }
      : dossier.provenanceType === 'user-uploaded'
        ? { label: 'User-Uploaded Symbolic Score', cls: 'border-sky-400/35 bg-sky-500/15 text-sky-200' }
        : { label: 'Stylistic Reconstruction', cls: 'border-amber-400/35 bg-amber-500/15 text-amber-200' }
    : null;

  return (
    <div className="no-print rounded-2xl border border-white/10 bg-[#161b24] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {isGenerating ? (
            <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
          ) : (
            <BookOpen className="h-4 w-4 text-amber-400" />
          )}
          <h3 className="text-sm font-semibold text-white">
            {isGenerating ? 'Arranging in Progress...' : 'Research Dossier & Orchestration Plan'}
          </h3>
          {provenanceMeta && (
            <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${provenanceMeta.cls}`}>
              {provenanceMeta.label}
            </span>
          )}
          {elapsedMs !== null && !isGenerating && (
            <span className="text-xs text-slate-500">
              {(elapsedMs / 1000).toFixed(1)}s
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-slate-400 hover:bg-white/5 hover:text-white"
        >
          {expanded ? 'Hide details' : 'Show details'}
          {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
      </div>

      {expanded && (
        <div className="mt-3 space-y-4">
          {/* Live Pipeline Steps */}
          {steps.length > 0 && (
            <div className="space-y-1.5 border-l-2 border-amber-400/30 pl-3">
              {steps.map((step, i) => {
                const isLast = i === steps.length - 1;
                return (
                  <div key={`${step.ts}-${i}`} className="flex items-start gap-2 text-xs">
                    {isGenerating && isLast ? (
                      <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-amber-400" />
                    ) : (
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    )}
                    <div>
                      <span className="font-medium text-slate-200">{step.message}</span>
                      {step.detail && <span className="ml-1.5 text-slate-400">{step.detail}</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Research Dossier */}
          {dossier && (
            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-xl border border-white/10 bg-slate-950/60 p-3 text-xs">
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="font-semibold text-amber-300">Researched Source</span>
                  <span className="text-slate-400">
                    {dossier.originalKey} · {dossier.originalTimeSignature} · ♩={dossier.originalTempoBpm}
                  </span>
                </div>
                <p className="font-medium text-white">
                  {dossier.canonicalTitle}{' '}
                  <span className="font-normal text-slate-400">— {dossier.composer}</span>
                </p>
                <p className="mt-1.5 text-slate-300">{dossier.existingArrangementInsights}</p>
                <p className="mt-1.5 flex items-start gap-1.5 text-[11px] text-slate-400">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />
                  {dossier.copyrightNotice}
                </p>

                {dossier.sources.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {dossier.sources.map((src, idx) => (
                      <span
                        key={`${src.name}-${idx}`}
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] ${
                          src.usedForAnalysis
                            ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200'
                            : 'border-white/10 bg-white/5 text-slate-300'
                        }`}
                      >
                        <span>{src.name}</span>
                        {src.url && (
                          <a
                            href={src.url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-amber-300 hover:text-amber-200"
                          >
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Orchestration Plan */}
              {plan && (
                <div className="rounded-xl border border-white/10 bg-slate-950/60 p-3 text-xs">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 font-semibold text-amber-300">
                      <Sparkles className="h-3.5 w-3.5" />
                      Orchestration Plan
                    </span>
                    <span className="text-slate-400">
                      {plan.concertKey} · {plan.timeSignature} · {plan.totalMeasures} bars
                    </span>
                  </div>
                  <p className="text-slate-300">{plan.arrangerNotes}</p>
                  <div className="mt-2 space-y-1">
                    {plan.instrumentRoles.map((role) => (
                      <div key={role.partId} className="flex gap-2 text-[11px]">
                        <span className="w-28 shrink-0 font-semibold text-slate-200">
                          {role.instrumentName}
                        </span>
                        <span className="text-slate-400">
                          {role.primaryRole} — {role.idiomaticTechniques}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* music21 Validation & Transposition Audit */}
          {issues.length > 0 && (
            <div className="rounded-xl border border-white/10 bg-slate-950/50 p-3 text-xs">
              <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-slate-200">
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
                music21 Theory &amp; Transposition Audit
                {repairPasses > 0 && (
                  <span className="rounded bg-amber-400/15 px-1.5 py-0.5 text-[10px] text-amber-300">
                    {repairPasses} AI self-healing pass
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {issues.slice(0, 10).map((issue, idx) => (
                  <span
                    key={`${issue.code}-${idx}`}
                    className={`rounded-md px-2 py-0.5 text-[11px] ${
                      issue.severity === 'error'
                        ? 'bg-rose-500/15 text-rose-200'
                        : issue.code === 'TRANSPOSITION_APPLIED'
                          ? 'bg-sky-500/15 text-sky-200'
                          : 'bg-white/5 text-slate-300'
                    }`}
                  >
                    {issue.message}
                  </span>
                ))}
                {issues.length > 10 && (
                  <span className="px-2 py-0.5 text-[11px] text-slate-500">
                    +{issues.length - 10} more adjustments
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
