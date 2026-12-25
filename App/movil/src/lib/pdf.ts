/**
 * Generador minimo de PDF (texto, lineas y rectangulos) sin dependencias: da el mismo archivo en la web y en Android.
 * Usa Helvetica, que todos los lectores llevan incorporada, con codificacion WinAnsi (acentos, ñ y €).
 * Las coordenadas van en puntos desde la esquina superior izquierda.
 */

/** Anchos de Helvetica (milesimas del tamaño) de los caracteres 32 a 255 en WinAnsi. */
const ANCHOS = `278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584 350 556 350 222 556 333 1000 556 556 333 1000 667 333 1000 350 611 350 350 222 222 333 333 350 556 1000 333 1000 500 333 944 350 500 667 278 333 556 556 556 556 260 556 333 737 370 556 584 333 737 333 400 584 333 333 333 556 537 278 333 333 365 556 834 834 834 611 667 667 667 667 667 667 1000 722 667 667 667 667 278 278 278 278 722 722 778 778 778 778 778 584 778 722 722 722 722 667 667 611 556 556 556 556 556 556 889 500 556 556 556 556 278 278 278 278 556 556 556 556 556 556 556 584 611 556 556 556 556 500 556 500`.split(' ').map(Number);
const ANCHOS_NEGRITA = `278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584 350 556 350 278 556 500 1000 556 556 333 1000 667 333 1000 350 611 350 350 278 278 500 500 350 556 1000 333 1000 556 333 944 350 500 667 278 333 556 556 556 556 280 556 333 737 370 556 584 333 737 333 400 584 333 333 333 611 556 278 333 333 365 556 834 834 834 611 722 722 722 722 722 722 1000 722 667 667 667 667 278 278 278 278 722 722 778 778 778 778 778 584 778 722 722 722 722 667 667 611 556 556 556 556 556 556 889 556 556 556 556 556 278 278 278 278 611 611 611 611 611 611 611 584 611 611 611 611 611 556 611 556`.split(' ').map(Number);

/** Caracteres de fuera de Latin-1 que tienen sitio en WinAnsi, y espacios y signos que se sustituyen. */
const ESPECIALES: Record<string, number> = {
  '€': 0x80, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '™': 0x99,
  '\u2212': 0x2d, '\u00a0': 0x20, '\u202f': 0x20, '\u2009': 0x20,
};
/** Texto a codigos WinAnsi; lo que no existe en esa tabla sale como «?». */
function codigos(s: string): number[] {
  const r: number[] = [];
  for (const c of s.normalize('NFC')) {
    const n = c.codePointAt(0)!;
    r.push(ESPECIALES[c] ?? ((n >= 32 && n < 127) || (n >= 160 && n < 256) ? n : 63));
  }
  return r;
}

export type Color = [number, number, number];
export interface EstiloTexto { tam?: number; negrita?: boolean; color?: Color; alinear?: 'izq' | 'der' }

export function anchoTexto(s: string, tam: number, negrita = false): number {
  const t = negrita ? ANCHOS_NEGRITA : ANCHOS;
  return (codigos(s).reduce((a, c) => a + t[c - 32], 0) * tam) / 1000;
}

/** Corta el texto con «…» para que quepa en el ancho dado. */
export function recortar(s: string, ancho: number, tam: number, negrita = false): string {
  if (anchoTexto(s, tam, negrita) <= ancho) return s;
  let r = s;
  while (r && anchoTexto(r + '…', tam, negrita) > ancho) r = r.slice(0, -1);
  return r.trimEnd() + '…';
}

/** Reparte un texto en lineas que caben en el ancho dado. */
export function enLineas(s: string, ancho: number, tam: number, negrita = false): string[] {
  const r: string[] = [];
  let linea = '';
  for (const p of s.split(/ +/)) {
    const sig = linea ? `${linea} ${p}` : p;
    if (linea && anchoTexto(sig, tam, negrita) > ancho) { r.push(linea); linea = p; } else linea = sig;
  }
  if (linea) r.push(linea);
  return r;
}

const n2 = (v: number) => String(Math.round(v * 100) / 100);
const rgb = (c: Color) => c.map((v) => n2(v / 255)).join(' ');

export class Pdf {
  private paginas: string[][] = [];
  private actual = -1;
  constructor(readonly ancho: number, readonly alto: number, private titulo: string) {}

  get numPaginas() { return this.paginas.length; }
  nuevaPagina() { this.paginas.push([]); this.actual = this.paginas.length - 1; }
  /** Vuelve a una pagina ya hecha (para el pie, cuando ya se sabe cuantas hay). */
  irAPagina(i: number) { this.actual = i; }
  private poner(s: string) { this.paginas[this.actual].push(s); }

  /** y: linea base del texto. Con alinear 'der', x es el borde derecho. */
  texto(x: number, y: number, s: string, { tam = 9, negrita = false, color = [0, 0, 0], alinear = 'izq' }: EstiloTexto = {}) {
    const x0 = alinear === 'der' ? x - anchoTexto(s, tam, negrita) : x;
    const hex = codigos(s).map((c) => c.toString(16).padStart(2, '0')).join('');
    this.poner(`BT ${rgb(color)} rg /${negrita ? 'F2' : 'F1'} ${n2(tam)} Tf ${n2(x0)} ${n2(this.alto - y)} Td <${hex}> Tj ET`);
  }
  linea(x1: number, y1: number, x2: number, y2: number, color: Color = [200, 200, 200], grosor = 0.5) {
    this.poner(`${rgb(color)} RG ${n2(grosor)} w ${n2(x1)} ${n2(this.alto - y1)} m ${n2(x2)} ${n2(this.alto - y2)} l S`);
  }
  rectangulo(x: number, y: number, w: number, h: number, color: Color) {
    this.poner(`${rgb(color)} rg ${n2(x)} ${n2(this.alto - y - h)} ${n2(w)} ${n2(h)} re f`);
  }

  /** El archivo completo. Todo el contenido es ASCII, asi que cada caracter es un byte. */
  bytes(): Uint8Array {
    const n = this.paginas.length;
    const tituloHex = 'feff' + [...Array(this.titulo.length).keys()].map((i) => this.titulo.charCodeAt(i).toString(16).padStart(4, '0')).join('');
    const objetos = [
      '<< /Type /Catalog /Pages 2 0 R /Lang (es-ES) >>',
      `<< /Type /Pages /Count ${n} /Kids [${this.paginas.map((_, i) => `${6 + i * 2} 0 R`).join(' ')}] >>`,
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
      `<< /Title <${tituloHex}> /Creator (SIMon) >>`,
    ];
    this.paginas.forEach((p, i) => {
      const contenido = p.join('\n');
      objetos.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n2(this.ancho)} ${n2(this.alto)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${7 + i * 2} 0 R >>`);
      objetos.push(`<< /Length ${contenido.length} >>\nstream\n${contenido}\nendstream`);
    });
    let s = '%PDF-1.4\n';
    const inicio: number[] = [];
    objetos.forEach((o, i) => { inicio.push(s.length); s += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const xref = s.length;
    s += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n${inicio.map((x) => `${String(x).padStart(10, '0')} 00000 n \n`).join('')}`;
    s += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    const b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    return b;
  }
}
