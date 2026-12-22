import { getProviderStatus } from '@/lib/ai/provider';
import { getEngineHealth } from '@/lib/clients/music-engine';

export async function GET() {
  const provider = getProviderStatus();
  let engine: {
    online: boolean;
    music21Version?: string;
    musescoreCliAvailable?: boolean;
    error?: string;
  };

  try {
    const health = await getEngineHealth();
    engine = {
      online: true,
      music21Version: health.music21Version,
      musescoreCliAvailable: health.musescoreCliAvailable,
    };
  } catch (err) {
    console.error('Music engine health check failed:', err);
    engine = {
      online: false,
      error: err instanceof Error ? err.message : 'Music engine unreachable',
    };
  }

  return Response.json({
    provider,
    engine,
  });
}
