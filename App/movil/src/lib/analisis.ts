import type { EstadoPata, Posicion } from './calculos';
import { dividendoEur } from './fiscal';
import { GANANCIAL, PATAS, type Activo, type Cuenta, type Dividendo, type Objetivo, type Operacion, type Pata, type Plataforma, type Titular } from './tipos';

const DIA = 864e5;
/** Dias habiles (lunes a viernes) entre dos fechas ISO. */
export function diasHabiles(desde: string, hasta: string): number {
  let n = 0;
  for (let t = Date.parse(desde) + DIA; t <= Date.parse(hasta); t += DIA) { const w = new Date(t).getUTCDay(); if (w !== 0 && w !== 6) n++; }
  return n;
}

// ---------------------------------------------------------------- Precios desactualizados
export function preciosViejos(pos: Posicion[], hoy: string, maxHabiles = 3) {
  const viejos: { pos: Posicion; dias: number }[] = [], sinPrecio: Posicion[] = [];
  for (const p of pos) {
    if (!p.fecha_precio) { sinPrecio.push(p); continue; }
    const d = diasHabiles(p.fecha_precio, hoy);
    if (d > maxHabiles) viejos.push({ pos: p, dias: d });
  }
  return { viejos: viejos.sort((a, b) => b.dias - a.dias), sinPrecio };
}

// ---------------------------------------------------------------- Bandas
export function fueraDeBanda(patas: EstadoPata[], objetivos: Objetivo[]) {
  const banda = new Map(objetivos.map((o) => [o.pata, o.banda == null ? null : Number(o.banda)]));
  return patas.filter((p) => { const b = banda.get(p.pata); return b != null && Math.abs(p.desviacion) > b; })
    .map((p) => ({ ...p, banda: banda.get(p.pata)! }));
}

// ---------------------------------------------------------------- Rebalanceo
export interface PasoRebalanceo {
  pata: Pata; ajuste: number;                 // + comprar, - vender
  ventas: { pos: Posicion; importe: number; gananciaPct: number; traspasable: boolean }[];
}
/**
 * Plan para volver a los pesos objetivo.
 * - "aportando": cuanto dinero nuevo haria falta para llegar sin vender nada.
 * - "vendiendo": que vender en las patas sobreponderadas (primero lo que menos plusvalia tiene, en %) y
 *   cuanto comprar en las infraponderadas, con el total actual.
 */
/**
 * Rebalanceo. "Solo aportando": sin vender, la pata mas sobreponderada no puede bajar de valor, asi que la cartera
 * tiene que crecer hasta que esa pata pese su objetivo: total necesario = valor de la pata / su peso objetivo.
 * Tambien se calcula lo minimo para volver solo dentro de las bandas (objetivo ± banda).
 */
export function planRebalanceo(patas: EstadoPata[], total: number, pos: Posicion[], bandas: Map<Pata, number | null> = new Map()) {
  const conObjetivo = patas.filter((p) => p.objetivo > 0);
  const dicta = conObjetivo.reduce<EstadoPata | null>((m, p) => (!m || p.valor / p.objetivo > m.valor / m.objetivo ? p : m), null);
  const totalNecesario = Math.max(total, ...conObjetivo.map((p) => p.valor / p.objetivo));
  // Hasta las bandas: ninguna pata por encima de objetivo + banda y las que falten, al menos en objetivo - banda
  const b = (p: EstadoPata) => bandas.get(p.pata) ?? 0;
  const compraBanda = (T: number) => conObjetivo.reduce((s, p) => s + Math.max(0, (p.objetivo - b(p)) * T - p.valor), 0);
  let T = Math.max(total, ...conObjetivo.map((p) => p.valor / (p.objetivo + b(p))));
  if (T - total < compraBanda(T)) {
    let lo = T, hi = Math.max(T, totalNecesario) * 2;
    for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (m - total >= compraBanda(m)) hi = m; else lo = m; }
    T = hi;
  }
  const aportando = {
    necesario: totalNecesario - total, totalNecesario, dicta,
    compras: patas.map((p) => ({ pata: p.pata, importe: Math.max(0, p.objetivo * totalNecesario - p.valor) })),
    necesarioBanda: Math.max(0, T - total),
  };
  const pasos: PasoRebalanceo[] = patas.map((p) => {
    const ventas: PasoRebalanceo['ventas'] = [];
    if (p.ajuste < -1) {
      let resto = -p.ajuste;
      const cand = pos.filter((x) => x.activo.en_sistema && x.activo.pata === p.pata && x.valor > 0)
        .map((x) => ({ pos: x, gananciaPct: x.coste ? x.ganancia / x.coste : 0, traspasable: x.activo.traspasable }))
        .sort((a, b) => Number(b.traspasable) - Number(a.traspasable) || a.gananciaPct - b.gananciaPct);
      for (const c of cand) {
        if (resto <= 0.5) break;
        const imp = Math.min(resto, c.pos.valor);
        ventas.push({ ...c, importe: imp }); resto -= imp;
      }
    }
    return { pata: p.pata, ajuste: p.ajuste, ventas };
  });
  return { aportando, pasos };
}

// ---------------------------------------------------------------- Modelo 720 / 721
/** Titulos por (activo, cuenta) a hoy, desde las operaciones. */
function tenenciaPorCuenta(ops: Operacion[]) {
  const m = new Map<string, number>();
  for (const o of ops) {
    const k = `${o.activo_id}|${o.cuenta_id ?? 'p' + (o.plataforma_id ?? '-')}`;
    m.set(k, (m.get(k) ?? 0) + (o.tipo === 'compra' ? 1 : -1) * o.cantidad);
  }
  return m;
}
export interface Extranjero { persona: string; valores: number; cripto: number; detalle: { activo: Activo; plataforma: string; pais: string; valor: number }[] }
/**
 * Bienes en el extranjero por persona (titular o cotitular de la cuenta): valores e IIC (720) y cripto (721).
 * Cada titular cuenta el valor completo. Umbral de obligacion: 50.000 € por categoria a 31 de diciembre.
 * Sin cuenta asignada se toma la plataforma y a Ramon como titular (todo estaba a su nombre).
 */
/** Cuenta para el 720 si lo has decidido para esa plataforma; si no, segun el pais de la entidad que custodia los valores. */
export function esExtranjero720(p: Plataforma): boolean {
  return p.extranjero_720 ?? (p.pais != null && p.pais !== 'ES');
}

export function bienesExtranjero(ops: Operacion[], cuentas: Cuenta[], plataformas: Plataforma[], activos: Map<number, Activo>,
  precios: Map<number, { precio: number }>, titulares: Titular[]): Extranjero[] {
  const personas = titulares.filter((t) => t.id !== GANANCIAL);
  const porDefecto = personas.find((p) => p.id === 1)?.nombre ?? personas[0]?.nombre ?? '';
  const plat = new Map(plataformas.map((p) => [p.id, p]));
  const cta = new Map(cuentas.map((c) => [c.id, c]));
  const res = new Map<string, Extranjero>(personas.map((p) => [p.nombre, { persona: p.nombre, valores: 0, cripto: 0, detalle: [] }]));
  for (const [k, q] of tenenciaPorCuenta(ops)) {
    if (q < 1e-6) continue;
    const [aId, c] = k.split('|');
    const a = activos.get(Number(aId)); if (!a || a.tipo === 'plan_pensiones') continue;
    const cuenta = c.startsWith('p') ? undefined : cta.get(Number(c));
    const platId = cuenta?.plataforma_id ?? (c.startsWith('p') ? Number(c.slice(1)) : null);
    const p = platId != null ? plat.get(platId) : undefined;
    if (!p || !esExtranjero720(p)) continue;
    const precio = precios.get(a.id)?.precio; if (precio == null) continue;
    const valor = q * precio;
    const titularesCuenta = cuenta ? [cuenta.titular, cuenta.cotitular].filter(Boolean) as string[] : [porDefecto];
    for (const t of titularesCuenta) {
      const e = res.get(t) ?? [...res.values()].find((x) => x.persona.toLowerCase().startsWith(t.toLowerCase().slice(0, 3)));
      if (!e) continue;
      if (a.tipo === 'cripto') e.cripto += valor; else e.valores += valor;
      e.detalle.push({ activo: a, plataforma: p.nombre, pais: p.pais ?? '', valor });
    }
  }
  return [...res.values()];
}

// ---------------------------------------------------------------- Costes
export function costes(ops: Operacion[], divs: Dividendo[], pos: Posicion[]) {
  const porAnio = new Map<number, { comisiones: number; gastosDiv: number }>();
  for (const o of ops) {
    if (!o.gastos_eur) continue;
    const y = Number(o.fecha.slice(0, 4));
    const e = porAnio.get(y) ?? { comisiones: 0, gastosDiv: 0 }; e.comisiones += o.gastos_eur; porAnio.set(y, e);
  }
  for (const d of divs) {
    const g = dividendoEur(d).gastos; if (!g) continue;
    const y = Number(d.fecha.slice(0, 4));
    const e = porAnio.get(y) ?? { comisiones: 0, gastosDiv: 0 }; e.gastosDiv += g; porAnio.set(y, e);
  }
  const fondos = pos.map((p) => ({ pos: p, ter: p.activo.ter, coste: p.activo.ter == null ? null : p.valor * p.activo.ter }));
  const total = pos.reduce((s, p) => s + p.valor, 0);
  const terAnual = fondos.reduce((s, f) => s + (f.coste ?? 0), 0);
  return { porAnio: [...porAnio.entries()].sort((a, b) => b[0] - a[0]), fondos, terAnual, terMedio: total ? terAnual / total : 0, sinDato: fondos.filter((f) => f.ter == null) };
}

// ---------------------------------------------------------------- Divisas
export function exposicionDivisa(pos: Posicion[]) {
  const m = new Map<string, number>(); let total = 0;
  for (const p of pos) {
    const exp = p.activo.exposicion ?? { [p.activo.moneda || 'EUR']: 1 };
    for (const [k, w] of Object.entries(exp)) m.set(k, (m.get(k) ?? 0) + p.valor * Number(w));
    total += p.valor;
  }
  return { total, divisas: [...m.entries()].map(([moneda, valor]) => ({ moneda, valor, peso: total ? valor / total : 0 })).sort((a, b) => b.valor - a.valor) };
}

// ---------------------------------------------------------------- Peor caida
/** Mayor caida desde maximos de una serie de rentabilidades diarias encadenadas. */
export function peorCaida(dias: { fecha: string; rent: number | null }[]) {
  let idx = 1, max = 1, fMax = dias[0]?.fecha ?? '';
  let peor = 0, pico = '', valle = '', recuperado: string | null = null, buscando = false, nivelPico = 1;
  let actual = 0;
  for (const d of dias) {
    idx *= 1 + (d.rent ?? 0);
    if (idx >= max) {
      if (buscando && idx >= nivelPico) { recuperado = d.fecha; buscando = false; }
      max = idx; fMax = d.fecha;
    }
    const dd = idx / max - 1;
    if (dd < peor) { peor = dd; pico = fMax; valle = d.fecha; nivelPico = max; recuperado = null; buscando = true; }
    actual = dd;
  }
  return { peor, pico, valle, recuperado, actual };
}

// ---------------------------------------------------------------- Proyeccion (Monte Carlo)
/** Hipotesis por pata: rent = rentabilidad ANUALIZADA (compuesta, como en los backtests); vol = volatilidad anual. */
export interface Hipotesis { rent: Record<Pata, number>; vol: Record<Pata, number> }
/** Historico 2001-2026 en EUR con rentas reinvertidas (MSCI World, oro, bono 20 años, monetario). Pesos reales: tabla objetivos (30/25/25/20 desde 11-dic-2026). */
export const HIPOTESIS_DEFECTO: Hipotesis = {
  rent: { RV: 0.067, ORO: 0.10, RF: 0.043, CASH: 0.014 },
  vol: { RV: 0.14, ORO: 0.155, RF: 0.135, CASH: 0.005 },
};
/** Correlaciones entre patas (mensuales 2001-2026: practicamente nulas). */
const CORR: Record<Pata, Record<Pata, number>> = {
  RV: { RV: 1, ORO: 0, RF: 0.1, CASH: 0 }, ORO: { RV: 0, ORO: 1, RF: 0.15, CASH: 0 },
  RF: { RV: 0.1, ORO: 0.15, RF: 1, CASH: 0 }, CASH: { RV: 0, ORO: 0, RF: 0, CASH: 1 },
};
/**
 * Cartera rebalanceada a los pesos dados: rentabilidad anualizada esperada y volatilidad.
 * Cada pata pasa de anualizada a media aritmetica (+vol²/2), se ponderan y se vuelve a anualizada con la
 * volatilidad de la cartera (-σ²/2): asi aparece el "premio por rebalanceo" de patas poco correlacionadas.
 */
export function carteraEsperada(pesos: Record<Pata, number>, h: Hipotesis) {
  const aritm = PATAS.reduce((s, k) => s + pesos[k] * (h.rent[k] + (h.vol[k] * h.vol[k]) / 2), 0);
  let v = 0;
  for (const i of PATAS) for (const j of PATAS) v += pesos[i] * pesos[j] * h.vol[i] * h.vol[j] * CORR[i][j];
  return { mu: aritm - v / 2, sigma: Math.sqrt(v) };
}
/** Generador pseudoaleatorio con semilla (resultados estables entre renders). */
function rng(semilla: number) {
  let s = semilla >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/**
 * Monte Carlo mensual. Aportacion y gasto se indexan con la inflacion cada enero (en euros de hoy al empezar).
 * Desde enero de 'anioParada' ya no se aporta y se retira 'gasto' al mes. 'unica': aportacion puntual (euros de hoy,
 * indexada igual) en ese mes y año, p. ej. la venta de la vivienda. Con 'deflactar' los valores se dan en euros de hoy.
 */
export function proyectar(args: {
  inicial: number; mensual: number; anios: number; mu: number; sigma: number; inflacion: number; deflactar: boolean;
  anioInicio: number; mesInicio: number; anioParada: number | null; gasto: number;
  unica?: { anio: number; mes: number; importe: number } | null; caminos?: number;
  /**
   * Con esto, en lugar de la curva normal (mu, sigma) se remuestrea la historia: cada camino se monta con bloques de
   * 'bloque' meses SEGUIDOS de esta serie (rentabilidades mensuales de la cartera), empezando en un mes al azar.
   * Asi se conservan las rachas reales (2008, 2022...) y las colas gruesas.
   */
  historico?: number[] | null; bloque?: number;
}) {
  const { inicial, mensual, anios, mu, sigma, inflacion, deflactar, anioInicio, mesInicio, anioParada, gasto, unica, caminos = 1000,
    historico, bloque = 12 } = args;
  const meses = Math.round(anios * 12);
  // mu = rentabilidad anualizada esperada: el escenario mediano crece exactamente a ese ritmo
  const mM = Math.log(1 + mu) / 12, sM = sigma / Math.sqrt(12);
  // Flujo de cada mes (igual en todos los caminos): + aportacion o - gasto, indexado cada enero
  const flujo = Array.from({ length: meses + 1 }, (_, m) => {
    if (m === 0) return 0;
    const anio = anioInicio + Math.floor((mesInicio - 1 + m) / 12), mes = ((mesInicio - 1 + m) % 12) + 1;
    const indice = Math.pow(1 + inflacion, anio - anioInicio);
    const puntual = unica && unica.anio === anio && unica.mes === mes ? unica.importe * indice : 0;
    return (anioParada == null || anio < anioParada ? mensual * indice : -gasto * indice) + puntual;
  });
  const defl = (m: number) => (deflactar ? Math.pow(1 + inflacion, m / 12) : 1);
  const r = rng(12345);
  const normal = () => { const u = Math.max(r(), 1e-12), v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const porAnio: number[][] = Array.from({ length: anios + 1 }, () => []);
  const h = historico && historico.length >= bloque ? historico : null;
  for (let c = 0; c < caminos; c++) {
    let v = inicial; porAnio[0].push(v);
    let i = 0;   // posicion en la historia (remuestreo por bloques; al final de la serie vuelve al principio)
    for (let m = 1; m <= meses; m++) {
      let factor: number;
      if (h) {
        if ((m - 1) % bloque === 0) i = Math.floor(r() * h.length);
        factor = 1 + h[i % h.length]; i++;
      } else factor = Math.exp(mM + sM * normal());
      if (v > 0) v = Math.max(0, v * factor + flujo[m]);
      if (m % 12 === 0) porAnio[m / 12].push(v / defl(m));
    }
  }
  const pct = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
  // Aportado neto acumulado (aportaciones - gastos), en las mismas unidades que el resto
  const neto: number[] = [inicial];
  let acum = inicial;
  for (let m = 1; m <= meses; m++) { acum += flujo[m]; if (m % 12 === 0) neto.push(acum / defl(m)); }
  return porAnio.map((xs, y) => ({
    anio: y, p10: pct(xs, 0.1), p50: pct(xs, 0.5), p90: pct(xs, 0.9),
    aportado: neto[y], sinDinero: xs.filter((x) => x <= 0).length / xs.length,
  }));
}

// ---------------------------------------------------------------- Dividendos
/** Prevision a 12 meses: lo cobrado en los ultimos 12 meses por titulo, por los titulos que se tienen hoy. */
export function previsionDividendos(divs: Dividendo[], ops: Operacion[], pos: Posicion[], hoy: string) {
  const hace1 = new Date(Date.parse(hoy) - 365 * DIA).toISOString().slice(0, 10);
  const res: { activo: Activo; titular_id: number; cobros: { mes: number; importe: number }[]; total: number }[] = [];
  for (const p of pos) {
    const ds = divs.filter((d) => d.activo_id === p.activo.id && d.titular_id === p.titular_id && d.fecha > hace1);
    if (!ds.length) continue;
    const cobros = ds.map((d) => {
      const q = ops.filter((o) => o.activo_id === d.activo_id && o.titular_id === d.titular_id && o.fecha <= d.fecha)
        .reduce((s, o) => s + (o.tipo === 'compra' ? 1 : -1) * o.cantidad, 0);
      const porTitulo = q > 0 ? dividendoEur(d).liquido / q : 0;
      return { mes: Number(d.fecha.slice(5, 7)), importe: porTitulo * p.cantidad };
    });
    res.push({ activo: p.activo, titular_id: p.titular_id, cobros, total: cobros.reduce((s, c) => s + c.importe, 0) });
  }
  return res.sort((a, b) => b.total - a.total);
}
