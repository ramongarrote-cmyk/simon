import { posiciones, type Posicion } from './calculos';
import { enLineas, Pdf, recortar, type Color } from './pdf';
import { GANANCIAL, type Activo, type Operacion, type Titular } from './tipos';

/** Un cierre de hace mas de estos dias (naturales) respecto a la fecha del informe se señala como atrasado. */
export const DIAS_CIERRE_VIEJO = 7;

/** cierre: cotizacion guardada; orden: no la hay y se usa el precio de la ultima orden; nada: ni lo uno ni lo otro. */
export type OrigenPrecio = 'cierre' | 'orden' | 'nada';
export interface PosicionInforme extends Posicion { origen_precio: OrigenPrecio; fecha_valor: string | null; atrasado: boolean }
export interface EnTraspaso { titular_id: number; fecha: string; desde: string; hacia: string; importe: number }
export interface InformePosiciones {
  anio: number;
  /** 31 de diciembre o, en el año en curso, hoy (provisional). */
  fecha: string; provisional: boolean;
  grupos: { titular: Titular; posiciones: PosicionInforme[]; totales: Totales }[];
  totales: Totales; avisos: string[]; enTraspaso: EnTraspaso[];
}
export interface Totales { valor: number; coste: number; ganancia: number; coste_entrada: number; ganancia_entrada: number }

/** Fecha del informe de un año: su 31 de diciembre, o hoy si el año no ha terminado. */
export const fechaInforme = (anio: number, hoy: string) => (`${anio}-12-31` < hoy ? `${anio}-12-31` : hoy);
const dias = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const esSplit = (o: Operacion) => o.motivo === 'split' || o.motivo === 'contrasplit';

/** Producto de los factores de split de un activo despues de una fecha (ops: solo las de ese activo, ya cortadas). */
function ajusteSplit(ops: Operacion[], desde: string): number {
  let f = 1;
  for (const fecha of new Set(ops.filter((o) => esSplit(o) && o.fecha > desde).map((o) => o.fecha))) {
    // Cada titular da el mismo factor salvo redondeos: vale el que mas titulos tenia
    let antes = 0, factor = 1;
    for (const t of new Set(ops.map((o) => o.titular_id))) {
      const neto = (l: Operacion[]) => l.reduce((s, o) => s + (o.tipo === 'compra' ? o.cantidad : -o.cantidad), 0);
      const q = neto(ops.filter((o) => o.titular_id === t && o.fecha < fecha));
      const fin = q + neto(ops.filter((o) => o.titular_id === t && o.fecha === fecha && esSplit(o)));
      if (q > antes && fin > 0) { antes = q; factor = fin / q; }
    }
    f *= factor;
  }
  return f;
}

/** Activos con titulos en la fecha: son los que necesitan precio de cierre. */
export function activosEn(ops: Operacion[], fecha: string): number[] {
  const m = new Map<string, number>();
  for (const o of ops) if (o.fecha <= fecha) {
    const k = `${o.activo_id}|${o.titular_id}`;
    m.set(k, (m.get(k) ?? 0) + (o.tipo === 'compra' ? 1 : -1) * o.cantidad);
  }
  return [...new Set([...m].filter(([, q]) => q >= 1e-3).map(([k]) => Number(k.split('|')[0])))];
}

/**
 * Posiciones que habia al cerrar un año, solo con las operaciones hasta esa fecha. cierres: ultimo precio en euros de
 * cada activo hasta esa fecha. Sin el, se valora al de la ultima orden (ajustado por splits) y queda señalado.
 */
export function informePosiciones(args: {
  anio: number; hoy: string; ops: Operacion[]; activos: Map<number, Activo>; titulares: Titular[];
  cierres: Map<number, { fecha: string; precio: number }>;
}): InformePosiciones {
  const { anio, hoy, activos, titulares, cierres } = args;
  const fecha = fechaInforme(anio, hoy);
  const ops = args.ops.filter((o) => o.fecha <= fecha);
  const precios = new Map<number, { fecha: string; precio: number; origen: OrigenPrecio }>();
  for (const id of activosEn(ops, fecha)) {
    const c = cierres.get(id);
    if (c && c.fecha <= fecha) { precios.set(id, { ...c, origen: 'cierre' }); continue; }
    const suyas = ops.filter((o) => o.activo_id === id);
    const ultima = suyas.filter((o) => !esSplit(o) && o.cantidad > 0 && o.importe_eur > 0)
      .sort((a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : b.id - a.id))[0];
    if (ultima) precios.set(id, { fecha: ultima.fecha, precio: ultima.importe_eur / ultima.cantidad / ajusteSplit(suyas, ultima.fecha), origen: 'orden' });
  }
  const calc = posiciones(ops, activos, precios);
  const todas: PosicionInforme[] = calc.posiciones.map((p) => {
    const x = precios.get(p.activo.id);
    return { ...p, precio: x?.precio ?? null, origen_precio: x?.origen ?? 'nada', fecha_valor: x?.fecha ?? null,
      atrasado: x?.origen === 'cierre' && dias(x.fecha, fecha) > DIAS_CIERRE_VIEJO };
  });
  const sumar = (l: Posicion[]): Totales => l.reduce((s, p) => ({
    valor: s.valor + p.valor, coste: s.coste + p.coste, ganancia: s.ganancia + p.ganancia,
    coste_entrada: s.coste_entrada + p.coste_entrada, ganancia_entrada: s.ganancia_entrada + p.ganancia_entrada,
  }), { valor: 0, coste: 0, ganancia: 0, coste_entrada: 0, ganancia_entrada: 0 });
  // Lo ganancial primero y despues lo privativo de cada persona
  const grupos = [...titulares].sort((a, b) => Number(b.id === GANANCIAL) - Number(a.id === GANANCIAL) || a.id - b.id)
    .map((titular) => { const l = todas.filter((p) => p.titular_id === titular.id); return { titular, posiciones: l, totales: sumar(l) }; })
    .filter((g) => g.posiciones.length);

  // Traspasos vendidos antes de la fecha cuyo destino se compro despues: ese dinero no esta en ninguna posicion
  const enTraspaso: EnTraspaso[] = [];
  const nombre = (id: number) => activos.get(id)?.nombre ?? '?';
  for (const v of ops) {
    if (v.motivo !== 'traspaso' || v.tipo !== 'venta' || !v.traspaso_id) continue;
    const llegadas = args.ops.filter((o) => o.traspaso_id === v.traspaso_id && o.tipo === 'compra');
    if (!llegadas.length || llegadas.some((o) => o.fecha <= fecha)) continue;
    enTraspaso.push({ titular_id: v.titular_id, fecha: v.fecha, desde: nombre(v.activo_id), hacia: [...new Set(llegadas.map((o) => nombre(o.activo_id)))].join(', '), importe: v.importe_eur });
  }
  return { anio, fecha, provisional: fecha !== `${anio}-12-31`, grupos, totales: sumar(todas), avisos: calc.avisos, enTraspaso };
}

/** Posiciones sin cierre guardado, o con uno atrasado, en ese informe. */
export function cierresDudosos(inf: InformePosiciones) {
  const l = inf.grupos.flatMap((g) => g.posiciones);
  return { sinCierre: l.filter((p) => p.origen_precio !== 'cierre'), atrasados: l.filter((p) => p.atrasado) };
}

// ---------------------------------------------------------------- PDF
// Formato propio (no el de formato.ts): el PDF lleva siempre las cifras, aunque el modo privacidad las tape en pantalla
const numero = (v: number, d: number) => {
  const [e, f] = Math.abs(v).toFixed(d).split('.');
  const txt = e.replace(/\B(?=(\d{3})+$)/g, '.') + (f ? `,${f}` : '');
  return (v < 0 && /[1-9]/.test(txt) ? '-' : '') + txt;
};
const eur = (v: number) => `${numero(v, 2)} €`;
const conSigno = (v: number) => (v >= 0.005 ? '+' : '') + eur(v);
const pct = (v: number, base: number) => (base > 0.005 ? `${v > 0 ? '+' : ''}${numero((v / base) * 100, 1)} %` : '');
const dma = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}`;
const TIPOS: Record<string, string> = { fondo: 'Fondo', etf: 'ETF', etc: 'ETC', accion: 'Acción', cripto: 'Cripto', plan_pensiones: 'Plan de pensiones' };

const NEGRO: Color = [17, 24, 39], GRIS: Color = [100, 110, 125], VERDE: Color = [21, 128, 61], ROJO: Color = [185, 28, 28], NARANJA: Color = [180, 83, 9];
const FONDO: Color = [241, 245, 249], RAYA: Color = [210, 215, 222];
const MARGEN = 36, ANCHO = 842, ALTO = 595, PIE = 40, FILA = 26;
/** Bordes derechos de las columnas de cifras. */
const COL = { titulos: 330, precio: 405, valor: 490, entrada: 575, latente: 655, fiscal: 735, latFiscal: ANCHO - MARGEN };

/** decimales: los de titulos y precio de cada activo. */
export function pdfInforme(inf: InformePosiciones, hoy: string, decimales: (activoId: number) => { tit: number; precio: number }): Uint8Array {
  const titulo = inf.provisional ? `Posiciones a ${dma(inf.fecha)} (año ${inf.anio} en curso)` : `Posiciones a 31 de diciembre de ${inf.anio}`;
  const pdf = new Pdf(ANCHO, ALTO, `SIMon - ${titulo}`);
  let y = 0;
  const pagina = () => { pdf.nuevaPagina(); y = MARGEN + 10; };
  const hueco = (alto: number) => { if (y + alto <= ALTO - PIE) return false; pagina(); return true; };
  const parrafo = (s: string, color: Color = GRIS, tam = 8.5) => {
    for (const l of enLineas(s, ANCHO - 2 * MARGEN, tam)) { hueco(tam + 3); pdf.texto(MARGEN, y, l, { tam, color }); y += tam + 3; }
  };
  const nombreTitular = (t: Titular) => (t.id === GANANCIAL ? t.nombre : `${t.nombre} (privativo)`);
  const color = (v: number) => (v >= 0 ? VERDE : ROJO);

  pagina();
  pdf.texto(MARGEN, y + 6, titulo, { tam: 17, negrita: true, color: NEGRO });
  pdf.texto(ANCHO - MARGEN, y + 6, `SIMon · generado el ${dma(hoy)}`, { color: GRIS, alinear: 'der' });
  y += 26;
  if (inf.provisional) { parrafo('El año no ha terminado: son las posiciones de hoy, no las del cierre del año.', NARANJA); y += 4; }

  const { sinCierre, atrasados } = cierresDudosos(inf);
  const total = inf.grupos.reduce((s, g) => s + g.posiciones.length, 0);
  if (!total) parrafo('No había ninguna posición abierta en esa fecha.', NEGRO, 10);
  else {
    const casillas: [string, string, Color][] = [
      ['Valor', eur(inf.totales.valor), NEGRO], ['Coste de entrada', eur(inf.totales.coste_entrada), NEGRO],
      ['Plusvalía latente', conSigno(inf.totales.ganancia_entrada), color(inf.totales.ganancia_entrada)],
      ['Coste fiscal', eur(inf.totales.coste), NEGRO], ['Plusvalía fiscal', conSigno(inf.totales.ganancia), color(inf.totales.ganancia)],
    ];
    const w = (ANCHO - 2 * MARGEN) / casillas.length;
    pdf.rectangulo(MARGEN, y - 6, ANCHO - 2 * MARGEN, 38, FONDO);
    casillas.forEach(([t, v, c], i) => {
      pdf.texto(MARGEN + 10 + i * w, y + 7, t, { tam: 8, color: GRIS });
      pdf.texto(MARGEN + 10 + i * w, y + 23, v, { tam: 12, negrita: true, color: c });
    });
    y += 46;
    if (sinCierre.length || atrasados.length) {
      const faltan = [
        sinCierre.length ? `${sinCierre.length} de ${total} posiciones no tienen precio de cierre guardado (${eur(sinCierre.reduce((s, p) => s + p.valor, 0))} del valor total)` : '',
        atrasados.length ? `${atrasados.length} ${atrasados.length === 1 ? 'tiene' : 'tienen'} un cierre de más de ${DIAS_CIERRE_VIEJO} días antes` : '',
      ].filter(Boolean).join(' y ');
      parrafo(`Atención: ${faltan}. Su valor es aproximado; van marcadas en naranja y se detallan al final.`, NARANJA);
      y += 4;
    }
  }

  const cabecera = () => {
    const c = (x: number, a: string, b: string, izq = false) => [a, b].forEach((s, i) =>
      pdf.texto(x, y + i * 9, s, { tam: 7.5, negrita: true, color: GRIS, alinear: izq ? 'izq' : 'der' }));
    c(MARGEN, 'Valor', 'ISIN · tipo', true); c(COL.titulos, 'Títulos', ''); c(COL.precio, 'Precio', 'fecha'); c(COL.valor, 'Valor', 'de mercado');
    c(COL.entrada, 'Coste entrada', 'precio medio'); c(COL.latente, 'Plusvalía', 'latente');
    c(COL.fiscal, 'Coste fiscal', 'precio medio'); c(COL.latFiscal, 'Plusvalía', 'fiscal');
    y += 14; pdf.linea(MARGEN, y, ANCHO - MARGEN, y, GRIS, 0.8); y += 11;
  };
  for (const g of inf.grupos) {
    y += 8;
    hueco(20 + 25 + FILA * 2);   // titulo, cabecera y al menos un par de filas juntos
    pdf.texto(MARGEN, y + 4, nombreTitular(g.titular), { tam: 12, negrita: true, color: NEGRO });
    y += 20; cabecera();
    for (const p of g.posiciones) {
      if (hueco(FILA)) { pdf.texto(MARGEN, y, `${nombreTitular(g.titular)} (continuación)`, { tam: 10, negrita: true, color: NEGRO }); y += 16; cabecera(); }
      const d = decimales(p.activo.id), a = p.activo;
      const dudoso = p.origen_precio !== 'cierre' || p.atrasado;
      const precio = (v: number) => `${numero(v, d.precio)} €`;
      const dos = (x: number, arriba: string, abajo: string, c1: Color = NEGRO, c2: Color = GRIS) => {
        pdf.texto(x, y, arriba, { tam: 8.5, color: c1, alinear: 'der' });
        if (abajo) pdf.texto(x, y + 10, abajo, { tam: 7, color: c2, alinear: 'der' });
      };
      pdf.texto(MARGEN, y, recortar(a.nombre, 225, 8.5, true), { tam: 8.5, negrita: true, color: NEGRO });
      pdf.texto(MARGEN, y + 10, [a.isin, TIPOS[a.tipo] ?? a.tipo.replace(/_/g, ' ')].filter(Boolean).join(' · '), { tam: 7, color: GRIS });
      dos(COL.titulos, numero(p.cantidad, d.tit), '');
      dos(COL.precio, p.precio == null ? 'sin precio' : precio(p.precio),
        p.origen_precio === 'orden' ? `orden ${dma(p.fecha_valor!)}` : p.fecha_valor ? dma(p.fecha_valor) : '',
        dudoso ? NARANJA : NEGRO, dudoso ? NARANJA : GRIS);
      dos(COL.valor, p.precio == null ? '—' : eur(p.valor), '', dudoso ? NARANJA : NEGRO);
      dos(COL.entrada, eur(p.coste_entrada), precio(p.coste_entrada / p.cantidad));
      dos(COL.fiscal, eur(p.coste), precio(p.coste / p.cantidad));
      if (p.precio != null) {
        dos(COL.latente, conSigno(p.ganancia_entrada), pct(p.ganancia_entrada, p.coste_entrada), color(p.ganancia_entrada));
        dos(COL.latFiscal, conSigno(p.ganancia), pct(p.ganancia, p.coste), color(p.ganancia));
      } else { dos(COL.latente, '—', ''); dos(COL.latFiscal, '—', ''); }
      pdf.linea(MARGEN, y + 14.5, ANCHO - MARGEN, y + 14.5, RAYA);
      y += FILA;
    }
    hueco(18);
    const s = (x: number, v: string, c: Color = NEGRO) => pdf.texto(x, y, v, { tam: 8.5, negrita: true, color: c, alinear: 'der' });
    pdf.texto(MARGEN, y, `Total ${nombreTitular(g.titular)}`, { tam: 8.5, negrita: true, color: NEGRO });
    s(COL.valor, eur(g.totales.valor)); s(COL.entrada, eur(g.totales.coste_entrada)); s(COL.fiscal, eur(g.totales.coste));
    s(COL.latente, conSigno(g.totales.ganancia_entrada), color(g.totales.ganancia_entrada));
    s(COL.latFiscal, conSigno(g.totales.ganancia), color(g.totales.ganancia));
    y += 14;
  }

  const seccion = (t: string) => { y += 8; hueco(34); pdf.texto(MARGEN, y, t, { tam: 11, negrita: true, color: NEGRO }); y += 15; };
  if (inf.enTraspaso.length) {
    seccion('Dinero en traspaso en esa fecha');
    for (const x of inf.enTraspaso) parrafo(`${eur(x.importe)} de ${x.desde} a ${x.hacia}: salió el ${dma(x.fecha)} y aún no había llegado. No está sumado en los totales.`, NEGRO);
  }
  if (sinCierre.length || atrasados.length || inf.avisos.length) {
    seccion('Datos que faltan');
    for (const p of sinCierre) parrafo(`• ${p.activo.nombre}: ${p.precio == null
      ? 'sin precio de cierre ni de ninguna orden; en los totales cuenta por su coste.'
      : `sin precio de cierre guardado. Se ha usado el precio de la última orden, del ${dma(p.fecha_valor!)}.`}`, NARANJA);
    for (const p of atrasados) parrafo(`• ${p.activo.nombre}: el último cierre guardado es del ${dma(p.fecha_valor!)}.`, NARANJA);
    for (const a of inf.avisos) parrafo(`• ${a}`, NARANJA);
  }
  if (total) {
    seccion('Cómo leerlo');
    parrafo('Coste de entrada: lo que se pagó por entrar en cada valor (en un traspaso, el importe con el que llegó). Coste fiscal: el heredado de los fondos de origen en los traspasos, por FIFO; la plusvalía fiscal es la que tributaría al vender. Sin traspasos, las dos cifras coinciden.');
    parrafo('Precios en euros: último cierre guardado hasta la fecha del informe, al cambio de ese día.');
    if (inf.grupos.some((g) => g.posiciones.some((p) => p.activo.tipo === 'plan_pensiones')))
      parrafo('Los planes de pensiones no generan ganancia patrimonial: su rescate tributa como rendimiento del trabajo.');
    parrafo('Reconstruido con las operaciones anotadas en SIMon. Orientativo: no sustituye a los certificados de las entidades.');
  }

  for (let i = 0; i < pdf.numPaginas; i++) {
    pdf.irAPagina(i);
    pdf.texto(MARGEN, ALTO - 20, titulo, { tam: 7.5, color: GRIS });
    pdf.texto(ANCHO - MARGEN, ALTO - 20, `Página ${i + 1} de ${pdf.numPaginas}`, { tam: 7.5, color: GRIS, alinear: 'der' });
  }
  return pdf.bytes();
}
