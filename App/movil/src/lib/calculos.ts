import { clave, fifo, type Realizada } from './fifo';
import { GANANCIAL, PATAS, type Activo, type InstrumentoPata, type Objetivo, type Operacion, type Pata } from './tipos';

export interface Posicion {
  activo: Activo; titular_id: number; cantidad: number; coste: number;
  precio: number | null; fecha_precio: string | null; valor: number; ganancia: number;
  /** coste y ganancia son los fiscales (un traspaso hereda el coste del fondo de origen). Estos dos usan el importe
   *  con el que se entro en este activo: son los del precio medio de compra. Sin traspasos coinciden. */
  coste_entrada: number; ganancia_entrada: number;
}

/** Posiciones abiertas valoradas al ultimo precio (o al de la ultima orden si no hay cotizacion). */
export function posiciones(ops: Operacion[], activos: Map<number, Activo>, precios: Map<number, { fecha: string; precio: number }>) {
  const { lotes, realizadas: todas, avisos } = fifo(ops);
  // Los planes de pensiones no generan ganancias patrimoniales (el rescate es rendimiento del trabajo)
  const realizadas = todas.filter((r) => activos.get(r.activo_id)?.tipo !== 'plan_pensiones');
  const ultimaOrden = new Map<number, number>();
  for (const o of [...ops].sort((a, b) => (a.fecha < b.fecha ? -1 : 1)))
    if (o.motivo !== 'split' && o.motivo !== 'contrasplit' && o.cantidad > 0) ultimaOrden.set(o.activo_id, o.importe_eur / o.cantidad);
  // FIFO de cada activo por separado: sin ver la venta del fondo de origen, la llegada entra por su importe
  const porClave = new Map<string, Operacion[]>();
  for (const o of ops) { const k = clave(o.activo_id, o.titular_id); const l = porClave.get(k); if (l) l.push(o); else porClave.set(k, [o]); }
  const res: Posicion[] = [];
  for (const [k, ls] of lotes) {
    const cantidad = ls.reduce((s, l) => s + l.cantidad, 0);
    if (cantidad < 1e-3) continue;
    const [a, t] = k.split('|').map(Number);
    const activo = activos.get(a);
    if (!activo) continue;
    const coste = ls.reduce((s, l) => s + l.coste, 0);
    const p = precios.get(a);
    const precio = p?.precio ?? ultimaOrden.get(a) ?? null;
    const valor = precio == null ? coste : cantidad * precio;
    const coste_entrada = (fifo(porClave.get(k) ?? []).lotes.get(k) ?? []).reduce((s, l) => s + l.coste, 0);
    res.push({ activo, titular_id: t, cantidad, coste, precio, fecha_precio: p?.fecha ?? null, valor, ganancia: valor - coste,
      coste_entrada, ganancia_entrada: precio == null ? 0 : valor - coste_entrada });
  }
  res.sort((x, y) => y.valor - x.valor);
  return { posiciones: res, realizadas, avisos };
}

export interface EstadoPata { pata: Pata; valor: number; peso: number; objetivo: number; desviacion: number; ajuste: number }

export function pesos(pos: Posicion[], objetivos: Objetivo[]): { patas: EstadoPata[]; total: number } {
  const valor: Record<Pata, number> = { RV: 0, ORO: 0, RF: 0, CASH: 0 };
  for (const p of pos) if (p.activo.en_sistema && p.activo.pata) valor[p.activo.pata] += p.valor;
  const total = PATAS.reduce((s, k) => s + valor[k], 0);
  const obj = new Map(objetivos.map((o) => [o.pata, Number(o.peso)]));
  const patas = PATAS.map((k) => {
    const objetivo = obj.get(k) ?? 0;
    const peso = total ? valor[k] / total : 0;
    return { pata: k, valor: valor[k], peso, objetivo, desviacion: peso - objetivo, ajuste: objetivo * total - valor[k] };
  });
  return { patas, total };
}

/**
 * Reparto de una aportacion: primero a las patas mas infraponderadas, hasta acercarlas a su objetivo
 * (calculado sobre el total tras aportar). Si sobra, se reparte segun los pesos objetivo.
 */
export function repartoDCA(patas: EstadoPata[], total: number, importe: number): Record<Pata, number> {
  const fin = total + importe;
  const hueco = Object.fromEntries(patas.map((p) => [p.pata, Math.max(0, p.objetivo * fin - p.valor)])) as Record<Pata, number>;
  const suma = PATAS.reduce((s, k) => s + hueco[k], 0);
  const res = { RV: 0, ORO: 0, RF: 0, CASH: 0 } as Record<Pata, number>;
  if (suma <= 0) {
    for (const p of patas) res[p.pata] = importe * p.objetivo;
  } else {
    const f = Math.min(1, importe / suma);
    for (const k of PATAS) res[k] = hueco[k] * f;
    const sobra = importe - PATAS.reduce((s, k) => s + res[k], 0);
    if (sobra > 0.5) for (const p of patas) res[p.pata] += sobra * p.objetivo;
  }
  return res;
}

export function instrumento(inst: InstrumentoPata[], pata: Pata, titular: number) {
  return inst.find((i) => i.pata === pata && i.titular_id === titular) ?? inst.find((i) => i.pata === pata);
}

/** Plusvalias por año y persona: lo ganancial se reparte al 50% entre Ramon (1) y Leo (2). */
export function fiscalPorAnio(realizadas: Realizada[]) {
  const porAnio = new Map<number, { ramon: number; leo: number; ganancial: number; filas: Realizada[] }>();
  for (const r of realizadas) {
    const y = Number(r.fecha_venta.slice(0, 4));
    if (!porAnio.has(y)) porAnio.set(y, { ramon: 0, leo: 0, ganancial: 0, filas: [] });
    const e = porAnio.get(y)!;
    e.filas.push(r);
    if (r.titular_id === GANANCIAL) { e.ganancial += r.ganancia; e.ramon += r.ganancia / 2; e.leo += r.ganancia / 2; }
    else if (r.titular_id === 1) e.ramon += r.ganancia;
    else e.leo += r.ganancia;
  }
  return porAnio;
}

export { clave };
