export interface ScoreAsset {
  pdf: string;
  musicXml?: string;
  mxl?: string;
}

export interface PartEntry {
  id: string;
  instrumentId?: string;
  name: string;
  transposition?: string;
  role?: string;
  pdf: string;
  musicXml?: string;
  mxl?: string;
}

export interface ArrangementManifest {
  id: string;
  title: string;
  subtitle?: string;
  composer?: string;
  arranger?: string;
  keySignature?: string;
  timeSignature?: string;
  tempoBpm?: number;
  tempoMarking?: string;
  difficulty?: string;
  durationSec?: number;
  publishedAt: string;
  audio?: string;
  midi?: string;
  fullScore: ScoreAsset;
  parts: PartEntry[];
}

export interface CatalogResponse {
  mode: "blob" | "local";
  arrangements: ArrangementManifest[];
}
