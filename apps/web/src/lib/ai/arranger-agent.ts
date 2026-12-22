import { generateText, Output } from 'ai';
import {
  compileScoreIR,
  type CompileResult,
  type MusicalBlueprint,
} from '@/lib/clients/music-engine';
import { INSTRUMENT_MAP } from '@/lib/music/instruments';
import { resolveLanguageModel } from './provider';
import {
  ArrangementPlanSchema,
  MeasureRepairPatchSchema,
  ScoreIRSchema,
  type ArrangeRequest,
  type ArrangementPlan,
  type ResearchDossier,
  type ScoreIR,
} from './schemas';

const DURATION_BEATS_GUIDE = `Allowed duration strings and their quarter-note lengths:
- "dotted-whole" (6.0), "whole" (4.0), "dotted-half" (3.0), "half" (2.0)
- "dotted-quarter" (1.5), "quarter" (1.0), "dotted-eighth" (0.75), "eighth" (0.5), "sixteenth" (0.25)
- "triplet-quarter" (2/3), "triplet-eighth" (1/3)

CRITICAL RHYTHMIC SUM RULES:
- In 4/4: every measure's events MUST sum to EXACTLY 4.0 quarter-notes.
- In 3/4: every measure's events MUST sum to EXACTLY 3.0 quarter-notes.
- In 2/4: every measure's events MUST sum to EXACTLY 2.0 quarter-notes.
- In 6/8: every measure's events MUST sum to EXACTLY 3.0 quarter-notes (6 eighths = 3.0).
- In 3/8: every measure's events MUST sum to EXACTLY 1.5 quarter-notes (3 eighths = 1.5).`;

function formatEnsembleSpec(request: ArrangeRequest): string {
  return request.instruments
    .map((inst) => {
      const def = INSTRUMENT_MAP.get(inst.instrumentId);
      if (!def) {
        return `- partId="${inst.id}", instrumentId="${inst.instrumentId}", name="${inst.name}"`;
      }
      const range = def.rangeNoteSummary[request.difficulty];
      return `- partId="${inst.id}", instrumentId="${inst.instrumentId}", name="${inst.name}" | Family: ${def.family} | Playable concert range (${request.difficulty}): ${range} | Grand staff: ${def.isGrandStaff ? 'YES (populate BOTH events for RH treble AND bassEvents for LH bass)' : 'NO (leave bassEvents null)'} | Polyphonic: ${def.isPolyphonic ? 'yes' : 'no (1 pitch per event)'} | Idiom: ${def.idiomaticNotes}`;
    })
    .join('\n');
}

function formatBlueprintForPrompt(blueprint: MusicalBlueprint | null, maxMeasures: number): string {
  if (!blueprint) {
    return 'No public-domain symbolic source score was found. Use the researched musicological dossier to craft a musically idiomatic stylistic arrangement.';
  }
  const sliced = blueprint.measures.slice(0, maxMeasures);
  const lines = sliced.map((m) => {
    const mel = m.melody
      .map((e) => `${e.pitches.length ? e.pitches.join('+') : 'REST'}:${e.duration}`)
      .join(', ');
    const chords = m.chords.length ? `[${m.chords.join(' / ')}]` : '';
    const bass = m.bass.length
      ? ` | Bass: ${m.bass.map((e) => `${e.pitches.length ? e.pitches.join('+') : 'REST'}:${e.duration}`).join(', ')}`
      : '';
    return `m.${m.number} ${chords}: Melody(${mel})${bass}`;
  });
  return `EXTRACTED SYMBOLIC SOURCE BLUEPRINT (${blueprint.title} by ${blueprint.composer}, original key: ${blueprint.keySignature}, meter: ${blueprint.timeSignature}, tempo: ${blueprint.tempoBpm} BPM):
${lines.join('\n')}`;
}

export interface ArrangementPipelineOutput {
  plan: ArrangementPlan;
  scoreIR: ScoreIR;
  compiled: CompileResult;
  repairPasses: number;
}

export async function runArrangementPipeline(params: {
  request: ArrangeRequest;
  dossier: ResearchDossier;
  blueprint: MusicalBlueprint | null;
  onProgress: (stage: string, message: string, detail?: string) => void;
}): Promise<ArrangementPipelineOutput> {
  const { request, dossier, blueprint, onProgress } = params;
  const { model } = resolveLanguageModel(request.model);

  const ensembleBlock = formatEnsembleSpec(request);
  const desiredMeasures = blueprint
    ? Math.min(Math.max(blueprint.analyzedMeasures, 8), request.targetMeasures)
    : request.targetMeasures;

  // --- Phase 1: Orchestration Plan ---
  onProgress(
    'planning',
    'Designing orchestration & voice allocation',
    `Mapping ${request.instruments.length} instrument(s) in ${request.style} style (${request.difficulty})...`
  );

  const planResult = await generateText({
    model,
    output: Output.object({ schema: ArrangementPlanSchema }),
    prompt: `You are a master orchestral and chamber music arranger.
Create a concrete, idiomatic ArrangementPlan for the following commission:

SONG: ${dossier.canonicalTitle} (${dossier.composer})
PROVENANCE: ${dossier.provenanceType}
ORIGINAL KEY / METER / TEMPO: ${dossier.originalKey} | ${dossier.originalTimeSignature} | ${dossier.originalTempoBpm} BPM
HARMONIC & EXISTING ARRANGEMENT INSIGHTS:
- ${dossier.harmonicSummary}
- ${dossier.existingArrangementInsights}

USER PREFERENCES:
- Style: ${request.style}
- Difficulty: ${request.difficulty}
- Requested Target Key: ${request.targetKey || 'Auto (choose a comfortable concert key for this ensemble)'}
- Target Length: ${desiredMeasures} measures
- Extra Notes: ${request.arrangementNotes || 'None'}

TARGET ENSEMBLE:
${ensembleBlock}

RULES:
- Keep totalMeasures equal to ${desiredMeasures} (or matching the natural phrase boundary of the source blueprint up to ${request.targetMeasures}).
- Choose a concert key that avoids awkward extreme sharps/flats for any transposing instruments (B♭, E♭, F).
- Assign clear musical roles (Melody, Counter-melody, Harmonic Accompaniment, Bass) and include tasteful handoffs or dynamic builds so every player has an engaging, playable part.`,
  });

  const plan = planResult.output;

  // --- Phase 2: Generate Concert-Pitch ScoreIR ---
  onProgress(
    'arranging',
    'Composing score parts & harmonies',
    `Writing ${plan.totalMeasures} measures in ${plan.concertKey} (${plan.timeSignature}, ♩=${plan.tempoBpm}) for ${request.instruments.map((i) => i.name).join(', ')}...`
  );

  const blueprintBlock = formatBlueprintForPrompt(blueprint, plan.totalMeasures);

  const scoreResult = await generateText({
    model,
    output: Output.object({ schema: ScoreIRSchema }),
    prompt: `You are an expert music engraver and arranger generating a complete, playable ScoreIR JSON in CONCERT PITCH.
(Our Python music21 backend will automatically apply exact written transpositions for B♭/E♭/F/8vb instruments — ALWAYS write ALL pitches in CONCERT PITCH!)

ARRANGEMENT PLAN:
${JSON.stringify(plan, null, 2)}

${blueprintBlock}

TARGET ENSEMBLE (use exact partId and instrumentId values):
${ensembleBlock}

${DURATION_BEATS_GUIDE}

MUSICAL & TECHNICAL REQUIREMENTS:
1. Write EVERY part for ALL measures 1 through ${plan.totalMeasures} (every part must have the exact same measure count: ${plan.totalMeasures}).
2. Write ALL notes in CONCERT PITCH (e.g., "C4", "F#4", "Bb3", "Eb5"). Never pre-transpose B♭/F/E♭ instruments.
3. STAY STRICTLY WITHIN each instrument's playable concert range listed above!
4. If a symbolic source blueprint is provided above, faithfully preserve its melody (transposed into ${plan.concertKey} if the concert key changed from ${dossier.originalKey}) and harmonic progression while crafting idiomatic counter-melodies, inner voicings, and bass lines for this specific ensemble.
5. For monophonic instruments (winds, brass, single voices), put at most ONE pitch in \`pitches\` (or \`[]\` for rests). For grand-staff instruments (piano, harp, organ, harpsichord, marimba), populate BOTH \`events\` (treble/RH) and \`bassEvents\` (bass/LH) on every measure!
6. Include expressive dynamics (\`mp\`, \`mf\`, \`f\`, etc.), articulations (\`legato\` via slurs, \`staccato\`, \`tenuto\`, \`fermata\` on final note), chord symbols on the top part, and rehearsal marks ("A", "B", etc.) at section starts.
7. Double-check the beat math of EVERY measure so it sums cleanly to ${plan.timeSignature}.`,
  });

  const scoreIR: ScoreIR = scoreResult.output;
  // Normalize metadata defaults
  scoreIR.title = scoreIR.title || dossier.canonicalTitle;
  scoreIR.composer = scoreIR.composer || dossier.composer;
  scoreIR.arranger = `FastArrange AI (${request.style})`;
  scoreIR.difficulty = request.difficulty;

  // --- Phase 3: Deterministic Validation & Targeted Self-Healing ---
  onProgress('validating', 'Validating playability & beat math in music21', 'Auditing measure durations, ranges, and transpositions...');

  let repairPasses = 0;
  let strictCheck = await compileScoreIR({
    score: scoreIR,
    autoFixRanges: false,
    autoFixRhythm: false,
  });

  const blockingErrors = strictCheck.issues.filter((i) => i.severity === 'error');

  if (blockingErrors.length > 0 && blockingErrors.length <= 18) {
    repairPasses = 1;
    onProgress(
      'validating',
      'Self-healing flagged measures',
      `Repairing ${blockingErrors.length} playability/rhythm issue(s) caught by music21...`
    );

    const offendingKeys = new Set(
      blockingErrors
        .filter((e) => e.measureNumber != null)
        .map((e) => `${e.partId}:${e.measureNumber}`)
    );

    const offendingMeasures = scoreIR.parts.flatMap((part) =>
      part.measures
        .filter((m) => offendingKeys.has(`${part.id}:${m.number}`))
        .map((m) => ({ partId: part.id, instrumentId: part.instrumentId, measure: m }))
    );

    if (offendingMeasures.length > 0) {
      try {
        const repairResult = await generateText({
          model,
          output: Output.object({ schema: MeasureRepairPatchSchema }),
          prompt: `Fix ONLY the following flagged measures in our ${scoreIR.timeSignature} arrangement (${scoreIR.keySignature}, concert pitch).

VALIDATION ERRORS FROM music21:
${blockingErrors.map((e) => `- [${e.code}] part="${e.partId}" m.${e.measureNumber}: ${e.message}`).join('\n')}

ENSEMBLE RANGES:
${ensembleBlock}

${DURATION_BEATS_GUIDE}

CURRENT FLAGGED MEASURES:
${JSON.stringify(offendingMeasures, null, 2)}

Return corrected MeasureIR replacements that sum to the exact ${scoreIR.timeSignature} duration and stay strictly inside each instrument's playable concert range.`,
        });

        for (const patch of repairResult.output.patches) {
          const targetPart = scoreIR.parts.find((p) => p.id === patch.partId);
          if (!targetPart) continue;
          const idx = targetPart.measures.findIndex((m) => m.number === patch.measure.number);
          if (idx >= 0) {
            targetPart.measures[idx] = patch.measure;
          }
        }
      } catch (err) {
        console.error('Targeted repair pass failed; falling back to deterministic music21 autofix:', err);
      }
    }
  }

  // Final deterministic compilation with safety-net range/rhythm autofixes enabled
  onProgress('compiling', 'Compiling MusicXML, transposed parts & MIDI', 'Generating conductor score, individual parts, and playback schedule...');
  const compiled = await compileScoreIR({
    score: scoreIR,
    autoFixRanges: true,
    autoFixRhythm: true,
  });

  return {
    plan,
    scoreIR,
    compiled,
    repairPasses,
  };
}
