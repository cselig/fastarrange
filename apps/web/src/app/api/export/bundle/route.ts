import { z } from 'zod';
import { buildArrangementZipBundle, sanitizeFilename } from '@/lib/music/pdf-exporter';

const BundleExportSchema = z.object({
  title: z.string().default('FastArrange Arrangement'),
  composer: z.string().optional(),
  fullScoreTransposedXml: z.string().min(20),
  fullScoreConcertXml: z.string().min(20),
  fullScoreTransposedMxlBase64: z.string().min(10),
  midiBase64: z.string().min(10),
  parts: z.array(
    z.object({
      partId: z.string(),
      name: z.string(),
      musicXml: z.string(),
      mxlBase64: z.string(),
    })
  ),
});

export async function POST(request: Request) {
  try {
    const body = BundleExportSchema.parse(await request.json());
    const zipBuffer = await buildArrangementZipBundle(body);
    const safeFile = sanitizeFilename(body.title);
    return new Response(new Uint8Array(zipBuffer), {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${safeFile}-complete-pack.zip"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('Bundle export failed:', err);
    return Response.json(
      { error: err instanceof Error ? err.message : 'Bundle export failed' },
      { status: 500 }
    );
  }
}
