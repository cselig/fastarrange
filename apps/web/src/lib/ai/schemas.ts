import { z } from 'zod';

export const DurationNameSchema = z.enum([
  'dotted-whole',
  'whole',
  'dotted-half',
  'half',
  'dotted-quarter',
  'quarter',
  'dotted-eighth',
  'eighth',
  'sixteenth',
  'triplet-quarter',
  'triplet-eighth',
]);

export const NoteEventIRSchema = z.object({
  pitches: z
    .array(z.string())
    .describe("Concert pitch strings like ['C4'] or ['C4','E4','G4']; empty array [] for a rest."),
  duration: DurationNameSchema,
  tie: z.enum(['start', 'continue', 'stop']).nullable().optional(),
  articulation: z.enum(['staccato', 'tenuto', 'accent', 'marcato', 'fermata']).nullable().optional(),
  dynamic: z.enum(['ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff', 'sfz']).nullable().optional(),
  lyric: z.string().nullable().optional(),
  slur: z.enum(['start', 'stop']).nullable().optional(),
});

export const MeasureIRSchema = z.object({
  number: z.number().int().min(1),
  rehearsalMark: z.string().nullable().optional(),
  chordSymbols: z.array(z.string()).default([]),
  events: z.array(NoteEventIRSchema).describe('Main/treble staff note and rest events summing to the exact measure duration.'),
  bassEvents: z
    .array(NoteEventIRSchema)
    .nullable()
    .optional()
    .describe('Left-hand bass staff events ONLY for grand-staff instruments (piano, organ, harp, harpsichord, marimba).'),
});

export const PartIRSchema = z.object({
  id: z.string(),
  instrumentId: z.string(),
  name: z.string(),
  role: z.string(),
  measures: z.array(MeasureIRSchema),
});

export const ScoreIRSchema = z.object({
  title: z.string(),
  subtitle: z.string().nullable().optional(),
  composer: z.string().nullable().optional(),
  arranger: z.string().default('FastArrange AI'),
  keySignature: z.string().describe("Concert key signature such as 'C major', 'G major', 'Bb major', 'D minor'"),
  timeSignature: z.string().describe("Time signature such as '4/4', '3/4', '6/8', '2/4'"),
  tempoBpm: z.number().int().min(36).max(220),
  tempoMarking: z.string().nullable().optional(),
  difficulty: z.enum(['beginner', 'intermediate', 'advanced']).default('intermediate'),
  parts: z.array(PartIRSchema).min(1),
});

export const TargetInstrumentSchema = z.object({
  id: z.string().min(1),
  instrumentId: z.string().min(1),
  name: z.string().min(1),
});

export const ArrangeRequestSchema = z.object({
  songQuery: z.string().min(1).max(200),
  instruments: z.array(TargetInstrumentSchema).min(1).max(8),
  style: z
    .enum(['classical', 'chamber', 'holiday-choral', 'jazz-swing', 'pop-acoustic', 'cinematic'])
    .default('chamber'),
  difficulty: z.enum(['beginner', 'intermediate', 'advanced']).default('intermediate'),
  targetKey: z.string().max(30).optional(),
  targetMeasures: z.number().int().min(8).max(48).default(16),
  model: z.string().max(120).optional(),
  arrangementNotes: z.string().max(500).optional(),
  uploadedFile: z
    .object({
      filename: z.string(),
      base64: z.string(),
    })
    .optional(),
});

export const ResearchSourceSchema = z.object({
  name: z.string(),
  sourceType: z.enum(['curated-corpus', 'music21-corpus', 'cpdl', 'thesession', 'openscore', 'musicbrainz', 'user-upload']),
  url: z.string().nullable().optional(),
  matchedTitle: z.string(),
  usedForAnalysis: z.boolean(),
});

export const ResearchDossierSchema = z.object({
  canonicalTitle: z.string(),
  composer: z.string(),
  eraOrGenre: z.string(),
  provenanceType: z.enum(['public-domain-symbolic', 'user-uploaded', 'stylistic-reconstruction']),
  copyrightNotice: z.string(),
  originalKey: z.string(),
  originalTimeSignature: z.string(),
  originalTempoBpm: z.number().int().min(36).max(220),
  harmonicSummary: z.string(),
  existingArrangementInsights: z.string(),
  sources: z.array(ResearchSourceSchema),
});

export const ArrangementPlanSchema = z.object({
  concertKey: z.string().describe("Concert key well-suited to all instruments in the ensemble, e.g. 'G major' or 'F major'"),
  timeSignature: z.string().describe("Time signature matching the source song, e.g. '6/8', '4/4', '3/4'"),
  tempoBpm: z.number().int().min(40).max(210),
  tempoMarking: z.string().describe("Expressive Italian or English tempo marking, e.g. 'Andante pastorale'"),
  totalMeasures: z.number().int().min(8).max(48),
  sections: z.array(
    z.object({
      label: z.string(),
      startMeasure: z.number().int().min(1),
      endMeasure: z.number().int().min(1),
      character: z.string(),
      dynamicArc: z.string(),
      melodyHolder: z.string(),
      harmonyPlan: z.string(),
    })
  ),
  instrumentRoles: z.array(
    z.object({
      partId: z.string(),
      instrumentName: z.string(),
      primaryRole: z.string(),
      registerGuidance: z.string(),
      idiomaticTechniques: z.string(),
    })
  ),
  arrangerNotes: z.string(),
});

export const MeasureRepairPatchSchema = z.object({
  patches: z.array(
    z.object({
      partId: z.string(),
      measure: MeasureIRSchema,
    })
  ),
});

export type NoteEventIR = z.infer<typeof NoteEventIRSchema>;
export type MeasureIR = z.infer<typeof MeasureIRSchema>;
export type PartIR = z.infer<typeof PartIRSchema>;
export type ScoreIR = z.infer<typeof ScoreIRSchema>;
export type ArrangeRequest = z.infer<typeof ArrangeRequestSchema>;
export type ResearchDossier = z.infer<typeof ResearchDossierSchema>;
export type ArrangementPlan = z.infer<typeof ArrangementPlanSchema>;
export type TargetInstrument = z.infer<typeof TargetInstrumentSchema>;
