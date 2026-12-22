import createVerovioModule from 'verovio/wasm';
import { VerovioToolkit, type VerovioOptions } from 'verovio/esm';

let toolkitPromise: Promise<VerovioToolkit> | null = null;

async function getToolkit(): Promise<VerovioToolkit> {
  if (!toolkitPromise) {
    toolkitPromise = (async () => {
      const wasmModule = await createVerovioModule();
      return new VerovioToolkit(wasmModule);
    })();
  }
  return toolkitPromise;
}

export interface EngraveOptions {
  /** 'screen' for interactive viewing, 'print' for US Letter / A4 PDF export */
  mode?: 'screen' | 'print';
  scale?: number;
}

export interface EngravedScore {
  pageCount: number;
  svgs: string[];
  verovioVersion: string;
}

export async function engraveMusicXmlToSvgs(
  musicXml: string,
  options: EngraveOptions = {}
): Promise<EngravedScore> {
  const toolkit = await getToolkit();
  const mode = options.mode ?? 'screen';

  // US Letter proportions (8.5 x 11 in -> 215.9 x 279.4 mm -> 2159 x 2794 Verovio units)
  const vrvOptions: VerovioOptions =
    mode === 'print'
      ? {
          pageWidth: 2159,
          pageHeight: 2794,
          scale: options.scale ?? 40,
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
        }
      : {
          pageWidth: 2100,
          pageHeight: 2750,
          scale: options.scale ?? 42,
          pageMarginTop: 80,
          pageMarginBottom: 80,
          pageMarginLeft: 80,
          pageMarginRight: 80,
          adjustPageHeight: true,
          footer: 'none',
          header: 'auto',
          svgViewBox: true,
          font: 'Leipzig',
        };

  toolkit.setOptions(vrvOptions);
  const loaded = toolkit.loadData(musicXml);
  if (!loaded) {
    const log = toolkit.getLog();
    throw new Error(`Verovio failed to parse MusicXML${log ? `: ${log.slice(0, 240)}` : ''}`);
  }

  const pageCount = Math.max(toolkit.getPageCount(), 1);
  const svgs: string[] = [];
  for (let p = 1; p <= pageCount; p += 1) {
    svgs.push(toolkit.renderToSVG(p, {}));
  }

  return {
    pageCount,
    svgs,
    verovioVersion: toolkit.getVersion(),
  };
}
