'use client';

import { useMemo, useState } from 'react';
import { Plus, Search, Sparkles, X } from 'lucide-react';
import type { TargetInstrument } from '@/lib/ai/schemas';
import {
  ENSEMBLE_PRESETS,
  FAMILY_LABELS,
  INSTRUMENT_MAP,
  INSTRUMENTS,
  type InstrumentFamily,
} from '@/lib/music/instruments';

interface EnsemblePickerProps {
  selected: TargetInstrument[];
  onChange: (next: TargetInstrument[]) => void;
  disabled?: boolean;
}

const FAMILIES: InstrumentFamily[] = [
  'strings',
  'woodwinds',
  'brass',
  'keyboards',
  'plucked',
  'voices',
  'percussion',
];

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];

function relabelDuplicates(items: TargetInstrument[]): TargetInstrument[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    counts.set(item.instrumentId, (counts.get(item.instrumentId) ?? 0) + 1);
  }
  const seen = new Map<string, number>();
  return items.map((item) => {
    const def = INSTRUMENT_MAP.get(item.instrumentId);
    const baseName = def?.name ?? item.name;
    const total = counts.get(item.instrumentId) ?? 1;
    const idx = (seen.get(item.instrumentId) ?? 0) + 1;
    seen.set(item.instrumentId, idx);
    return {
      ...item,
      id: `${item.instrumentId}-${idx}`,
      name: total > 1 ? `${baseName} ${ROMAN[idx - 1] ?? idx}` : baseName,
    };
  });
}

export function EnsemblePicker({ selected, onChange, disabled }: EnsemblePickerProps) {
  const [activeFamily, setActiveFamily] = useState<InstrumentFamily>('strings');
  const [query, setQuery] = useState('');

  const filteredInstruments = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q) {
      return INSTRUMENTS.filter(
        (inst) =>
          inst.name.toLowerCase().includes(q) ||
          inst.family.toLowerCase().includes(q) ||
          inst.transpositionLabel.toLowerCase().includes(q)
      );
    }
    return INSTRUMENTS.filter((inst) => inst.family === activeFamily);
  }, [activeFamily, query]);

  const addInstrument = (instrumentId: string) => {
    if (disabled || selected.length >= 8) return;
    const def = INSTRUMENT_MAP.get(instrumentId);
    if (!def) return;
    const next = relabelDuplicates([
      ...selected,
      { id: `${instrumentId}-${Date.now()}`, instrumentId, name: def.name },
    ]);
    onChange(next);
  };

  const removeInstrument = (id: string) => {
    if (disabled) return;
    onChange(relabelDuplicates(selected.filter((i) => i.id !== id)));
  };

  const applyPreset = (presetId: string) => {
    if (disabled) return;
    const preset = ENSEMBLE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const next = relabelDuplicates(
      preset.instruments.map((p, idx) => ({
        id: `${p.instrumentId}-${idx + 1}`,
        instrumentId: p.instrumentId,
        name: p.customName || INSTRUMENT_MAP.get(p.instrumentId)?.name || p.instrumentId,
      }))
    );
    onChange(next);
  };

  return (
    <div className="space-y-4">
      {/* Quick Presets */}
      <div>
        <div className="mb-2 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-slate-400">
          <Sparkles className="h-3.5 w-3.5 text-amber-400" />
          Ensemble Presets
        </div>
        <div className="flex flex-wrap gap-1.5">
          {ENSEMBLE_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              disabled={disabled}
              onClick={() => applyPreset(preset.id)}
              title={preset.description}
              className="rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-xs text-slate-200 transition hover:border-amber-400/50 hover:bg-amber-400/10 disabled:opacity-50"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* Selected Ensemble Roster */}
      <div className="rounded-xl border border-amber-400/20 bg-amber-400/[0.04] p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-amber-300">
            Selected Ensemble ({selected.length}/8)
          </span>
          {selected.length > 0 && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => onChange([])}
              className="text-xs text-slate-400 hover:text-rose-300 disabled:opacity-50"
            >
              Clear all
            </button>
          )}
        </div>
        {selected.length === 0 ? (
          <p className="text-xs text-slate-400">
            Pick a preset above or add 1–8 instruments below (you can add multiples like Violin I + II).
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {selected.map((inst) => {
              const def = INSTRUMENT_MAP.get(inst.instrumentId);
              return (
                <span
                  key={inst.id}
                  className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-slate-900/90 px-3 py-1 text-xs font-medium text-amber-100"
                >
                  <span>{inst.name}</span>
                  {def && def.transpositionLabel !== 'in C (Concert)' && (
                    <span className="rounded bg-amber-400/15 px-1.5 py-0.5 text-[10px] text-amber-300">
                      {def.transpositionLabel}
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => removeInstrument(inst.id)}
                    className="ml-0.5 rounded-full p-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
                    aria-label={`Remove ${inst.name}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              );
            })}
          </div>
        )}
      </div>

      {/* Instrument Browser */}
      <div className="rounded-xl border border-white/10 bg-slate-950/60 p-3">
        <div className="relative mb-2.5">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter 37 instruments (e.g. clarinet, horn, cello, harp)..."
            className="w-full rounded-lg border border-white/10 bg-slate-900 py-1.5 pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-400/60 focus:outline-none"
          />
        </div>

        {!query.trim() && (
          <div className="mb-2.5 flex flex-wrap gap-1">
            {FAMILIES.map((fam) => (
              <button
                key={fam}
                type="button"
                onClick={() => setActiveFamily(fam)}
                className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                  activeFamily === fam
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-white/[0.04] text-slate-300 hover:bg-white/10'
                }`}
              >
                {FAMILY_LABELS[fam]}
              </button>
            ))}
          </div>
        )}

        <div className="grid max-h-44 grid-cols-2 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-3">
          {filteredInstruments.map((inst) => (
            <button
              key={inst.id}
              type="button"
              disabled={disabled || selected.length >= 8}
              onClick={() => addInstrument(inst.id)}
              className="flex items-center justify-between rounded-lg border border-white/5 bg-white/[0.03] px-2.5 py-1.5 text-left text-xs text-slate-200 transition hover:border-amber-400/40 hover:bg-white/[0.07] disabled:opacity-40"
            >
              <span className="truncate">{inst.name}</span>
              <Plus className="ml-1 h-3.5 w-3.5 shrink-0 text-amber-400" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
