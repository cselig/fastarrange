import { z } from 'zod';
import { convertToMscz } from '@/lib/clients/music-engine';
import { sanitizeFilename } from '@/lib/music/pdf-exporter';

const MsczRequestSchema = z.object({
  musicXml: z.string().min(20),
  filename: z.string().default('arrangement'),
});

export async function POST(request: Request) {
  try {
    const body = MsczRequestSchema.parse(await request.json());
    const result = await convertToMscz(body.musicXml, body.filename);
    if (!result.available || !result.msczBase64) {
      return Response.json(
        { available: result.available, message: result.message },
        { status: 501 }
      );
    }
    const safeFile = sanitizeFilename(body.filename);
    const bytes = Buffer.from(result.msczBase64, 'base64');
    return new Response(new Uint8Array(bytes), {
      headers: {
        'Content-Type': 'application/x-musescore',
        'Content-Disposition': `attachment; filename="${safeFile}.mscz"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('MSCZ export failed:', err);
    return Response.json(
      { error: err instanceof Error ? err.message : 'MSCZ conversion failed' },
      { status: 500 }
    );
  }
}
