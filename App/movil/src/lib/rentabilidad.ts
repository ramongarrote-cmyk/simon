import type { Activo, Operacion, Pata, PuntoEvolucion } from './tipos';
import { PATAS } from './tipos';

export interface Flujo { fecha: string; importe: number }

const dias = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 864e5;

/**
 * TIR anual (XIRR). Convencion del inversor: lo que sale de tu bolsillo es negativo (compras),
 * lo que vuelve es positivo (ventas, dividendos y el valor final). Devuelve null si no converge.
 */
export function xirr(flujos: Flujo[]): number | null {
  const fs = flujos.filter((f) => Math.abs(f.importe) > 1e-9).sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
  if (fs.length < 2 || !fs.some((f) => f.importe > 0) || !fs.some((f) => f.importe < 0)) return null;
  const t0 = fs[0].fecha;
  const vpn = (r: number) => fs.reduce((s, f) => s + f.importe / Math.pow(1 + r, dias(t0, f.fecha) / 365), 0);
  // Biseccion en un intervalo amplio (robusta aunque haya muchos flujos)
  let lo = -0.99, hi = 10, flo = vpn(lo), fhi = vpn(hi);
  if (!Number.isFinite(flo) || !Number.isFinite(fhi) || flo * fhi > 0) return null;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2, fm = vpn(mid);
    if (Math.abs(fm) < 1e-7) return mid;
    if (flo * fm < 0) { hi = mid; } else { lo = mid; flo = fm; }
  }
  return (lo + hi) / 2;
}

export interface Dia {
  fecha: string;
  valor: number;            // valor al cierre
  flujo: number;            // dinero nuevo ese dia (compras - ventas)
  ganancia: number;         // cambio de valor que no viene de aportaciones
  rent: number | null;      // ganancia / valor del dia anterior
  patas: Record<Pata, { valor: number; flujo: number; ganancia: number; rent: number | null }>;
}

type Ambito = 'sistema' | 'cartera';

/**
 * Serie diaria a partir de evolucion() y de las operaciones.
 * Las operaciones de fin de semana se asignan al siguiente dia con valor.
 * Los traspasos y splits se incluyen en los flujos por pata (en el total se compensan).
 */
export function serieDiaria(evol: PuntoEvolucion[], ops: Operacion[], activos: Map<number, Activo>, ambito: Ambito,
  dividendos: Flujo[] = []): { inicio: { fecha: string; valor: number } | null; dias: Dia[] } {
  const porFecha = new Map<string, { total: number; patas: Record<Pata, number> }>();
  for (const p of evol) {
    if (ambito === 'sistema' && !(p.en_sistema && p.pata)) continue;
    if (!porFecha.has(p.fecha)) porFecha.set(p.fecha, { total: 0, patas: { RV: 0, ORO: 0, RF: 0, CASH: 0 } });
    const e = porFecha.get(p.fecha)!; const v = Number(p.valor);
    e.total += v;
    if (p.en_sistema && p.pata) e.patas[p.pata] += v;
  }
  const fechas = [...porFecha.keys()].sort();
  if (!fechas.length) return { inicio: null, dias: [] };
  const flujos = new Map<string, { total: number; patas: Record<Pata, number> }>();
  // Traspasos: el servidor cuenta el dinero en curso en la pata de destino desde el dia de la venta,
  // asi que la compra de destino se asigna a la fecha de esa venta.
  const ventaTraspaso = new Map<string, string>();
  for (const o of ops) if (o.motivo === 'traspaso' && o.traspaso_id && o.tipo === 'venta') {
    const f = ventaTraspaso.get(o.traspaso_id); if (!f || o.fecha < f) ventaTraspaso.set(o.traspaso_id, o.fecha);
  }
  const fechaEf = (o: Operacion) => {
    const v = o.tipo === 'compra' && o.motivo === 'traspaso' && o.traspaso_id ? ventaTraspaso.get(o.traspaso_id) : undefined;
    return v && v < o.fecha ? v : o.fecha;
  };
  const opsOrd = ops.filter((o) => o.motivo !== 'split' && o.motivo !== 'contrasplit' && fechaEf(o) > fechas[0])
    .map((o) => ({ o, f: fechaEf(o) })).sort((a, b) => (a.f < b.f ? -1 : 1));
  let j = 0;
  for (const { o, f: fo } of opsOrd) {
    const a = activos.get(o.activo_id);
    if (!a || (ambito === 'sistema' && !(a.en_sistema && a.pata))) continue;
    while (j < fechas.length && fechas[j] < fo) j++;
    if (j >= fechas.length) break;
    const f = fechas[j];
    if (!flujos.has(f)) flujos.set(f, { total: 0, patas: { RV: 0, ORO: 0, RF: 0, CASH: 0 } });
    const e = flujos.get(f)!; const v = (o.tipo === 'compra' ? 1 : -1) * o.importe_eur;
    e.total += v;
    if (a.en_sistema && a.pata) e.patas[a.pata] += v;
  }
  // Dividendos cobrados (solo cartera completa): cuentan como ganancia del dia en que se cobran
  const divDia = new Map<string, number>();
  for (const x of dividendos) {
    const k = fechas.find((f) => f >= x.fecha);
    if (k && k > fechas[0]) divDia.set(k, (divDia.get(k) ?? 0) + x.importe);
  }
  const res: Dia[] = [];
  for (let i = 1; i < fechas.length; i++) {
    const ant = porFecha.get(fechas[i - 1])!, hoy = porFecha.get(fechas[i])!;
    const fl = flujos.get(fechas[i]) ?? { total: 0, patas: { RV: 0, ORO: 0, RF: 0, CASH: 0 } };
    const g = hoy.total - ant.total - fl.total + (divDia.get(fechas[i]) ?? 0);
    const patas = Object.fromEntries(PATAS.map((k) => {
      const gk = hoy.patas[k] - ant.patas[k] - fl.patas[k];
      return [k, { valor: hoy.patas[k], flujo: fl.patas[k], ganancia: gk, rent: ant.patas[k] > 0 ? gk / ant.patas[k] : null }];
    })) as Dia['patas'];
    res.push({ fecha: fechas[i], valor: hoy.total, flujo: fl.total, ganancia: g, rent: ant.total > 0 ? g / ant.total : null, patas });
  }
  return { inicio: { fecha: fechas[0], valor: porFecha.get(fechas[0])!.total }, dias: res };
}

export interface Resumen {
  desde: string; hasta: string; valorIni: number; valorFin: number; aportado: number; dividendos: number;
  ganancia: number; twr: number | null; tir: number | null; tirPeriodo: number | null; diasPeriodo: number;
}

/** Rentabilidad de un periodo: TWR encadenando dias y TIR con valor inicial, flujos, dividendos y valor final. */
export function resumen(serie: Dia[], valorIni: number, desde: string, dividendos: Flujo[] = []): Resumen | null {
  if (!serie.length) return null;
  const fin = serie.at(-1)!;
  let twr = 1, valido = false;
  for (const d of serie) if (d.rent != null && Number.isFinite(d.rent)) { twr *= 1 + d.rent; valido = true; }
  const aportado = serie.reduce((s, d) => s + d.flujo, 0);
  const div = dividendos.filter((x) => x.fecha > desde && x.fecha <= fin.fecha).reduce((s, x) => s + x.importe, 0);
  const flujos: Flujo[] = [{ fecha: desde, importe: -valorIni }, ...serie.map((d) => ({ fecha: d.fecha, importe: -d.flujo })),
    ...dividendos.filter((x) => x.fecha > desde && x.fecha <= fin.fecha), { fecha: fin.fecha, importe: fin.valor }];
  const tir = xirr(flujos);
  const n = dias(desde, fin.fecha);
  return {
    desde, hasta: fin.fecha, valorIni, valorFin: fin.valor, aportado, dividendos: div,
    ganancia: fin.valor - valorIni - aportado + div, twr: valido ? twr - 1 : null, tir,
    tirPeriodo: tir == null ? null : Math.pow(1 + tir, n / 365) - 1, diasPeriodo: n,
  };
}

/**
 * Serie de patrimonio (puntos a fin de mes) densificada con cada fecha de operacion:
 * lo aportado se calcula exacto con las operaciones (compras - ventas normales) y la
 * ganancia (valor - aportado) se interpola entre los puntos conocidos, de modo que el
 * valor salta el dia de cada aportacion igual que lo aportado.
 */
export function densificarPatrimonio(patri: { fecha: string; valor: number; aportado: number }[], ops: Operacion[]) {
  if (patri.length < 2) return patri;
  const norm = ops.filter((o) => o.motivo === 'normal').sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
  const ini = patri[0].fecha, fin = patri.at(-1)!.fecha;
  const fechas = [...new Set([...patri.map((p) => p.fecha), ...norm.map((o) => o.fecha).filter((f) => f > ini && f < fin)])].sort();
  const conocidos = new Map(patri.map((p) => [p.fecha, p]));
  const res: { fecha: string; valor: number; aportado: number }[] = [];
  let k = 0, acum = 0, m = 0;
  for (const f of fechas) {
    while (k < norm.length && norm[k].fecha <= f) { const o = norm[k++]; acum += o.tipo === 'compra' ? o.importe_eur : -o.importe_eur; }
    const p = conocidos.get(f);
    if (p) { res.push({ fecha: f, valor: p.valor, aportado: acum }); continue; }
    while (m < patri.length - 2 && patri[m + 1].fecha < f) m++;
    const a = patri[m], b = patri[m + 1];
    const w = (Date.parse(f) - Date.parse(a.fecha)) / (Date.parse(b.fecha) - Date.parse(a.fecha));
    const g = (a.valor - a.aportado) + w * ((b.valor - b.aportado) - (a.valor - a.aportado));
    res.push({ fecha: f, valor: acum + g, aportado: acum });
  }
  // En los puntos conocidos se usa la ganancia del servidor con el aportado de la app (identicos salvo redondeo)
  return res.map((r) => { const p = conocidos.get(r.fecha); return p ? { ...r, valor: r.aportado + (p.valor - p.aportado) } : r; });
}

export interface SinRebalanceo {
  desde: string; hasta: string; valorReal: number; valorSin: number; twrReal: number; twrSin: number;
  pesosReal: Record<Pata, number>; pesosSin: Record<Pata, number>;
}

/**
 * Que habria pasado sin rebalancear: desde el primer dia de la serie (con los pesos reales de ese dia), cada pata
 * rinde lo que rindio de verdad y el dinero nuevo (o retirado) del sistema se reparte siempre a los pesos objetivo;
 * nunca se vende para volver al objetivo ni se dirige la aportacion a la pata que falta.
 * Lo comparable con la realidad es el valor final (mismo dinero, mismas fechas) y la TWR.
 */
export function sinRebalanceo(serie: Dia[], objetivos: Record<Pata, number>): SinRebalanceo | null {
  if (serie.length < 2) return null;
  const sumaObj = PATAS.reduce((s, k) => s + (objetivos[k] ?? 0), 0) || 1;
  const v = Object.fromEntries(PATAS.map((k) => [k, serie[0].patas[k].valor])) as Record<Pata, number>;
  let twrSin = 1, twrReal = 1;
  for (let i = 1; i < serie.length; i++) {
    const d = serie[i];
    const antes = PATAS.reduce((s, k) => s + v[k], 0);
    let despues = 0;
    for (const k of PATAS) {
      const r = d.patas[k].rent;
      v[k] *= 1 + (r != null && Number.isFinite(r) ? r : 0);
      despues += v[k];
    }
    if (antes > 0) twrSin *= despues / antes;
    if (d.rent != null && Number.isFinite(d.rent)) twrReal *= 1 + d.rent;
    for (const k of PATAS) v[k] = Math.max(0, v[k] + d.flujo * (objetivos[k] ?? 0) / sumaObj);
  }
  const fin = serie.at(-1)!;
  const valorSin = PATAS.reduce((s, k) => s + v[k], 0);
  const totalReal = PATAS.reduce((s, k) => s + fin.patas[k].valor, 0) || 1;
  return {
    desde: serie[0].fecha, hasta: fin.fecha, valorReal: fin.valor, valorSin, twrReal: twrReal - 1, twrSin: twrSin - 1,
    pesosReal: Object.fromEntries(PATAS.map((k) => [k, fin.patas[k].valor / totalReal])) as Record<Pata, number>,
    pesosSin: Object.fromEntries(PATAS.map((k) => [k, valorSin ? v[k] / valorSin : 0])) as Record<Pata, number>,
  };
}
