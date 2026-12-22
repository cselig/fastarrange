const USER_AGENT = 'FastArrange/0.1 (AI Music Arranger; public-domain research)';

export interface ArchiveCandidate {
  source: 'cpdl' | 'thesession' | 'openscore' | 'musicbrainz';
  title: string;
  composer?: string;
  url: string;
  symbolicUrl?: string;
  abcText?: string;
  format?: string;
  notes: string;
}

async function safeFetchJson<T>(url: string, timeoutMs = 6000): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Searches Choral Public Domain Library (CPDL / ChoralWiki) via MediaWiki API.
 * Rich source of public-domain Christmas carols, hymns, and choral arrangements.
 */
export async function searchCpdl(query: string, limit = 4): Promise<ArchiveCandidate[]> {
  const searchUrl =
    `https://www.cpdl.org/wiki/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}` +
    `&srlimit=${limit}&format=json`;
  const data = await safeFetchJson<{
    query?: { search?: { title: string; snippet: string }[] };
  }>(searchUrl);

  const hits = data?.query?.search ?? [];
  const results: ArchiveCandidate[] = [];

  for (const hit of hits.slice(0, 3)) {
    const pageUrl = `https://www.cpdl.org/wiki/index.php/${encodeURIComponent(hit.title.replace(/ /g, '_'))}`;
    let symbolicUrl: string | undefined;
    let format: string | undefined;

    // Inspect page links for attached .mxl / .xml / .mid files
    const extLinksUrl =
      `https://www.cpdl.org/wiki/api.php?action=parse&page=${encodeURIComponent(hit.title)}` +
      `&prop=externallinks|images&format=json`;
    const parsed = await safeFetchJson<{
      parse?: { externallinks?: string[]; images?: string[] };
    }>(extLinksUrl, 4000);

    const extLinks = parsed?.parse?.externallinks ?? [];
    for (const link of extLinks) {
      const lower = link.toLowerCase();
      if (lower.endsWith('.mxl') || lower.endsWith('.musicxml') || lower.endsWith('.xml')) {
        symbolicUrl = link;
        format = 'musicxml';
        break;
      }
      if (!symbolicUrl && (lower.endsWith('.mid') || lower.endsWith('.midi'))) {
        symbolicUrl = link;
        format = 'midi';
      }
    }

    const cleanSnippet = hit.snippet.replace(/<[^>]+>/g, '').trim();
    results.push({
      source: 'cpdl',
      title: hit.title,
      url: pageUrl,
      symbolicUrl,
      format,
      notes: cleanSnippet || 'Choral Public Domain Library entry',
    });
  }

  return results;
}

/**
 * Searches TheSession.org JSON API for traditional/folk melodies in clean ABC notation.
 */
export async function searchTheSession(query: string, limit = 3): Promise<ArchiveCandidate[]> {
  const url = `https://thesession.org/tunes/search?q=${encodeURIComponent(query)}&format=json`;
  const data = await safeFetchJson<{
    tunes?: { id: number; name: string; type: string; url: string }[];
  }>(url);

  const tunes = data?.tunes?.slice(0, limit) ?? [];
  const results: ArchiveCandidate[] = [];

  for (const tune of tunes) {
    let abcText: string | undefined;
    if (results.length === 0) {
      const detail = await safeFetchJson<{
        name?: string;
        type?: string;
        settings?: { key: string; abc: string }[];
      }>(`https://thesession.org/tunes/${tune.id}?format=json`, 4500);
      const firstSetting = detail?.settings?.[0];
      if (firstSetting?.abc) {
        const meterMap: Record<string, string> = {
          jig: '6/8',
          reel: '4/4',
          waltz: '3/4',
          polka: '2/4',
          hornpipe: '4/4',
          'slip jig': '9/8',
          march: '4/4',
          air: '4/4',
        };
        const meterStr = meterMap[tune.type?.toLowerCase()] ?? '4/4';
        abcText = [
          'X:1',
          `T:${tune.name}`,
          `M:${meterStr}`,
          'L:1/8',
          `K:${firstSetting.key || 'Gmaj'}`,
          firstSetting.abc,
        ].join('\n');
      }
    }

    results.push({
      source: 'thesession',
      title: tune.name,
      composer: 'Traditional',
      url: tune.url || `https://thesession.org/tunes/${tune.id}`,
      abcText,
      format: abcText ? 'abc' : undefined,
      notes: `Traditional ${tune.type} from TheSession.org`,
    });
  }

  return results;
}

/**
 * Searches OpenScore (Lieder & StringQuartets) and MutopiaProject GitHub repositories for CC0/public-domain scores.
 */
export async function searchOpenScoreRepos(query: string, limit = 3): Promise<ArchiveCandidate[]> {
  const ghQuery = `${query} repo:OpenScore/Lieder OR repo:OpenScore/StringQuartets OR repo:MutopiaProject/MutopiaProject`;
  const url = `https://api.github.com/search/code?q=${encodeURIComponent(ghQuery)}&per_page=${limit}`;
  const data = await safeFetchJson<{
    items?: {
      name: string;
      path: string;
      html_url: string;
      repository: { full_name: string };
    }[];
  }>(url, 5000);

  const items = data?.items ?? [];
  return items.map((item) => {
    const lower = item.name.toLowerCase();
    const isSymbolic = lower.endsWith('.mxl') || lower.endsWith('.musicxml') || lower.endsWith('.mid') || lower.endsWith('.xml');
    const rawUrl = isSymbolic
      ? item.html_url
          .replace('https://github.com/', 'https://raw.githubusercontent.com/')
          .replace('/blob/', '/')
      : undefined;
    return {
      source: 'openscore' as const,
      title: item.path.split('/').slice(-2).join(' — '),
      url: item.html_url,
      symbolicUrl: rawUrl,
      format: isSymbolic ? lower.split('.').pop() : undefined,
      notes: `Found in open public-domain repository ${item.repository.full_name}`,
    };
  });
}

/**
 * Queries MusicBrainz public Work API for canonical work title, composer, composition era, and tags.
 */
export async function searchMusicBrainz(query: string, limit = 4): Promise<ArchiveCandidate[]> {
  const url = `https://musicbrainz.org/ws/2/work?query=${encodeURIComponent(query)}&limit=${limit}&fmt=json`;
  const data = await safeFetchJson<{
    works?: {
      id: string;
      title: string;
      type?: string;
      disambiguation?: string;
      relations?: { type: string; artist?: { name: string } }[];
      tags?: { name: string }[];
    }[];
  }>(url, 5500);

  const works = data?.works ?? [];
  return works.map((w) => {
    const composerRel = w.relations?.find((r) => r.type === 'composer' && r.artist?.name);
    const tags = (w.tags ?? []).slice(0, 5).map((t) => t.name).join(', ');
    return {
      source: 'musicbrainz' as const,
      title: w.title,
      composer: composerRel?.artist?.name,
      url: `https://musicbrainz.org/work/${w.id}`,
      notes: [w.type, w.disambiguation, tags ? `Tags: ${tags}` : ''].filter(Boolean).join(' · ') || 'MusicBrainz canonical work record',
    };
  });
}
