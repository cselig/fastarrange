import { describe, expect, it } from 'vitest';
import { ScoreIRSchema } from '@/lib/ai/schemas';
import { ENSEMBLE_PRESETS, INSTRUMENT_MAP, INSTRUMENTS } from '@/lib/music/instruments';
import { renderMusicXmlToPdfBuffer, sanitizeFilename } from '@/lib/music/pdf-exporter';
import { engraveMusicXmlToSvgs } from '@/lib/music/verovio-engraver';

const MINIMAL_MUSICXML = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="3.1">
  <work><work-title>Test Carol</work-title></work>
  <part-list>
    <score-part id="P1"><part-name>Violin</part-name></score-part>
  </part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>1</divisions>
        <key><fifths>0</fifths></key>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <clef><sign>G</sign><line>2</line></clef>
      </attributes>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><type>quarter</type></note>
      <note><pitch><step>E</step><octave>4</octave></pitch><duration>1</duration><type>quarter</type></note>
      <note><pitch><step>G</step><octave>4</octave></pitch><duration>1</duration><type>quarter</type></note>
      <note><pitch><step>C</step><octave>5</octave></pitch><duration>1</duration><type>quarter</type></note>
    </measure>
  </part>
</score-partwise>`;

describe('Instrument catalog & schemas', () => {
  it('contains all ensemble preset instruments', () => {
    expect(INSTRUMENTS.length).toBeGreaterThanOrEqual(35);
    for (const preset of ENSEMBLE_PRESETS) {
      for (const inst of preset.instruments) {
        expect(INSTRUMENT_MAP.has(inst.instrumentId)).toBe(true);
      }
    }
  });

  it('validates ScoreIR schema cleanly', () => {
    const parsed = ScoreIRSchema.parse({
      title: 'Silent Night',
      keySignature: 'Bb major',
      timeSignature: '6/8',
      tempoBpm: 72,
      parts: [
        {
          id: 'vln-1',
          instrumentId: 'violin',
          name: 'Violin',
          role: 'melody',
          measures: [
            {
              number: 1,
              chordSymbols: ['Bb'],
              events: [
                { pitches: ['F4'], duration: 'dotted-eighth' },
                { pitches: ['G4'], duration: 'sixteenth' },
                { pitches: ['F4'], duration: 'eighth' },
                { pitches: ['D4'], duration: 'dotted-quarter' },
              ],
            },
          ],
        },
      ],
    });
    expect(parsed.parts[0].measures[0].events).toHaveLength(4);
  });

  it('sanitizes filenames safely', () => {
    expect(sanitizeFilename("Pachelbel's Canon in D!")).toBe('pachelbel-s-canon-in-d');
  });
});

describe('Verovio engraving and vector PDF export', () => {
  it('engraves MusicXML to SMuFL SVG pages', async () => {
    const engraved = await engraveMusicXmlToSvgs(MINIMAL_MUSICXML, { mode: 'screen' });
    expect(engraved.pageCount).toBeGreaterThanOrEqual(1);
    expect(engraved.svgs[0]).toContain('<svg');
    expect(engraved.svgs[0]).toContain('Test Carol');
  });

  it('renders MusicXML to a valid vector PDF buffer', async () => {
    const pdf = await renderMusicXmlToPdfBuffer(MINIMAL_MUSICXML, {
      title: 'Test Carol',
      author: 'Traditional',
    });
    expect(pdf.byteLength).toBeGreaterThan(2000);
    expect(pdf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
  });
});
