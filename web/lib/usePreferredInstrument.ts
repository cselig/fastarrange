"use client";

import { useCallback, useSyncExternalStore } from "react";

const PREFERRED_INSTRUMENT_KEY = "fastarrange:preferredInstrument";
const CHANGE_EVENT = "fastarrange:preferredInstrumentChange";

function subscribe(callback: () => void): () => void {
  window.addEventListener("storage", callback);
  window.addEventListener(CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(CHANGE_EVENT, callback);
  };
}

function getSnapshot(): string {
  try {
    return window.localStorage.getItem(PREFERRED_INSTRUMENT_KEY) || "";
  } catch {
    return "";
  }
}

function getServerSnapshot(): string {
  return "";
}

export function usePreferredInstrument() {
  const preferredInstrument = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot
  );

  const setPreferredInstrument = useCallback((value: string) => {
    try {
      const normalized = value.trim().toLowerCase();
      if (normalized) {
        window.localStorage.setItem(PREFERRED_INSTRUMENT_KEY, normalized);
      } else {
        window.localStorage.removeItem(PREFERRED_INSTRUMENT_KEY);
      }
      window.dispatchEvent(new Event(CHANGE_EVENT));
    } catch {
      // Ignore storage restrictions
    }
  }, []);

  return [preferredInstrument, setPreferredInstrument] as const;
}
