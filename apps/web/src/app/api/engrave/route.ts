import { z } from 'zod';
import { engraveMusicXmlToSvgs } from '@/lib/music/verovio-engraver';

const EngraveRequestSchema = z.object({
  musicXml: z.string().min(20),
  mode: z.enum(['screen', 'print']).default('screen'),
  scale: z.number().int().min(20).max(80).optional(),
});

export async function POST(request: Request) {
  try {
    const body = EngraveRequestSchema.parse(await request.json());
    const result = await engraveMusicXmlToSvgs(body.musicXml, {
      mode: body.mode,
      scale: body.scale,
    });
    return Response.json(result);
  } catch (err) {
    console.error('Verovio engraving failed:', err);
    return Response.json(
      { error: err instanceof Error ? err.message : 'Engraving failed' },
      { status: 400 }
    );
  }
}
