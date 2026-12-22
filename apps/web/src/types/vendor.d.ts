declare module 'verovio/wasm' {
  export default function createVerovioModule(): Promise<unknown>;
}

declare module 'verovio/esm' {
  export interface VerovioOptions {
    pageWidth?: number;
    pageHeight?: number;
    scale?: number;
    adjustPageHeight?: boolean;
    breaks?: 'auto' | 'none' | 'line' | 'smart' | 'encoded';
    mmOutput?: boolean;
    footer?: 'auto' | 'none' | 'encoded' | 'always';
    header?: 'auto' | 'none' | 'encoded';
    pageMarginTop?: number;
    pageMarginBottom?: number;
    pageMarginLeft?: number;
    pageMarginRight?: number;
    svgViewBox?: boolean;
    svgRemoveXlink?: boolean;
    font?: string;
    [key: string]: unknown;
  }

  export class VerovioToolkit {
    constructor(verovioModule: unknown);
    setOptions(options: VerovioOptions): boolean;
    loadData(data: string): boolean;
    getPageCount(): number;
    renderToSVG(pageNumber: number, options?: Record<string, unknown>): string;
    getVersion(): string;
    getLog(): string;
  }
}

declare module 'svg-to-pdfkit' {
  import type PDFDocument from 'pdfkit';
  interface SVGtoPDFOptions {
    width?: number;
    height?: number;
    preserveAspectRatio?: string;
    useCSS?: boolean;
    assumePt?: boolean;
    fontCallback?: (family: string, bold: boolean, italic: boolean, fontOptions: unknown) => string;
  }
  export default function SVGtoPDF(
    doc: InstanceType<typeof PDFDocument>,
    svg: string,
    x: number,
    y: number,
    options?: SVGtoPDFOptions
  ): void;
}
