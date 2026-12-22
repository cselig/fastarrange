'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, Square, Volume2, VolumeX } from 'lucide-react';
import type { PlaybackNote } from '@/lib/clients/music-engine';

interface MidiPlayerProps {
  events: PlaybackNote[];
  totalDurationSec: number;
  parts: { partId: string; name: string; instrumentId: string }[];
  tempoBpm: number;
}

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function getWaveProfile(instrumentId: string): {
  type: OscillatorType;
  attack: number;
  decay: number;
  filterHz: number;
} {
  const id = instrumentId.toLowerCase();
  if (id.includes('piano') || id.includes('harp') || id.includes('guitar') || id.includes('ukulele') || id.includes('mandolin') || id.includes('marimba') || id.includes('vibraphone') || id.includes('glockenspiel')) {
    return { type: 'triangle', attack: 0.012, decay: 0.55, filterHz: 2600 };
  }
  if (id.includes('trumpet') || id.includes('horn') || id.includes('trombone') || id.includes('tuba') || id.includes('euphonium') || id.includes('sax')) {
    return { type: 'sawtooth', attack: 0.035, decay: 0.85, filterHz: 1450 };
  }
  if (id.includes('violin') || id.includes('viola') || id.includes('cello') || id.includes('contrabass')) {
    return { type: 'sawtooth', attack: 0.05, decay: 0.9, filterHz: 1850 };
  }
  // Woodwinds / voices
  return { type: 'sine', attack: 0.03, decay: 0.85, filterHz: 2400 };
}

export function MidiPlayer({ events, totalDurationSec, parts, tempoBpm }: MidiPlayerProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentSec, setCurrentSec] = useState(0);
  const [speed, setSpeed] = useState(1.0);
  const [mutedParts, setMutedParts] = useState<Set<string>>(new Set());

  const audioCtxRef = useRef<AudioContext | null>(null);
  const activeNodesRef = useRef<AudioNode[]>([]);
  const rafRef = useRef<number | null>(null);
  const playOriginRef = useRef<{ wallStart: number; offsetSec: number; rate: number } | null>(null);

  const currentMeasure = useMemo(() => {
    if (!events.length) return 1;
    let m = 1;
    for (const ev of events) {
      if (ev.startSec <= currentSec + 0.02) {
        m = ev.measureNumber;
      } else {
        break;
      }
    }
    return m;
  }, [events, currentSec]);

  const stopAudioNodes = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    for (const node of activeNodesRef.current) {
      try {
        if ('stop' in node && typeof (node as OscillatorNode).stop === 'function') {
          (node as OscillatorNode).stop();
        }
        node.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    activeNodesRef.current = [];
  };

  useEffect(() => {
    return () => {
      stopAudioNodes();
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => undefined);
      }
    };
  }, []);

  // Reset playback when a new arrangement loads
  useEffect(() => {
    stopAudioNodes();
    setIsPlaying(false);
    setCurrentSec(0);
  }, [events]);

  const startPlayback = (fromSec: number, rate: number) => {
    if (!events.length) return;
    stopAudioNodes();

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioCtx();
    }
    const ctx = audioCtxRef.current;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const masterGain = ctx.createGain();
    masterGain.gain.value = 0.22;
    masterGain.connect(ctx.destination);
    activeNodesRef.current.push(masterGain);

    const now = ctx.currentTime + 0.05;
    for (const ev of events) {
      if (mutedParts.has(ev.partId)) continue;
      if (ev.startSec + ev.durationSec < fromSec) continue;

      const relStart = Math.max(0, (ev.startSec - fromSec) / rate);
      const dur = Math.max(0.06, ev.durationSec / rate);
      const t0 = now + relStart;
      const t1 = t0 + dur;

      const profile = getWaveProfile(ev.instrumentId);
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = profile.type;
      osc.frequency.setValueAtTime(midiToFreq(ev.midi), t0);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(profile.filterHz, t0);

      const peak = Math.min(0.45, Math.max(0.08, ev.velocity * 0.35));
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(peak, t0 + Math.min(profile.attack, dur * 0.4));
      gain.gain.exponentialRampToValueAtTime(peak * profile.decay, t0 + Math.min(dur * 0.75, dur));
      gain.gain.linearRampToValueAtTime(0.0001, t1 + 0.04);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(masterGain);

      osc.start(t0);
      osc.stop(t1 + 0.05);
      activeNodesRef.current.push(osc, filter, gain);
    }

    playOriginRef.current = { wallStart: performance.now(), offsetSec: fromSec, rate };
    setIsPlaying(true);

    const tick = () => {
      if (!playOriginRef.current) return;
      const elapsedWall = (performance.now() - playOriginRef.current.wallStart) / 1000;
      const pos = playOriginRef.current.offsetSec + elapsedWall * playOriginRef.current.rate;
      if (pos >= totalDurationSec) {
        stopAudioNodes();
        setIsPlaying(false);
        setCurrentSec(0);
        return;
      }
      setCurrentSec(pos);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const handleTogglePlay = () => {
    if (isPlaying) {
      stopAudioNodes();
      setIsPlaying(false);
    } else {
      startPlayback(currentSec >= totalDurationSec - 0.1 ? 0 : currentSec, speed);
    }
  };

  const handleStop = () => {
    stopAudioNodes();
    setIsPlaying(false);
    setCurrentSec(0);
  };

  const toggleMute = (partId: string) => {
    const next = new Set(mutedParts);
    if (next.has(partId)) next.delete(partId);
    else next.add(partId);
    setMutedParts(next);
    if (isPlaying) {
      // Restart smoothly from current position with updated mute mask
      setTimeout(() => startPlayback(currentSec, speed), 10);
    }
  };

  const formatTime = (s: number) => {
    const mins = Math.floor(s / 60);
    const secs = Math.floor(s % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <div className="no-print rounded-xl border border-white/10 bg-[#161b24] p-3.5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleTogglePlay}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-amber-400 text-slate-950 shadow transition hover:bg-amber-300"
            aria-label={isPlaying ? 'Pause audio preview' : 'Play audio preview'}
          >
            {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={handleStop}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/5 text-slate-300 transition hover:bg-white/10"
            aria-label="Stop playback"
          >
            <Square className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="min-w-[180px] flex-1">
          <div className="mb-1 flex items-center justify-between text-[11px] text-slate-400">
            <span>
              Audio Preview · <strong className="text-amber-300">m. {currentMeasure}</strong> · ♩=
              {Math.round(tempoBpm * speed)}
            </span>
            <span className="font-mono">
              {formatTime(currentSec)} / {formatTime(totalDurationSec)}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={Math.max(totalDurationSec, 1)}
            step={0.1}
            value={currentSec}
            onChange={(e) => {
              const nextSec = Number(e.target.value);
              setCurrentSec(nextSec);
              if (isPlaying) startPlayback(nextSec, speed);
            }}
            className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-slate-700 accent-amber-400"
          />
        </div>

        <div className="flex items-center gap-1">
          {[0.75, 1.0, 1.25].map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => {
                setSpeed(r);
                if (isPlaying) startPlayback(currentSec, r);
              }}
              className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                speed === r
                  ? 'bg-amber-400/20 text-amber-300 ring-1 ring-amber-400/40'
                  : 'bg-white/5 text-slate-400 hover:text-slate-200'
              }`}
            >
              {r}×
            </button>
          ))}
        </div>
      </div>

      {/* Per-part mute controls (practice minus-one!) */}
      {parts.length > 1 && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-white/5 pt-2.5">
          <span className="mr-1 text-[11px] text-slate-500">Mixer:</span>
          {parts.map((part) => {
            const muted = mutedParts.has(part.partId);
            return (
              <button
                key={part.partId}
                type="button"
                onClick={() => toggleMute(part.partId)}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] transition ${
                  muted
                    ? 'border border-white/10 bg-slate-900 text-slate-500 line-through'
                    : 'border border-emerald-400/30 bg-emerald-500/10 text-emerald-200'
                }`}
              >
                {muted ? <VolumeX className="h-3 w-3" /> : <Volume2 className="h-3 w-3" />}
                {part.name}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
