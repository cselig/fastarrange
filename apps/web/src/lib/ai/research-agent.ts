import { ToolLoopAgent, Output, tool, isStepCount } from 'ai';
import { z } from 'zod';
import {
  analyzeSymbolicScore,
  searchBuiltInCorpus,
  type MusicalBlueprint,
} from '@/lib/clients/music-engine';
import {
  searchCpdl,
  searchMusicBrainz,
  searchOpenScoreRepos,
  searchTheSession,
} from '@/lib/research/archives';
import { resolveLanguageModel } from './provider';
import { ResearchDossierSchema, type ResearchDossier } from './schemas';

export interface ResearchResult {
  dossier: ResearchDossier;
  blueprint: MusicalBlueprint | null;
}

export async function runSongResearch(params: {
  songQuery: string;
  uploadedFile?: { filename: string; base64: string };
  model?: string;
  onProgress: (message: string, detail?: string) => void;
}): Promise<ResearchResult> {
  const { songQuery, uploadedFile, model: requestedModel, onProgress } = params;

  // Fast path: if the user uploaded a symbolic score (MIDI/MusicXML/ABC), analyze it directly!
  if (uploadedFile) {
    onProgress('Analyzing uploaded score', `Parsing ${uploadedFile.filename} in music21...`);
    const blueprint = await analyzeSymbolicScore({
      fileBase64: uploadedFile.base64,
      filename: uploadedFile.filename,
      maxMeasures: 48,
    });
    const dossier: ResearchDossier = {
      canonicalTitle: blueprint.title || songQuery,
      composer: blueprint.composer || 'User Supplied',
      eraOrGenre: 'User Uploaded Symbolic Score',
      provenanceType: 'user-uploaded',
      copyrightNotice: 'Arranged directly from your uploaded symbolic score.',
      originalKey: blueprint.keySignature,
      originalTimeSignature: blueprint.timeSignature,
      originalTempoBpm: blueprint.tempoBpm,
      harmonicSummary: blueprint.chordProgression.slice(0, 12).join(' | ') || 'Extracted from score harmony',
      existingArrangementInsights: `Source has ${blueprint.parts.length} part(s) across ${blueprint.totalMeasures} measures (${blueprint.parts.map((p) => p.name).join(', ')}).`,
      sources: [
        {
          name: uploadedFile.filename,
          sourceType: 'user-upload',
          url: null,
          matchedTitle: blueprint.title,
          usedForAnalysis: true,
        },
      ],
    };
    return { dossier, blueprint };
  }

  const { model } = resolveLanguageModel(requestedModel);
  let capturedBlueprint: MusicalBlueprint | null = null;

  const researchAgent = new ToolLoopAgent({
    model,
    instructions: `You are FastArrange's Musicological Research Agent.
Your goal is to research the user's requested song and locate the best existing public-domain symbolic arrangement/score so our orchestration engine can produce a faithful, playable new arrangement.

Workflow:
1. ALWAYS call \`searchBuiltInCorpus\` first to check our curated public-domain collection and music21's ~1,500-work corpus.
2. If you want additional arrangement references or didn't find an exact symbolic match in the built-in corpus, call \`searchOpenArchives\` (which checks CPDL ChoralWiki, TheSession.org folk tunes, OpenScore/Mutopia GitHub repos, and MusicBrainz metadata).
3. As soon as you locate a matching symbolic score (a corpusId, a symbolicUrl, or abcText), call \`analyzeSymbolicScore\` on the BEST single match to extract its exact key, time signature, melody, bass, and chord progression!
4. If the requested song is a copyrighted modern popular song (not in public-domain symbolic archives), DO NOT pretend you found a public-domain score. Set \`provenanceType\` to \`"stylistic-reconstruction"\`, explain clearly in \`copyrightNotice\` that no copyrighted sheet music was scraped and the arrangement is a stylistic reconstruction informed by public musicological metadata (key, tempo, time signature, form, and chord progression), and summarize the song's key, meter, tempo, and characteristic harmonic progression accurately.

Be efficient (3-4 tool calls total) and return the final ResearchDossier JSON.`,
    tools: {
      searchBuiltInCorpus: tool({
        description:
          'Search FastArrange curated public-domain repertoire (Christmas carols, classical themes, hymns) and the music21 built-in corpus (~1,500 public-domain scores).',
        inputSchema: z.object({
          query: z.string().describe('Song title or composer keywords'),
        }),
        execute: async ({ query }) => {
          onProgress('Searching built-in public-domain corpus', `Querying "${query}"...`);
          const hits = await searchBuiltInCorpus(query, 6);
          return { hits };
        },
      }),
      searchOpenArchives: tool({
        description:
          'Search public-domain online music archives (CPDL ChoralWiki, TheSession.org, OpenScore/Mutopia GitHub) and MusicBrainz metadata.',
        inputSchema: z.object({
          query: z.string().describe('Song title and optional composer'),
        }),
        execute: async ({ query }) => {
          onProgress('Searching open score archives', `Querying CPDL, TheSession, OpenScore & MusicBrainz for "${query}"...`);
          const [cpdl, thesession, openscore, musicbrainz] = await Promise.all([
            searchCpdl(query, 3),
            searchTheSession(query, 2),
            searchOpenScoreRepos(query, 3),
            searchMusicBrainz(query, 3),
          ]);
          return { cpdl, thesession, openscore, musicbrainz };
        },
      }),
      analyzeSymbolicScore: tool({
        description:
          'Load a discovered symbolic score into Python music21 to extract exact key, meter, tempo, chord progression, and melody/bass blueprint.',
        inputSchema: z.object({
          corpusId: z.string().optional().describe('ID returned by searchBuiltInCorpus, e.g. curated:silent-night or m21:...'),
          remoteUrl: z.string().optional().describe('Direct public-domain symbolic score URL (.mxl, .musicxml, .mid)'),
          abcText: z.string().optional().describe('ABC notation string from TheSession.org'),
        }),
        execute: async ({ corpusId, remoteUrl, abcText }) => {
          onProgress(
            'Analyzing reference score in music21',
            corpusId ? `Inspecting ${corpusId}...` : remoteUrl ? `Fetching ${remoteUrl}...` : 'Parsing ABC tune...'
          );
          try {
            const bp = await analyzeSymbolicScore({
              corpusId,
              remoteUrl,
              abcText,
              maxMeasures: 48,
            });
            capturedBlueprint = bp;
            return {
              success: true,
              summary: {
                title: bp.title,
                composer: bp.composer,
                keySignature: bp.keySignature,
                timeSignature: bp.timeSignature,
                tempoBpm: bp.tempoBpm,
                totalMeasures: bp.totalMeasures,
                parts: bp.parts,
                chordProgression: bp.chordProgression.slice(0, 16),
              },
            };
          } catch (err) {
            return {
              success: false,
              error: err instanceof Error ? err.message : 'Failed to parse symbolic score',
            };
          }
        },
      }),
    },
    output: Output.object({ schema: ResearchDossierSchema }),
    stopWhen: isStepCount(6),
  });

  const result = await researchAgent.generate({
    prompt: `Research existing arrangements and musical details for the song: "${songQuery}".`,
  });

  const dossier = result.output;

  // Guardrail: ensure provenance matches whether we actually analyzed a real symbolic score
  if (capturedBlueprint && dossier.provenanceType === 'stylistic-reconstruction') {
    dossier.provenanceType = 'public-domain-symbolic';
  } else if (!capturedBlueprint && dossier.provenanceType === 'public-domain-symbolic') {
    dossier.provenanceType = 'stylistic-reconstruction';
  }

  return {
    dossier,
    blueprint: capturedBlueprint,
  };
}
