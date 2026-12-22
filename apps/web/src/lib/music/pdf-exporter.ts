import JSZip from 'jszip';
import PDFDocument from 'pdfkit';
import SVGtoPDF from 'svg-to-pdfkit';
import { engraveMusicXmlToSvgs } from './verovio-engraver';

// US Letter in PDF points (72 pt/in)
const LETTER_WIDTH = 612;
const LETTER_HEIGHT = 792;

function mapSvgFontToPdfStandard(family: string, bold: boolean, italic: boolean): string {
  const lower = (family || '').toLowerCase();
  const isSans = lower.includes('sans') || lower.includes('helvetica') || lower.includes('arial');
  if (isSans) {
    if (bold && italic) return 'Helvetica-BoldOblique';
    if (bold) return 'Helvetica-Bold';
    if (italic) return 'Helvetica-Oblique';
    return 'Helvetica';
  }
  if (bold && italic) return 'Times-BoldItalic';
  if (bold) return 'Times-Bold';
  if (italic) return 'Times-Italic';
  return 'Times-Roman';
}

/**
 * Normalizes Verovio SVG slightly for svg-to-pdfkit compatibility:
 * - Ensures explicit width/height attributes matching viewBox so svg-to-pdfkit scales cleanly
 * - Strips unsupported CSS rules that PDFKit ignores
 */
function normalizeVerovioSvgForPdf(svg: string): string {
  let out = svg;
  // Ensure xmlns:xlink is present if xlink:href is used
  if (out.includes('xlink:href') && !out.includes('xmlns:xlink')) {
    out = out.replace('<svg ', '<svg xmlns:xlink="http://www.w3.org/1999/xlink" ');
  }
  // Convert SVG2 bare href="#..." on <use> tags to xlink:href="#..." for svg-to-pdfkit
  out = out.replace(/<use([^>]*?)\shref="#/g, '<use$1 xlink:href="#');
  // Replace CSS currentColor with explicit black for non-browser SVG-to-PDF rendering
  out = out.replace(/currentColor/g, '#000000');
  // Verovio applies stroke via <style> CSS on staff lines, barlines, stems, and ledger lines;
  // svg-to-pdfkit ignores <style> blocks in Node.js, so inline stroke="#000000" wherever stroke-width is present.
  out = out.replace(
    /<(path|line|polyline|polygon|rect)((?:(?!stroke=)[^>])*?stroke-width=[^>]*?)(\/?>)/g,
    '<$1$2 stroke="#000000"$3'
  );
  return out;
}

export async function renderMusicXmlToPdfBuffer(
  musicXml: string,
  meta?: { title?: string; author?: string }
): Promise<Buffer> {
  const engraved = await engraveMusicXmlToSvgs(musicXml, { mode: 'print', scale: 40 });

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'LETTER',
      margin: 0,
      info: {
        Title: meta?.title || 'FastArrange Arrangement',
        Author: meta?.author || 'FastArrange AI',
        Creator: 'FastArrange + Verovio',
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err: Error) => reject(err));

    try {
      for (let i = 0; i < engraved.svgs.length; i += 1) {
        if (i > 0) {
          doc.addPage({ size: 'LETTER', margin: 0 });
        }
        const normalizedSvg = normalizeVerovioSvgForPdf(engraved.svgs[i]);
        SVGtoPDF(doc, normalizedSvg, 0, 0, {
          width: LETTER_WIDTH,
          height: LETTER_HEIGHT,
          preserveAspectRatio: 'xMidYMin meet',
          assumePt: true,
          fontCallback: mapSvgFontToPdfStandard,
        });
      }
      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

export function sanitizeFilename(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'arrangement'
  );
}

export async function buildArrangementZipBundle(params: {
  title: string;
  composer?: string;
  fullScoreTransposedXml: string;
  fullScoreConcertXml: string;
  fullScoreTransposedMxlBase64: string;
  midiBase64: string;
  parts: {
    partId: string;
    name: string;
    musicXml: string;
    mxlBase64: string;
  }[];
}): Promise<Buffer> {
  const zip = new JSZip();
  const base = sanitizeFilename(params.title);

  // Full score PDF (transposed)
  const fullPdf = await renderMusicXmlToPdfBuffer(params.fullScoreTransposedXml, {
    title: `${params.title} — Full Score`,
    author: params.composer,
  });
  zip.file(`${base}-full-score.pdf`, fullPdf);

  // MuseScore-compatible compressed MusicXML (.mxl) & uncompressed (.musicxml)
  zip.file(`${base}-full-score.mxl`, Buffer.from(params.fullScoreTransposedMxlBase64, 'base64'));
  zip.file(`${base}-full-score.musicxml`, params.fullScoreTransposedXml);
  zip.file(`${base}-concert-score.musicxml`, params.fullScoreConcertXml);
  zip.file(`${base}.mid`, Buffer.from(params.midiBase64, 'base64'));

  // Individual instrument part PDFs + .mxl files
  const partsFolder = zip.folder('parts');
  if (partsFolder) {
    for (const part of params.parts) {
      const partSlug = sanitizeFilename(part.name);
      const partPdf = await renderMusicXmlToPdfBuffer(part.musicXml, {
        title: `${params.title} — ${part.name}`,
        author: params.composer,
      });
      partsFolder.file(`${base}-${partSlug}.pdf`, partPdf);
      partsFolder.file(`${base}-${partSlug}.mxl`, Buffer.from(part.mxlBase64, 'base64'));
    }
  }

  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
