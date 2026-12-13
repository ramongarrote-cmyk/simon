import type { Operacion } from './tipos';

/**
 * FIFO por (activo, titular).
 * - Compras: crean un lote (fecha, cantidad, coste).
 * - Ventas normales: consumen lotes desde el mas antiguo y generan plusvalia.
 * - Ventas con traspaso_id (traspasos entre fondos, splits, contrasplits): los lotes no generan
 *   plusvalia; pasan a la compra con el mismo traspaso_id conservando fecha y coste, con la
 *   cantidad reescalada a la de la compra.
 */
/** op: operacion de compra (o de llegada del traspaso) de la que viene el lote. */
export interface Lote { fecha: string; cantidad: number; coste: number; op?: number }
export interface Realizada {
  activo_id: number; titular_id: number; fecha_venta: string; fecha_compra: string;
  cantidad: number; coste: number; venta: number; ganancia: number; operacion_id: number;
  /** Compra de la que salen esos titulos (en traspasos, la compra de llegada). */
  compra_id?: number;
}
export interface ResultadoFifo {
  lotes: Map<string, Lote[]>;           // clave `${activo}|${titular}`
  realizadas: Realizada[];
  avisos: string[];
}
const TOL = 1e-6;
export const clave = (activo: number, titular: number) => `${activo}|${titular}`;

export function fifo(ops: Operacion[], hasta?: string): ResultadoFifo {
  const ventasPar = new Set(ops.filter((o) => o.tipo === 'venta' && o.traspaso_id).map((o) => o.traspaso_id as string));
  const rango = (o: Operacion) => (o.tipo === 'venta' ? 1 : o.traspaso_id && ventasPar.has(o.traspaso_id) ? 2 : 0);
  const orden = [...ops]
    .filter((o) => !hasta || o.fecha <= hasta)
    .sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : rango(a) - rango(b) || a.id - b.id));
  const lotes = new Map<string, Lote[]>();
  const pendientes = new Map<string, Lote[]>();
  const realizadas: Realizada[] = [];
  const avisos: string[] = [];

  for (const o of orden) {
    const k = clave(o.activo_id, o.titular_id);
    if (!lotes.has(k)) lotes.set(k, []);
    const ls = lotes.get(k)!;
    if (o.tipo === 'compra') {
      const llegan = o.traspaso_id ? pendientes.get(o.traspaso_id) : undefined;
      if (llegan) {
        pendientes.delete(o.traspaso_id!);
        const tot = llegan.reduce((s, l) => s + l.cantidad, 0) || 1;
        for (const l of llegan) ls.push({ fecha: l.fecha, cantidad: (o.cantidad * l.cantidad) / tot, coste: l.coste, op: o.id });
      } else {
        ls.push({ fecha: o.fecha, cantidad: Number(o.cantidad), coste: Number(o.importe_eur), op: o.id });
      }
      continue;
    }
    let resto = Number(o.cantidad);
    const salen: Lote[] = [];
    while (resto > TOL && ls.length) {
      const l = ls[0];
      const q = Math.min(resto, l.cantidad);
      const c = (l.coste * q) / l.cantidad;
      salen.push({ fecha: l.fecha, cantidad: q, coste: c, op: l.op });
      l.cantidad -= q; l.coste -= c; resto -= q;
      if (l.cantidad <= 1e-4) ls.shift();
    }
    if (resto > 1e-3) avisos.push(`Venta sin títulos suficientes (${o.fecha}, faltan ${resto.toFixed(4)})`);
    if (o.traspaso_id) {
      pendientes.set(o.traspaso_id, salen);
    } else {
      const qt = salen.reduce((s, l) => s + l.cantidad, 0) || Number(o.cantidad);
      for (const l of salen) {
        const v = (Number(o.importe_eur) * l.cantidad) / qt;
        realizadas.push({
          activo_id: o.activo_id, titular_id: o.titular_id, fecha_venta: o.fecha, fecha_compra: l.fecha,
          cantidad: l.cantidad, coste: l.coste, venta: v, ganancia: v - l.coste, operacion_id: o.id, compra_id: l.op,
        });
      }
    }
  }
  return { lotes, realizadas, avisos };
}

/** Titulos que se tienen de un activo y titular en una fecha (incluida). */
export function cantidadEn(ops: Operacion[], activo: number, titular: number, fecha: string): number {
  return ops
    .filter((o) => o.activo_id === activo && o.titular_id === titular && o.fecha <= fecha)
    .reduce((s, o) => s + (o.tipo === 'compra' ? 1 : -1) * Number(o.cantidad), 0);
}
