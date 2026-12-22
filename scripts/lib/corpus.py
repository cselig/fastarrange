from __future__ import annotations

from dataclasses import dataclass
from music21 import corpus, converter, stream
from .models import CorpusHit


@dataclass(frozen=True)
class CuratedWork:
    id: str
    title: str
    composer: str
    category: str
    keywords: tuple[str, ...]
    summary: str
    abc: str


# Authentic public-domain melodies & harmonies (ABC notation) for beloved carols & classical themes
# so common repertoire always has 100% note-accurate symbolic sources even offline.
CURATED_WORKS: dict[str, CuratedWork] = {
    "curated:silent-night": CuratedWork(
        id="curated:silent-night",
        title="Silent Night (Stille Nacht)",
        composer="Franz Xaver Gruber (1818)",
        category="Christmas Carol",
        keywords=("silent night", "stille nacht", "christmas", "carol", "gruber"),
        summary="Traditional 6/8 Christmas carol in Bb major (or C major), lyrical lullaby texture with I-V-IV-I harmony.",
        abc="""X:1
T:Silent Night
C:Franz Xaver Gruber
M:6/8
L:1/8
Q:3/8=54
K:C
"C"G3/2A/2G E3 | "C"G3/2A/2G E3 | "G7"d2d B3 | "C"c2c G3 |
"F"A2A c3/2B/2A | "C"G3/2A/2G E3 | "F"A2A c3/2B/2A | "C"G3/2A/2G E3 |
"G7"d2d f3/2d/2B | "C"c3 e3 | "C"c3/2G/2E "G7"G3/2F/2D | "C"C6 |]
""",
    ),
    "curated:jingle-bells": CuratedWork(
        id="curated:jingle-bells",
        title="Jingle Bells",
        composer="James Lord Pierpont (1857)",
        category="Christmas Carol",
        keywords=("jingle bells", "christmas", "carol", "pierpont", "holiday"),
        summary="Upbeat 4/4 holiday classic in G major, bright rhythmic chorus and verse with classic I-IV-V7-I progression.",
        abc="""X:1
T:Jingle Bells
C:James Lord Pierpont
M:4/4
L:1/4
Q:1/4=126
K:G
"G"B B B2 | "G"B B B2 | "G"B d G3/2 A/2 | "G"B4 |
"C"c c c3/2 c/2 | "G"c B B B/2B/2 | "A7"B A A B | "D7"A2 d2 |
"G"B B B2 | "G"B B B2 | "G"B d G3/2 A/2 | "G"B4 |
"C"c c c3/2 c/2 | "G"c B B B/2B/2 | "D7"d d c A | "G"G4 |]
""",
    ),
    "curated:joy-to-the-world": CuratedWork(
        id="curated:joy-to-the-world",
        title="Joy to the World",
        composer="Lowell Mason / George Frideric Handel (1839)",
        category="Christmas Carol",
        keywords=("joy to the world", "christmas", "carol", "handel", "mason"),
        summary="Festive 2/4 Christmas hymn in D major featuring the iconic descending major scale opening and buoyant polyphonic echoes.",
        abc="""X:1
T:Joy to the World
C:Lowell Mason
M:2/4
L:1/8
Q:1/4=96
K:D
"D"d2 c3/2B/2 | "D"A3 G | "G"F2 "A7"E2 | "D"D3 A |
"G"B3 B | "A7"c3 c | "D"d4 | "D"d3 d |
"D"dc BA | "D"A3/2G/2 Fd | "D"dc BA | "D"A3/2G/2 FF |
"D"FF FF/2G/2 | "A7"A3 G/2F/2 | "A7"EE EE/2F/2 | "A7"G3 F/2E/2 |
"D"D d2 B | "D"A3/2G/2 "G"FG | "D"F2 "A7"E2 | "D"D4 |]
""",
    ),
    "curated:we-wish-you-a-merry-christmas": CuratedWork(
        id="curated:we-wish-you-a-merry-christmas",
        title="We Wish You a Merry Christmas",
        composer="Traditional English Carol",
        category="Christmas Carol",
        keywords=("we wish you a merry christmas", "merry christmas", "carol", "holiday"),
        summary="Lively 3/4 English carol in G major with sequential harmonic motion (I-IV-V/V-V-vi-ii-V-I).",
        abc="""X:1
T:We Wish You a Merry Christmas
C:Traditional
M:3/4
L:1/4
Q:1/4=132
K:G
D | "G"G G/2A/2 G/2F/2 | "C"E E E | "A7"A A/2B/2 A/2G/2 | "D7"F D D |
"B7"B B/2c/2 B/2A/2 | "Em"G E D/2D/2 | "C"E "A7"A "D7"F | "G"G2 D |
"G"G G G | "D"F2 F | "G"G F E | "D"D2 A |
"G"B A G | "D"d D D/2D/2 | "C"E "A7"A "D7"F | "G"G2 |]
""",
    ),
    "curated:hark-the-herald": CuratedWork(
        id="curated:hark-the-herald",
        title="Hark! The Herald Angels Sing",
        composer="Felix Mendelssohn (1840)",
        category="Christmas Carol",
        keywords=("hark the herald", "angels sing", "mendelssohn", "christmas", "carol"),
        summary="Majestic 4/4 festive carol by Mendelssohn in G major, suited to brass, strings, or choral harmonization.",
        abc="""X:1
T:Hark! The Herald Angels Sing
C:Felix Mendelssohn
M:4/4
L:1/4
Q:1/4=112
K:G
"G"D G G3/2 F/2 | "G"G B "D"B A | "G"d d d3/2 c/2 | "D"B A B2 |
"G"D G G3/2 F/2 | "G"G B "D"B A | "D"d A A3/2 F/2 | "A7"F E "D"D2 |
"G"d d d G | "C"c B "D"B A | "G"d d d G | "C"c B "D"B A |
"C"e e e d | "G"c B "C"c2 | "D7"A B/2c/2 d3/2 G/2 | "D7"G A "G"B2 |
"C"e3/2 e/2 e d | "G"c B "C"c2 | "D7"A B/2c/2 d3/2 G/2 | "D7"G A "G"G2 |]
""",
    ),
    "curated:deck-the-halls": CuratedWork(
        id="curated:deck-the-halls",
        title="Deck the Halls",
        composer="Traditional Welsh Air (Nos Galan)",
        category="Christmas Carol",
        keywords=("deck the halls", "christmas", "carol", "welsh", "fa la la"),
        summary="Joyful 4/4 traditional Welsh tune in F major with crisp dotted rhythms and lively 'fa la la' runs.",
        abc="""X:1
T:Deck the Halls
C:Traditional Welsh
M:4/4
L:1/8
Q:1/4=120
K:F
"F"c3 B A2 G2 | "F"F2 G2 A2 F2 | "C7"G A B G "F"A3 G | "C7"F2 E2 "F"F4 |
"F"c3 B A2 G2 | "F"F2 G2 A2 F2 | "C7"G A B G "F"A3 G | "C7"F2 E2 "F"F4 |
"C7"G3 A B2 G2 | "F"A3 B c2 G2 | "G7"A B c2 d e f2 | "C"e2 d2 c4 |
"F"c3 B A2 G2 | "F"F2 G2 A2 F2 | "Bb"d d d d "F"c3 B | "C7"A2 G2 "F"F4 |]
""",
    ),
    "curated:canon-in-d": CuratedWork(
        id="curated:canon-in-d",
        title="Canon in D",
        composer="Johann Pachelbel (c. 1680)",
        category="Classical",
        keywords=("canon in d", "pachelbel", "baroque", "classical", "wedding"),
        summary="Iconic Baroque ground bass progression (D-A-Bm-F#m-G-D-G-A) in 4/4 with imitative contrapuntal variations.",
        abc="""X:1
T:Canon in D
C:Johann Pachelbel
M:4/4
L:1/8
Q:1/4=72
K:D
"D"f4 "A"e4 | "Bm"d4 "F#m"c4 | "G"B4 "D"A4 | "G"B4 "A"c4 |
"D"d2 f2 "A"a2 g2 | "Bm"f2 d2 "F#m"f2 e2 | "G"d2 B2 "D"d2 A2 | "G"G2 B2 "A"A2 G2 |
"D"F2 A2 "A"A2 G2 | "Bm"F2 D2 "F#m"A2 c2 | "G"B2 d2 "D"A2 F2 | "G"G2 B2 "A"c2 A2 |
"D"d A f d "A"e c a e | "Bm"f d b f "F#m"c A f c | "G"B G d B "D"A F d A | "G"B G g B "A"A E c A |]
""",
    ),
    "curated:ode-to-joy": CuratedWork(
        id="curated:ode-to-joy",
        title="Ode to Joy (Symphony No. 9, Op. 125)",
        composer="Ludwig van Beethoven (1824)",
        category="Classical",
        keywords=("ode to joy", "beethoven", "symphony 9", "ninth", "classical"),
        summary="Triumphant 4/4 theme from Beethoven's 9th Symphony in D major; stepwise heroic melody ideal for layered crescendos.",
        abc="""X:1
T:Ode to Joy
C:Ludwig van Beethoven
M:4/4
L:1/4
Q:1/4=116
K:D
"D"F F G A | "A"A G F E | "D"D D E F | "D"F3/2 E/2 "A"E2 |
"D"F F G A | "A"A G F E | "D"D D E F | "A7"E3/2 D/2 "D"D2 |
"A"E E F D | "A"E F/2G/2 F D | "A"E F/2G/2 F E | "D"D E "A"A,2 |
"D"F F G A | "A"A G F E | "D"D D E F | "A7"E3/2 D/2 "D"D2 |]
""",
    ),
    "curated:greensleeves": CuratedWork(
        id="curated:greensleeves",
        title="Greensleeves (What Child Is This?)",
        composer="Traditional English (16th Century)",
        category="Folk / Christmas Carol",
        keywords=("greensleeves", "what child is this", "renaissance", "folk", "christmas"),
        summary="Expressive 6/8 Renaissance ballad in E minor / Dorian mode, also sung as the carol 'What Child Is This?'.",
        abc="""X:1
T:Greensleeves
C:Traditional
M:6/8
L:1/8
Q:3/8=56
K:Em
E | "Em"G2 A B3/2c/2B | "D"A2 F D3/2E/2F | "Em"G2 E E3/2^D/2E | "B7"F2 ^D B,2 E |
"Em"G2 A B3/2c/2B | "D"A2 F D3/2E/2F | "Em"G3/2F/2E "B7"^D3/2^C/2^D | "Em"E3 E3 |
"G"d3 d3/2c/2B | "D"A2 F D3/2E/2F | "Em"G2 E E3/2^D/2E | "B7"F2 ^D B,3 |
"G"d3 d3/2c/2B | "D"A2 F D3/2E/2F | "Em"G3/2F/2E "B7"^D3/2^C/2^D | "Em"E3 E3 |]
""",
    ),
    "curated:amazing-grace": CuratedWork(
        id="curated:amazing-grace",
        title="Amazing Grace",
        composer="Traditional (New Britain, 1835)",
        category="Hymn / Folk",
        keywords=("amazing grace", "hymn", "folk", "traditional"),
        summary="Soulful 3/4 pentatonic melody in G major with warm I-IV-I-V-vi-IV-V-I cadences.",
        abc="""X:1
T:Amazing Grace
C:Traditional
M:3/4
L:1/4
Q:1/4=84
K:G
D | "G"G2 B/2G/2 | "G"B2 A | "C"G2 E | "G"D2 D |
"G"G2 B/2G/2 | "G"B2 A | "D7"d3 | "D7"d2 B |
"G"d3/2 B/2 d/2B/2 | "G"G2 D | "C"E3/2 G/2 G/2E/2 | "G"D2 D |
"Em"G2 B/2G/2 | "G"B2 "D7"A | "G"G3 | "G"G2 |]
""",
    ),
    "curated:auld-lang-syne": CuratedWork(
        id="curated:auld-lang-syne",
        title="Auld Lang Syne",
        composer="Traditional Scottish",
        category="Folk / Holiday",
        keywords=("auld lang syne", "new year", "scottish", "traditional", "folk"),
        summary="Warm 4/4 Scottish folk anthem in F major with lyrical dotted rhythms and singable pentatonic lines.",
        abc="""X:1
T:Auld Lang Syne
C:Traditional Scottish
M:4/4
L:1/4
Q:1/4=96
K:F
C | "F"F3/2 F/2 F A | "C7"G3/2 F/2 G A | "F"F3/2 F/2 A c | "Bb"d3 d |
"F"c3/2 A/2 A F | "C7"G3/2 F/2 G A | "Dm"F3/2 D/2 "Bb"D C | "F"F3 d |
"F"c3/2 A/2 A F | "C7"G3/2 F/2 G d | "F"c3/2 A/2 A c | "Bb"d3 f |
"F"c3/2 A/2 A F | "C7"G3/2 F/2 G A | "Dm"F3/2 D/2 "Bb"D C | "F"F3 |]
""",
    ),
    "curated:fur-elise": CuratedWork(
        id="curated:fur-elise",
        title="Für Elise (Bagatelle No. 25, WoO 59)",
        composer="Ludwig van Beethoven (1810)",
        category="Classical",
        keywords=("fur elise", "für elise", "beethoven", "bagatelle", "classical"),
        summary="Beloved 3/8 Romantic bagatelle in A minor featuring the chromatic E-D#-E motif and flowing arpeggiated accompaniment.",
        abc="""X:1
T:Fur Elise
C:Ludwig van Beethoven
M:3/8
L:1/16
Q:3/8=56
K:Am
e^d | "Am"e^de B=dc | "Am"A2 z CEA | "E7"B2 z E^GB | "Am"c2 z Ee^d |
"Am"e^de B=dc | "Am"A2 z CEA | "E7"B2 z EcB | "Am"A2 z Bcd |
"C"e3 Gfe | "G"d3 Fed | "Am"c3 Edc | "E7"B2 z Ee^d |
"Am"e^de B=dc | "Am"A2 z CEA | "E7"B2 z EcB | "Am"A4 |]
""",
    ),
    "curated:o-come-all-ye-faithful": CuratedWork(
        id="curated:o-come-all-ye-faithful",
        title="O Come, All Ye Faithful (Adeste Fideles)",
        composer="John Francis Wade (1751)",
        category="Christmas Carol",
        keywords=("o come all ye faithful", "adeste fideles", "christmas", "carol", "hymn"),
        summary="Grand 4/4 Christmas hymn in G major building from stately verses to the soaring 'O come, let us adore Him' refrain.",
        abc="""X:1
T:O Come, All Ye Faithful
C:John Francis Wade
M:4/4
L:1/4
Q:1/4=104
K:G
G | "G"G2 D G | "D"A2 D2 | "G"B A "C"B c | "G"B2 "D"A G |
"Em"G2 "D"F E | "D"F G A B | "D"F2 "A7"E3/2 D/2 | "D"D3 z |
"G"d2 c B | "C"c2 "G"B2 | "Am"A B "G"G A | "D"F3/2 E/2 D G |
"G"G F G A | "G"G2 D B | "G"B A "D"B c | "G"B2 "D"A B |
"C"c B "G"A G | "D"F2 "G"G "C"c | "G"B2 "D7"A3/2 G/2 | "G"G3 |]
""",
    ),
}


def search_corpus(query: str, limit: int = 8) -> list[CorpusHit]:
    q = query.strip().lower()
    if not q:
        return []
    tokens = [t for t in q.replace(",", " ").replace("'", "").split() if len(t) > 1]
    scored: list[tuple[int, CorpusHit]] = []

    # 1. Search curated public-domain collection first
    for work in CURATED_WORKS.values():
        haystack = f"{work.title} {work.composer} {work.category} {' '.join(work.keywords)}".lower()
        score = 0
        if q in haystack:
            score += 100
        for kw in work.keywords:
            if kw in q or q in kw:
                score += 60
        for tok in tokens:
            if tok in haystack:
                score += 20
        if score > 0:
            scored.append(
                (
                    score,
                    CorpusHit(
                        id=work.id,
                        source="curated-public-domain",
                        title=work.title,
                        composer=work.composer,
                        category=work.category,
                        format="abc",
                        summary=work.summary,
                    ),
                )
            )

    # 2. Search music21's built-in corpus (Bach, Mozart, Beethoven, Handel, folk, etc.)
    try:
        m21_results = corpus.search(q)
        seen_paths: set[str] = set()
        for entry in list(m21_results)[: max(limit * 2, 12)]:
            rel = str(entry.sourcePath)
            if rel in seen_paths:
                continue
            seen_paths.add(rel)
            md = entry.metadata
            title = (md.title or md.movementName or rel.split("/")[-1]) if md else rel.split("/")[-1]
            composer = (md.composer or "Unknown Composer") if md else "Unknown Composer"
            hit_score = 45
            if q in str(title).lower() or q in str(composer).lower():
                hit_score += 30
            scored.append(
                (
                    hit_score,
                    CorpusHit(
                        id=f"m21:{rel}",
                        source="music21-corpus",
                        title=str(title),
                        composer=str(composer),
                        category="music21 Public Domain Corpus",
                        format=rel.split(".")[-1] if "." in rel else "xml",
                        summary=f"Built-in music21 corpus work ({rel})",
                    ),
                )
            )
    except Exception:
        # Keep search resilient if music21 metadata cache isn't warmed yet
        pass

    scored.sort(key=lambda item: item[0], reverse=True)
    return [hit for _, hit in scored[:limit]]


def load_corpus_score(corpus_id: str) -> tuple[stream.Score, str, str]:
    if corpus_id in CURATED_WORKS:
        work = CURATED_WORKS[corpus_id]
        parsed = converter.parseData(work.abc, format="abc")
        score = parsed if isinstance(parsed, stream.Score) else stream.Score([parsed])
        return score, work.title, work.composer

    if corpus_id.startswith("m21:"):
        rel = corpus_id[4:]
        parsed = corpus.parse(rel)
        score = parsed if isinstance(parsed, stream.Score) else stream.Score([parsed])
        title = (
            score.metadata.title
            if score.metadata and score.metadata.title
            else rel.split("/")[-1]
        )
        composer = (
            score.metadata.composer
            if score.metadata and score.metadata.composer
            else "Traditional / Classical"
        )
        return score, str(title), str(composer)

    raise ValueError(f"Unknown corpusId: {corpus_id}")
