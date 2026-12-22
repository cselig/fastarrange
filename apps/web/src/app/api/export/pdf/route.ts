import { z } from 'zod';
import { renderMusicXmlToPdfBuffer, sanitizeFilename } from '@/lib/music/pdf-exporter';

const PdfExportSchema = z.object({
  musicXml: z.string().min(20),
  title: z.string().default('FastArrange Arrangement'),
  composer: z.string().optional(),
  filename: z.string().optional(),
});

export async function POST(request: Request) {
  try {
    const body = PdfExportSchema.parse(await request.json());
    const pdfBuffer = await renderMusicXmlToPdfBuffer(body.musicXml, {
      title: body.title,
      author: body.composer,
    });
    const safeFile = sanitizeFilename(body.filename || body.title);
    return new Response(new Uint8Array(pdfBuffer), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${safeFile}.pdf"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('PDF export failed:', err);
    return Response.json(
      { error: err instanceof Error ? err.message : 'PDF generation failed' },
      { status: 500 }
    );
  }
}
