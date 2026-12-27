"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Music,
  Pause,
  Play,
  RefreshCw,
  Search,
} from "lucide-react";
import type { ArrangementManifest, CatalogResponse } from "@/lib/types";
import { usePreferredInstrument } from "@/lib/usePreferredInstrument";

function formatDuration(sec?: number): string | null {
  if (!sec || !Number.isFinite(sec)) return null;
  const mins = Math.floor(sec / 60);
  const rem = Math.round(sec % 60);
  return `${mins}:${rem.toString().padStart(2, "0")}`;
}

function formatDate(iso?: string): string {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

function normalizeInstrument(name: string): string {
  return name.trim().toLowerCase();
}

interface LibraryBrowserProps {
  initialArrangements: ArrangementManifest[];
  storageMode: "blob" | "local";
}

export default function LibraryBrowser({
  initialArrangements,
  storageMode,
}: LibraryBrowserProps) {
  const [arrangements, setArrangements] =
    useState<ArrangementManifest[]>(initialArrangements);
  const [mode, setMode] = useState<"blob" | "local">(storageMode);
  const [query, setQuery] = useState("");
  const [instrumentFilter, setInstrumentFilter] = useState<string>("all");
  const [preferredInstrument, setPreferredInstrument] =
    usePreferredInstrument();
  const [refreshing, setRefreshing] = useState(false);

  // Single shared audio element for inline card previews
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);

  useEffect(() => {
    const audio = audioRef.current;
    return () => {
      if (audio) {
        audio.pause();
      }
    };
  }, []);

  const allInstruments = useMemo(() => {
    const map = new Map<string, string>();
    for (const arr of arrangements) {
      for (const part of arr.parts) {
        const key = normalizeInstrument(part.name);
        if (!map.has(key)) {
          map.set(key, part.name);
        }
      }
    }
    return Array.from(map.entries())
      .map(([key, label]) => ({ key, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [arrangements]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return arrangements.filter((arr) => {
      if (instrumentFilter !== "all") {
        const hasInst = arr.parts.some(
          (p) => normalizeInstrument(p.name) === instrumentFilter
        );
        if (!hasInst) return false;
      }
      if (!q) return true;
      const haystack = [
        arr.title,
        arr.subtitle,
        arr.composer,
        arr.keySignature,
        arr.difficulty,
        ...arr.parts.map((p) => p.name),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [arrangements, instrumentFilter, query]);

  const handlePreferredChange = (value: string) => {
    setPreferredInstrument(value);
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const res = await fetch("/api/catalog", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as CatalogResponse;
        setArrangements(data.arrangements);
        setMode(data.mode);
      }
    } finally {
      setRefreshing(false);
    }
  };

  const toggleAudioPreview = (arr: ArrangementManifest) => {
    if (!arr.audio) return;
    if (playingId === arr.id) {
      audioRef.current?.pause();
      setPlayingId(null);
      return;
    }
    if (!audioRef.current) {
      audioRef.current = new Audio();
      audioRef.current.addEventListener("ended", () => setPlayingId(null));
      audioRef.current.addEventListener("pause", () => {
        if (audioRef.current && audioRef.current.ended) {
          setPlayingId(null);
        }
      });
    }
    audioRef.current.src = arr.audio;
    audioRef.current
      .play()
      .then(() => setPlayingId(arr.id))
      .catch(() => setPlayingId(null));
  };

  return (
    <div className="library-page">
      <div className="library-container">
        <header className="library-header">
          <div className="brand-group">
            <div className="brand-mark" aria-hidden="true">
              <Music size={24} color="#F8F5EE" strokeWidth={1.9} />
            </div>
            <div>
              <p className="brand-kicker">FastArrange Digital Stand</p>
              <h1 className="library-title">Sheet Music Library</h1>
            </div>
          </div>

          <div className="header-meta">
            <span className="stand-stat" title="Published arrangements">
              <BookOpen size={15} />
              {arrangements.length}{" "}
              {arrangements.length === 1 ? "Arrangement" : "Arrangements"}
            </span>
            <span className="stand-stat">
              {mode === "blob" ? "Vercel Blob Live" : "Local Library"}
            </span>
            <button
              id="refresh-catalog-btn"
              type="button"
              className="refresh-btn"
              onClick={handleRefresh}
              disabled={refreshing}
            >
              <RefreshCw
                size={14}
                style={{
                  animation: refreshing ? "spin 0.8s linear infinite" : "none",
                }}
              />
              {refreshing ? "Syncing..." : "Refresh"}
            </button>
          </div>
        </header>

        <section className="library-controls" aria-label="Filter library">
          <div className="controls-top-row">
            <div className="search-wrap">
              <Search size={17} className="search-icon" />
              <input
                id="library-search-input"
                type="search"
                className="search-input"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search title, composer, key, or instrument..."
              />
            </div>

            <div className="my-instrument-wrap">
              <label
                htmlFor="preferred-instrument-select"
                className="my-instrument-label"
              >
                My Part
              </label>
              <select
                id="preferred-instrument-select"
                className="my-instrument-select"
                value={preferredInstrument}
                onChange={(e) => handlePreferredChange(e.target.value)}
              >
                <option value="">Full Score</option>
                {allInstruments.map((inst) => (
                  <option key={inst.key} value={inst.key}>
                    {inst.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {allInstruments.length > 0 && (
            <div
              className="filter-strip"
              role="tablist"
              aria-label="Filter by instrument"
            >
              <button
                type="button"
                role="tab"
                aria-selected={instrumentFilter === "all"}
                className={`filter-pill ${
                  instrumentFilter === "all" ? "active" : ""
                }`}
                onClick={() => setInstrumentFilter("all")}
              >
                All Instruments
              </button>
              {allInstruments.map((inst) => (
                <button
                  key={inst.key}
                  type="button"
                  role="tab"
                  aria-selected={instrumentFilter === inst.key}
                  className={`filter-pill ${
                    instrumentFilter === inst.key ? "active" : ""
                  }`}
                  onClick={() => setInstrumentFilter(inst.key)}
                >
                  {inst.label}
                </button>
              ))}
            </div>
          )}
        </section>

        {filtered.length === 0 ? (
          <section className="empty-folio">
            <Music size={34} color="#96672a" strokeWidth={1.6} />
            <h2>
              {arrangements.length === 0
                ? "No arrangements published yet"
                : "No matching arrangements"}
            </h2>
            <p>
              {arrangements.length === 0
                ? "Publish any arrangement created with the FastArrange skill and it will appear here immediately for iPad viewing."
                : "Try clearing your search or choosing a different instrument filter."}
            </p>
            {arrangements.length === 0 && (
              <code className="empty-code">
                python3 scripts/publish.py &lt;output_dir&gt;
              </code>
            )}
          </section>
        ) : (
          <main className="folio-grid">
            {filtered.map((arr) => {
              const matchedPart = preferredInstrument
                ? arr.parts.find(
                    (p) => normalizeInstrument(p.name) === preferredInstrument
                  )
                : undefined;
              const defaultHref = matchedPart
                ? `/a/${arr.id}?part=${encodeURIComponent(matchedPart.id)}`
                : `/a/${arr.id}`;
              const duration = formatDuration(arr.durationSec);
              const isPlaying = playingId === arr.id;

              return (
                <article key={arr.id} className="folio-card">
                  <div>
                    <div className="folio-card-top">
                      <Link href={defaultHref} className="folio-title-link">
                        <h2 className="folio-title">{arr.title}</h2>
                        {arr.composer && (
                          <p className="folio-composer">{arr.composer}</p>
                        )}
                        {arr.subtitle && (
                          <p className="folio-subtitle">{arr.subtitle}</p>
                        )}
                      </Link>

                      {arr.audio && (
                        <button
                          type="button"
                          className={`audio-preview-btn ${
                            isPlaying ? "playing" : ""
                          }`}
                          onClick={() => toggleAudioPreview(arr)}
                          aria-label={
                            isPlaying
                              ? `Pause preview of ${arr.title}`
                              : `Play audio preview of ${arr.title}`
                          }
                          title="Preview audio"
                        >
                          {isPlaying ? <Pause size={17} /> : <Play size={17} />}
                        </button>
                      )}
                    </div>

                    <div className="folio-specs" style={{ marginTop: 14 }}>
                      {arr.keySignature && (
                        <span className="spec-chip">{arr.keySignature}</span>
                      )}
                      {arr.timeSignature && (
                        <span className="spec-chip">{arr.timeSignature}</span>
                      )}
                      {arr.tempoBpm && (
                        <span className="spec-chip">♩ = {arr.tempoBpm}</span>
                      )}
                      {duration && (
                        <span className="spec-chip">{duration}</span>
                      )}
                      {arr.difficulty && (
                        <span className="spec-chip difficulty">
                          {arr.difficulty}
                        </span>
                      )}
                    </div>

                    <div style={{ marginTop: 16 }}>
                      <p className="folio-parts-label">Select a Part</p>
                      <div className="folio-parts-list">
                        <Link
                          href={`/a/${arr.id}?part=full`}
                          className="part-link-chip"
                        >
                          Full Score
                        </Link>
                        {arr.parts.map((part) => {
                          const isPreferred =
                            preferredInstrument &&
                            normalizeInstrument(part.name) ===
                              preferredInstrument;
                          return (
                            <Link
                              key={part.id}
                              href={`/a/${arr.id}?part=${encodeURIComponent(
                                part.id
                              )}`}
                              className={`part-link-chip ${
                                isPreferred ? "preferred" : ""
                              }`}
                            >
                              <span>{part.name}</span>
                              {part.transposition &&
                                !part.transposition.startsWith("in C") &&
                                part.transposition !== "C" && (
                                  <span className="part-transp">
                                    ({part.transposition})
                                  </span>
                                )}
                            </Link>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <div className="folio-footer">
                    <span className="folio-date">
                      {formatDate(arr.publishedAt)}
                    </span>
                    <Link href={defaultHref} className="open-stand-btn">
                      <span>
                        {matchedPart
                          ? `Open ${matchedPart.name}`
                          : "Open Stand"}
                      </span>
                      <ArrowRight size={15} />
                    </Link>
                  </div>
                </article>
              );
            })}
          </main>
        )}
      </div>
    </div>
  );
}
