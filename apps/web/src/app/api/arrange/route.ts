import { runArrangementPipeline } from '@/lib/ai/arranger-agent';
import { runSongResearch } from '@/lib/ai/research-agent';
import { ArrangeRequestSchema } from '@/lib/ai/schemas';
import { engraveMusicXmlToSvgs } from '@/lib/music/verovio-engraver';

export const maxDuration = 300;

export async function POST(request: Request) {
  let parsedBody;
  try {
    const raw = await request.json();
    parsedBody = ArrangeRequestSchema.parse(raw);
  } catch (err) {
    console.error('Invalid arrange request payload:', err);
    return Response.json(
      { error: err instanceof Error ? err.message : 'Invalid request payload' },
      { status: 400 }
    );
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };

      const startedAt = Date.now();
      try {
        send('progress', {
          stage: 'researching',
          message: `Researching "${parsedBody.songQuery}"`,
          detail: 'Querying public-domain symbolic corpora and open archives...',
        });

        const { dossier, blueprint } = await runSongResearch({
          songQuery: parsedBody.songQuery,
          uploadedFile: parsedBody.uploadedFile,
          model: parsedBody.model,
          onProgress: (message, detail) => {
            send('progress', { stage: 'researching', message, detail });
          },
        });

        send('research', {
          dossier,
          hasSymbolicBlueprint: blueprint !== null,
          blueprintSummary: blueprint
            ? {
                title: blueprint.title,
                composer: blueprint.composer,
                keySignature: blueprint.keySignature,
                timeSignature: blueprint.timeSignature,
                tempoBpm: blueprint.tempoBpm,
                analyzedMeasures: blueprint.analyzedMeasures,
                totalMeasures: blueprint.totalMeasures,
              }
            : null,
        });

        const pipeline = await runArrangementPipeline({
          request: parsedBody,
          dossier,
          blueprint,
          onProgress: (stage, message, detail) => {
            send('progress', { stage, message, detail });
          },
        });

        send('progress', {
          stage: 'engraving',
          message: 'Engraving sheet music via Verovio',
          detail: 'Rendering publication-grade SMuFL vector SVG pages...',
        });

        const initialEngraving = await engraveMusicXmlToSvgs(
          pipeline.compiled.fullScoreTransposedXml,
          { mode: 'screen' }
        );

        send('complete', {
          elapsedMs: Date.now() - startedAt,
          dossier,
          plan: pipeline.plan,
          repairPasses: pipeline.repairPasses,
          compiled: pipeline.compiled,
          initialSvgs: initialEngraving.svgs,
          verovioVersion: initialEngraving.verovioVersion,
        });
      } catch (err) {
        console.error('Arrangement pipeline failed:', err);
        send('error', {
          message: err instanceof Error ? err.message : 'Arrangement generation failed',
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
