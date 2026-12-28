#!/usr/bin/env node
/**
 * FastArrange Verovio WASM -> Vector PDF Engraver CLI.
 *
 * Usage:
 *   Single file:  node scripts/engrave.mjs <input.musicxml> <output.pdf> [--scale 40] [--png]
 *   Batch folder: node scripts/engrave.mjs --dir <output_dir> [--scale 40] [--png]
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import createVerovioModule from 'verovio/wasm';
import { VerovioToolkit } from 'verovio/esm';
import PDFDocument from 'pdfkit';
import SVGtoPDF from 'svg-to-pdfkit';

const LETTER_WIDTH = 612;
const LETTER_HEIGHT = 792;

function mapSvgFont(family, bold, italic) {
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

function placeChordsNearStaff(svg) {
  // In Verovio, chord symbols (<g class="harm">) are sometimes stacked above
  // tempo markings (<g class="tempo">) and rehearsal marks (<g class="reh">),
  // leaving a large gap between chord symbols and the staff on system 1.
  // Swap their vertical bands per system whenever tempo/reh sits below harm.
  const systemRe = /<g\b[^>]*\bclass="system"[^>]*>/g;
  const starts = [];
  let m;
  while ((m = systemRe.exec(svg)) !== null) {
    starts.push(m.index);
  }
  if (starts.length === 0) return svg;

  // Split SVG into system slices by matching balanced <g>...</g> tags
  const parts = [];
  let cursor = 0;
  for (const start of starts) {
    if (start < cursor) continue;
    let depth = 0;
    let pos = start;
    const tagRe = /<\/?g\b[^>]*>/g;
    tagRe.lastIndex = start;
    let tm;
    let end = svg.length;
    while ((tm = tagRe.exec(svg)) !== null) {
      if (tm[0].startsWith('</g')) {
        depth -= 1;
        if (depth === 0) {
          end = tm.index + tm[0].length;
          break;
        }
      } else if (!tm[0].endsWith('/>')) {
        depth += 1;
      }
      pos = tm.index;
    }
    parts.push(svg.slice(cursor, start));
    parts.push(reorderSystemBands(svg.slice(start, end)));
    cursor = end;
  }
  parts.push(svg.slice(cursor));
  return parts.join('');
}

function getElementYRange(snippet) {
  let minY = Infinity;
  let maxY = -Infinity;
  // Check <rect y="..." height="...">
  for (const rm of snippet.matchAll(/<rect\b[^>]*\by="(-?\d+(?:\.\d+)?)"[^>]*\bheight="(\d+(?:\.\d+)?)"/g)) {
    const y = Number(rm[1]);
    const h = Number(rm[2]);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y + h);
  }
  // Check <text ... y="..."> (baseline; approximate cap height ~550 Verovio units)
  for (const tm of snippet.matchAll(/<text\b[^>]*\by="(-?\d+(?:\.\d+)?)"/g)) {
    const y = Number(tm[1]);
    minY = Math.min(minY, y - 550);
    maxY = Math.max(maxY, y);
  }
  return minY < Infinity ? { minY, maxY } : null;
}

function extractBalancedGroupsByClass(chunk, className) {
  const results = [];
  const openRe = new RegExp(`<g\\b[^>]*\\bclass="${className}(?:\\s|")[^>]*>`, 'g');
  let m;
  while ((m = openRe.exec(chunk)) !== null) {
    let depth = 0;
    const tagRe = /<\/?g\b[^>]*>/g;
    tagRe.lastIndex = m.index;
    let tm;
    let end = chunk.length;
    while ((tm = tagRe.exec(chunk)) !== null) {
      if (tm[0].startsWith('</g')) {
        depth -= 1;
        if (depth === 0) {
          end = tm.index + tm[0].length;
          break;
        }
      } else if (!tm[0].endsWith('/>')) {
        depth += 1;
      }
    }
    results.push({ start: m.index, end, text: chunk.slice(m.index, end) });
    openRe.lastIndex = end;
  }
  return results;
}

function shiftGroupY(groupXml, dy) {
  if (!dy) return groupXml;
  const rounded = Math.round(dy);
  // Shift all explicit y="..." attributes inside <text>, <tspan>, <rect>, <use>
  return groupXml.replace(/\by="(-?\d+(?:\.\d+)?)"/g, (_, val) => `y="${Math.round(Number(val) + rounded)}"`);
}

function reorderSystemBands(sysXml) {
  const harms = extractBalancedGroupsByClass(sysXml, 'harm');
  if (harms.length === 0) return sysXml;

  // Find first staff top line Y in this system
  const staffMatch = sysXml.match(/<g\b[^>]*\bclass="staff"[^>]*>[\s\S]*?<path\b[^>]*\bd="M\d+\s+(\d+)/);
  const staffTopY = staffMatch ? Number(staffMatch[1]) : Infinity;

  let harmMaxY = -Infinity;
  let harmMinY = Infinity;
  for (const h of harms) {
    const r = getElementYRange(h.text);
    if (r) {
      harmMinY = Math.min(harmMinY, r.minY);
      harmMaxY = Math.max(harmMaxY, r.maxY);
    }
  }
  if (!Number.isFinite(harmMaxY)) return sysXml;

  // Find tempo / reh elements that sit between harm and the staff
  const betweenItems = [];
  for (const cls of ['tempo', 'reh']) {
    for (const item of extractBalancedGroupsByClass(sysXml, cls)) {
      const r = getElementYRange(item.text);
      if (r && r.maxY > harmMaxY + 150 && r.maxY < staffTopY) {
        betweenItems.push({ ...item, ...r });
      }
    }
  }
  if (betweenItems.length === 0) return sysXml;

  const betweenMaxY = Math.max(...betweenItems.map((i) => i.maxY));
  const harmDy = betweenMaxY - harmMaxY;
  const newHarmTopY = harmMinY + harmDy;
  const gap = 220;
  const betweenDy = (newHarmTopY - gap) - betweenMaxY;

  // Apply replacements from end to start so indices remain valid
  const edits = [
    ...harms.map((h) => ({ start: h.start, end: h.end, replacement: shiftGroupY(h.text, harmDy) })),
    ...betweenItems.map((b) => ({ start: b.start, end: b.end, replacement: shiftGroupY(b.text, betweenDy) })),
  ].sort((a, b) => b.start - a.start);

  let out = sysXml;
  for (const ed of edits) {
    out = out.slice(0, ed.start) + ed.replacement + out.slice(ed.end);
  }
  return out;
}

function normalizeVerovioSvgForPdf(svg) {
  let out = placeChordsNearStaff(svg);
  if (out.includes('xlink:href') && !out.includes('xmlns:xlink')) {
    out = out.replace('<svg ', '<svg xmlns:xlink="http://www.w3.org/1999/xlink" ');
  }
  out = out.replace(/<use([^>]*?)\shref="#/g, '<use$1 xlink:href="#');
  out = out.replace(/currentColor/g, '#000000');
  // Verovio applies stroke via <style> CSS on staff lines, barlines, and stems;
  // inline explicit stroke="#000000" so svg-to-pdfkit renders every line crisply.
  out = out.replace(
    /<(path|line|polyline|polygon|rect)((?:(?!stroke=)[^>])*?stroke-width=[^>]*?)(\/?>)/g,
    '<$1$2 stroke="#000000"$3'
  );
  return out;
}

async function renderXmlToPdf(toolkit, xmlPath, pdfPath, scale) {
  const musicXml = fs.readFileSync(xmlPath, 'utf8');
  toolkit.setOptions({
    pageWidth: 2159,
    pageHeight: 2794,
    scale,
    pageMarginTop: 100,
    pageMarginBottom: 100,
    pageMarginLeft: 100,
    pageMarginRight: 100,
    adjustPageHeight: false,
    footer: 'auto',
    header: 'auto',
    svgViewBox: true,
    svgRemoveXlink: false,
    font: 'Leipzig',
  });

  const loaded = toolkit.loadData(musicXml);
  if (!loaded) {
    throw new Error(`Verovio failed to load ${xmlPath}: ${toolkit.getLog()}`);
  }

  const pageCount = Math.max(toolkit.getPageCount(), 1);
  const svgs = [];
  for (let p = 1; p <= pageCount; p += 1) {
    svgs.push(toolkit.renderToSVG(p, {}));
  }

  await new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'LETTER',
      margin: 0,
      info: {
        Title: path.basename(pdfPath, '.pdf'),
        Author: 'FastArrange',
        Creator: 'FastArrange + Verovio',
      },
    });
    const outStream = fs.createWriteStream(pdfPath);
    doc.pipe(outStream);
    outStream.on('finish', resolve);
    outStream.on('error', reject);
    doc.on('error', reject);

    for (let i = 0; i < svgs.length; i += 1) {
      if (i > 0) doc.addPage({ size: 'LETTER', margin: 0 });
      SVGtoPDF(doc, normalizeVerovioSvgForPdf(svgs[i]), 0, 0, {
        width: LETTER_WIDTH,
        height: LETTER_HEIGHT,
        preserveAspectRatio: 'xMidYMin meet',
        assumePt: true,
        fontCallback: mapSvgFont,
      });
    }
    doc.end();
  });

  return { xmlPath, pdfPath, pageCount, bytes: fs.statSync(pdfPath).size };
}

function tryRenderPngPreview(pdfPath) {
  try {
    const outDir = path.dirname(pdfPath);
    execFileSync('qlmanage', ['-t', '-s', '1600', '-o', outDir, pdfPath], { stdio: 'ignore' });
    const pngPath = `${pdfPath}.png`;
    return fs.existsSync(pngPath) ? pngPath : null;
  } catch {
    return null;
  }
}

async function main() {
  const args = process.argv.slice(2);
  let scale = 40;
  let wantPng = false;
  let dirMode = null;
  const positional = [];

  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--scale' && args[i + 1]) {
      scale = Number(args[++i]);
    } else if (args[i] === '--png') {
      wantPng = true;
    } else if (args[i] === '--dir' && args[i + 1]) {
      dirMode = path.resolve(args[++i]);
    } else {
      positional.push(args[i]);
    }
  }

  const wasmModule = await createVerovioModule();
  const toolkit = new VerovioToolkit(wasmModule);
  const outputs = [];

  if (dirMode) {
    const targets = [];
    for (const entry of fs.readdirSync(dirMode)) {
      if (entry.endsWith('-full-score.musicxml')) {
        const xml = path.join(dirMode, entry);
        targets.push([xml, xml.replace(/\.musicxml$/, '.pdf'), true]);
      }
    }
    const partsDir = path.join(dirMode, 'parts');
    if (fs.existsSync(partsDir)) {
      for (const entry of fs.readdirSync(partsDir)) {
        if (entry.endsWith('.musicxml')) {
          const xml = path.join(partsDir, entry);
          targets.push([xml, xml.replace(/\.musicxml$/, '.pdf'), false]);
        }
      }
    }

    for (const [xmlPath, pdfPath, isFull] of targets) {
      const info = await renderXmlToPdf(toolkit, xmlPath, pdfPath, scale);
      if (wantPng && isFull) {
        info.previewPng = tryRenderPngPreview(pdfPath);
      }
      outputs.push(info);
    }
  } else if (positional.length >= 2) {
    const xmlPath = path.resolve(positional[0]);
    const pdfPath = path.resolve(positional[1]);
    fs.mkdirSync(path.dirname(pdfPath), { recursive: true });
    const info = await renderXmlToPdf(toolkit, xmlPath, pdfPath, scale);
    if (wantPng) {
      info.previewPng = tryRenderPngPreview(pdfPath);
    }
    outputs.push(info);
  } else {
    console.error('Usage: node scripts/engrave.mjs <in.musicxml> <out.pdf> [--png] | --dir <dir> [--png]');
    process.exit(1);
  }

  console.log(JSON.stringify({ verovioVersion: toolkit.getVersion(), outputs }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
