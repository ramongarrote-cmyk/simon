/** Comparacion de dos series de precios (en euros): base 100, ratio y metricas sobre las fechas comunes. */
export interface Punto { fecha: string; precio: number }

export interface Metricas {
  total: number; anual: number; volatilidad: number; caida: number;
}

const DIA = 86400000;

function metricas(p: number[], fechas: string[]): Metricas {
  const n = p.length;
  const anios = Math.max((Date.parse(fechas[n - 1]) - Date.parse(fechas[0])) / DIA / 365.25, 1e-9);
  const total = p[n - 1] / p[0] - 1;
  const anual = Math.pow(1 + total, 1 / anios) - 1;
  const r = p.slice(1).map((v, i) => Math.log(v / p[i]));
  const media = r.reduce((a, b) => a + b, 0) / Math.max(1, r.length);
  const varz = r.reduce((a, b) => a + (b - media) ** 2, 0) / Math.max(1, r.length - 1);
  const porAnio = r.length / anios;
  let max = p[0], caida = 0;
  for (const v of p) { max = Math.max(max, v); caida = Math.min(caida, v / max - 1); }
  return { total, anual, volatilidad: Math.sqrt(varz * porAnio), caida };
}

function correlacion(a: number[], b: number[]) {
  const ra = a.slice(1).map((v, i) => Math.log(v / a[i])), rb = b.slice(1).map((v, i) => Math.log(v / b[i]));
  const n = ra.length;
  if (n < 3) return null;
  const ma = ra.reduce((x, y) => x + y, 0) / n, mb = rb.reduce((x, y) => x + y, 0) / n;
  let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < n; i++) { sab += (ra[i] - ma) * (rb[i] - mb); saa += (ra[i] - ma) ** 2; sbb += (rb[i] - mb) ** 2; }
  return saa && sbb ? sab / Math.sqrt(saa * sbb) : null;
}

/** meses = 0: todo el tramo comun. */
export function comparar(a: Punto[], b: Punto[], meses: number) {
  const mb = new Map(b.filter((x) => x.precio > 0).map((x) => [x.fecha, x.precio]));
  let comun = a.filter((x) => x.precio > 0 && mb.has(x.fecha)).map((x) => ({ fecha: x.fecha, pa: x.precio, pb: mb.get(x.fecha)! }));
  if (!comun.length) return null;
  if (meses) {
    const fin = new Date(comun[comun.length - 1].fecha);
    fin.setMonth(fin.getMonth() - meses);
    const ini = fin.toISOString().slice(0, 10);
    comun = comun.filter((x) => x.fecha >= ini);
  }
  if (comun.length < 3) return null;
  const fechas = comun.map((x) => x.fecha);
  const pa = comun.map((x) => x.pa), pb = comun.map((x) => x.pb);
  return {
    fechas,
    baseA: pa.map((v) => (100 * v) / pa[0]),
    baseB: pb.map((v) => (100 * v) / pb[0]),
    ratio: pa.map((v, i) => (100 * (v / pb[i])) / (pa[0] / pb[0])),
    a: metricas(pa, fechas), b: metricas(pb, fechas),
    correlacion: correlacion(pa, pb),
  };
}
