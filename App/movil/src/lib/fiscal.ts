import { fifo, type Realizada } from './fifo';
import { GANANCIAL, type Activo, type Dividendo, type Operacion, type Titular } from './tipos';

/** Escala del ahorro (IRPF estatal + autonomica) vigente desde 2025. */
export const TRAMOS_AHORRO: [number, number][] = [[6000, 0.19], [50000, 0.21], [200000, 0.23], [300000, 0.27], [Infinity, 0.30]];

export function cuotaAhorro(base: number): number {
  let c = 0, prev = 0;
  for (const [hasta, tipo] of TRAMOS_AHORRO) {
    if (base <= prev) break;
    c += (Math.min(base, hasta) - prev) * tipo;
    prev = hasta;
  }
  return c;
}

/** Personas que declaran (todas menos la fila "Ganancial"). Lo ganancial se reparte al 50 %. */
export const personasDe = (titulares: Titular[]) => titulares.filter((t) => t.id !== GANANCIAL);
export function partePersona(titularOrigen: number, persona: number): number {
  if (titularOrigen === GANANCIAL) return 0.5;
  return titularOrigen === persona ? 1 : 0;
}

/** Dividendo en euros: si viene en otra moneda se convierte con el cambio de ese dia (fx_eur: unidades por euro). */
export function dividendoEur(d: Dividendo) {
  if (!d.moneda || d.moneda === 'EUR') return { bruto: d.bruto, retencion: d.retencion, gastos: d.gastos, liquido: d.liquido, convertido: true };
  const k = d.fx_eur;
  if (!k) return { bruto: d.bruto, retencion: d.retencion, gastos: d.gastos, liquido: d.liquido, convertido: false };
  return { bruto: d.bruto / k, retencion: d.retencion / k, gastos: d.gastos / k, liquido: d.liquido / k, convertido: true };
}

/** Plazo de la regla anti-aplicacion: 2 meses para valores cotizados, 1 año para fondos no cotizados. */
const mesesRegla = (a?: Activo) => (a?.tipo === 'fondo' ? 12 : 2);
const sumarMeses = (f: string, m: number) => {
  const d = new Date(f + 'T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() + m); return d.toISOString().slice(0, 10);
};

export interface PerdidaBloqueada {
  realizada: Realizada; perdida: number; bloqueada: number; recompras: Operacion[]; meses: number;
}

/**
 * Art. 33.5 LIRPF: una perdida por venta no se puede imputar si se compran valores homogeneos
 * en los 2 meses (1 año en fondos) anteriores o posteriores. Se difiere a cuando se vendan esos valores.
 * Se aproxima: bloqueada = perdida x min(1, titulos recomprados / vendidos). Los traspasos no cuentan.
 */
export function perdidasBloqueadas(ops: Operacion[], realizadas: Realizada[], activos: Map<number, Activo>): PerdidaBloqueada[] {
  const porVenta = new Map<number, Realizada[]>();
  for (const r of realizadas) if (r.ganancia < 0) {
    if (!porVenta.has(r.operacion_id)) porVenta.set(r.operacion_id, []);
    porVenta.get(r.operacion_id)!.push(r);
  }
  const res: PerdidaBloqueada[] = [];
  for (const [opId, filas] of porVenta) {
    const venta = ops.find((o) => o.id === opId);
    if (!venta) continue;
    const a = activos.get(venta.activo_id);
    if (a?.tipo === 'plan_pensiones' || a?.tipo === 'cripto') continue;
    const m = mesesRegla(a);
    const ini = sumarMeses(venta.fecha, -m), fin = sumarMeses(venta.fecha, m);
    const recompras = ops.filter((o) => o.activo_id === venta.activo_id && o.tipo === 'compra' && o.motivo === 'normal'
      && o.id !== venta.id && o.fecha >= ini && o.fecha <= fin
      && (o.titular_id === venta.titular_id || o.titular_id === GANANCIAL || venta.titular_id === GANANCIAL));
    // Los titulos que salen en esta misma venta no son una recompra (comprar y vender con perdida en 2 meses no bloquea)
    const vendidosDe = new Map<number, number>();
    for (const r of realizadas) if (r.operacion_id === opId && r.compra_id != null) vendidosDe.set(r.compra_id, (vendidosDe.get(r.compra_id) ?? 0) + r.cantidad);
    const recomprados = recompras.reduce((s, o) => s + Math.max(0, o.cantidad - (vendidosDe.get(o.id) ?? 0)), 0);
    if (recomprados <= 1e-6) continue;
    const vendidos = filas.reduce((s, r) => s + r.cantidad, 0);
    const perdida = filas.reduce((s, r) => s + r.ganancia, 0);
    const f = Math.min(1, recomprados / (vendidos || 1));
    res.push({ realizada: filas[0], perdida, bloqueada: perdida * f, recompras: recompras.filter((o) => o.cantidad - (vendidosDe.get(o.id) ?? 0) > 1e-6), meses: m });
  }
  return res.sort((x, y) => (x.realizada.fecha_venta < y.realizada.fecha_venta ? 1 : -1));
}

export interface AnioFiscal {
  anio: number;
  gp: number;          // saldo de ganancias y perdidas del año (de esta persona)
  rcm: number;         // dividendos brutos del año (rendimientos del capital mobiliario)
  compensadoAnterior: number; // perdidas de años anteriores aplicadas este año
  cruce: number;       // compensacion cruzada GP<->RCM del año (limite 25 %)
  base: number;        // base del ahorro resultante
  cuota: number;
  pendienteFin: { anio: number; importe: number }[]; // perdidas GP pendientes al cerrar el año
}

/**
 * Integracion y compensacion de la base del ahorro por persona y año (art. 49 LIRPF):
 * - saldo GP negativo: compensa hasta el 25 % del saldo RCM positivo; el resto, 4 años.
 * - pendientes de años anteriores: primero contra GP positivo, luego contra el 25 % de RCM.
 * Solo con los datos de la app (no conoce perdidas de antes de la primera operacion registrada).
 */
export function compensacion(realizadas: Realizada[], dividendos: Dividendo[], persona: number): AnioFiscal[] {
  const gpAnio = new Map<number, number>(), rcmAnio = new Map<number, number>();
  for (const r of realizadas) {
    const p = partePersona(r.titular_id, persona); if (!p) continue;
    const y = Number(r.fecha_venta.slice(0, 4)); gpAnio.set(y, (gpAnio.get(y) ?? 0) + r.ganancia * p);
  }
  for (const d of dividendos) {
    const p = partePersona(d.titular_id, persona); if (!p) continue;
    const y = Number(d.fecha.slice(0, 4)); rcmAnio.set(y, (rcmAnio.get(y) ?? 0) + dividendoEur(d).bruto * p);
  }
  const anios = [...new Set([...gpAnio.keys(), ...rcmAnio.keys()])].sort();
  if (!anios.length) return [];
  let pend: { anio: number; importe: number }[] = []; // importes positivos (perdida pendiente)
  const res: AnioFiscal[] = [];
  for (let y = anios[0]; y <= anios.at(-1)!; y++) {
    pend = pend.filter((p) => p.anio >= y - 4 && p.importe > 0.005);
    let gp = gpAnio.get(y) ?? 0; const rcm0 = rcmAnio.get(y) ?? 0; let rcm = rcm0;
    let compensadoAnterior = 0, cruce = 0;
    let limite25 = Math.max(0, rcm0) * 0.25;
    if (gp < 0) {
      const c = Math.min(-gp, limite25); cruce = c; rcm -= c; limite25 -= c; gp += c;
      if (gp < 0) pend.push({ anio: y, importe: -gp });
      gp = 0;
    } else {
      for (const p of pend) {           // primero contra GP positivo
        if (gp <= 0) break;
        if (p.anio === y) continue;
        const c = Math.min(p.importe, gp); p.importe -= c; gp -= c; compensadoAnterior += c;
      }
    }
    for (const p of pend) {             // despues contra el 25 % de RCM
      if (limite25 <= 0) break;
      if (p.anio === y) continue;
      const c = Math.min(p.importe, limite25); p.importe -= c; rcm -= c; limite25 -= c; compensadoAnterior += c;
    }
    const base = Math.max(0, gp) + Math.max(0, rcm);
    res.push({
      anio: y, gp: gpAnio.get(y) ?? 0, rcm: rcm0, compensadoAnterior, cruce, base, cuota: cuotaAhorro(base),
      pendienteFin: pend.filter((p) => p.importe > 0.005).map((p) => ({ ...p })),
    });
  }
  return res;
}

export interface Simulacion {
  cantidad: number; importe: number; coste: number; ganancia: number;
  lotes: { fecha: string; cantidad: number; coste: number; venta: number }[];
  porPersona: { persona: Titular; ganancia: number; cuotaExtra: number }[];
  impuesto: number;
  bloqueo: { meses: number; compras: Operacion[]; noRecomprarHasta: string } | null;
  faltan: number;
}

/**
 * Simula vender `cantidad` titulos de (activo, titular) a `precio` en `fecha`: FIFO real, ganancia,
 * impuesto marginal de cada persona sobre su base del ahorro del año (ya compensada) y aviso de la regla
 * de los 2 meses (o 1 año) si la venta da perdida.
 */
export function simularVenta(args: {
  ops: Operacion[]; activos: Map<number, Activo>; titulares: Titular[]; dividendos: Dividendo[];
  activo: number; titular: number; cantidad: number; precio: number; fecha: string;
}): Simulacion {
  const { ops, activos, titulares, dividendos, activo, titular, cantidad, precio, fecha } = args;
  const id = -1;
  const venta: Operacion = {
    id, fecha, activo_id: activo, titular_id: titular, plataforma_id: null, tipo: 'venta', es_traspaso: false, traspaso_id: null,
    cantidad, precio, moneda: 'EUR', tipo_cambio: 1, importe_eur: cantidad * precio, gastos_eur: 0, retencion_eur: 0,
    notas: null, origen: 'simulacion', motivo: 'normal', cuenta_id: null, cuenta_estimada: false, razon: null,
  };
  const r = fifo([...ops, venta]);
  const filas = r.realizadas.filter((x) => x.operacion_id === id);
  const faltan = Math.max(0, cantidad - filas.reduce((s, x) => s + x.cantidad, 0));
  const ganancia = filas.reduce((s, x) => s + x.ganancia, 0);
  const anio = Number(fecha.slice(0, 4));
  const sinPlanes = (rs: Realizada[]) => rs.filter((x) => activos.get(x.activo_id)?.tipo !== 'plan_pensiones');
  const realesAntes = sinPlanes(fifo(ops).realizadas);
  const porPersona = personasDe(titulares).map((p) => {
    const g = ganancia * partePersona(titular, p.id);
    const antes = compensacion(realesAntes, dividendos, p.id).find((a) => a.anio === anio);
    const despues = compensacion(sinPlanes(r.realizadas), dividendos, p.id).find((a) => a.anio === anio);
    return { persona: p, ganancia: g, cuotaExtra: (despues?.cuota ?? 0) - (antes?.cuota ?? 0) };
  }).filter((x) => Math.abs(x.ganancia) > 0.005);
  const esPlan = activos.get(activo)?.tipo === 'plan_pensiones';
  let bloqueo: Simulacion['bloqueo'] = null;
  if (ganancia < 0 && !esPlan) {
    const m = mesesRegla(activos.get(activo));
    const ini = sumarMeses(fecha, -m);
    // Compras de los 2 meses (o 1 año) anteriores que siguen en cartera tras esta venta (las que se venden ahora no cuentan)
    const vendidosDe = new Map<number, number>();
    for (const x of filas) if (x.compra_id != null) vendidosDe.set(x.compra_id, (vendidosDe.get(x.compra_id) ?? 0) + x.cantidad);
    const compras = ops.filter((o) => o.activo_id === activo && o.tipo === 'compra' && o.motivo === 'normal' && o.fecha >= ini && o.fecha <= fecha
      && o.cantidad - (vendidosDe.get(o.id) ?? 0) > 1e-6);
    bloqueo = { meses: m, compras, noRecomprarHasta: sumarMeses(fecha, m) };
  }
  return {
    cantidad, importe: cantidad * precio, coste: filas.reduce((s, x) => s + x.coste, 0), ganancia,
    lotes: filas.map((x) => ({ fecha: x.fecha_compra, cantidad: x.cantidad, coste: x.coste, venta: x.venta })),
    porPersona, impuesto: esPlan ? 0 : porPersona.reduce((s, x) => s + x.cuotaExtra, 0), bloqueo, faltan,
  };
}

/** Retencion en origen deducible por doble imposicion: la pagada fuera, como maximo el 19 % del bruto (aprox.). */
export function retencionOrigen(divs: Dividendo[], activos: Map<number, Activo>) {
  let pagada = 0, deducible = 0;
  for (const d of divs) {
    const a = activos.get(d.activo_id);
    if (!a?.isin || a.isin.startsWith('ES')) continue;
    const e = dividendoEur(d);
    pagada += e.retencion; deducible += Math.min(e.retencion, e.bruto * 0.19);
  }
  return { pagada, deducible };
}

// ---------------------------------------------------------------- Borrador para Renta Web
export type ClaseTransmision = 'iic' | 'acciones' | 'cripto' | 'otros';
export const NOMBRE_CLASE: Record<ClaseTransmision, string> = {
  iic: 'Acciones o participaciones de IIC (fondos y ETF)',
  acciones: 'Acciones admitidas a negociación',
  cripto: 'Monedas virtuales',
  otros: 'Otros valores (ETC y demás)',
};
const claseDe = (a?: Activo): ClaseTransmision =>
  a?.tipo === 'fondo' || a?.tipo === 'etf' ? 'iic' : a?.tipo === 'accion' ? 'acciones' : a?.tipo === 'cripto' ? 'cripto' : 'otros';
/** Lo que paga un fondo, un ETF o una accion es dividendo; lo demas (depositos, cuentas, crowdfunding...), intereses y otros. */
const esDividendo = (a?: Activo) => a?.tipo === 'accion' || a?.tipo === 'etf' || a?.tipo === 'fondo' || a?.tipo === 'etc';
const esExtranjeroIsin = (a?: Activo) => !!a?.isin && !a.isin.startsWith('ES');

export interface ValorRenta {
  activo: Activo; transmision: number; adquisicion: number; resultado: number;
  /** Parte de la perdida que la regla de los 2 meses (1 año en fondos) no deja imputar este año (negativa). */
  noImputable: number; retencion: number; ventas: number;
}
export interface RcmRenta { integro: number; retencion: number; gastos: number; cobros: number; activos: string[] }
export interface BorradorRenta {
  anio: number; persona: Titular;
  dividendos: RcmRenta; intereses: RcmRenta;
  transmisiones: { clase: ClaseTransmision; valores: ValorRenta[]; transmision: number; adquisicion: number; resultado: number }[];
  extranjero: { rendimientos: number; pagado: number; deducible: number };
  compensacion: AnioFiscal | null;
  /** Perdidas pendientes de años anteriores al empezar el año (las que Renta Web deberia traer ya rellenas). */
  pendientesInicio: { anio: number; importe: number }[];
  retenciones: number; sinCambio: number;
}

/**
 * Datos del año para pasarlos a Renta Web, por persona (lo ganancial al 50 %), en el orden del modelo 100:
 * capital mobiliario (dividendos / intereses), ganancias por transmisiones agrupadas por valor, doble imposicion
 * internacional y compensacion de perdidas. Usa los mismos calculos que el resto de Fiscal.
 */
export function borradorRenta(args: {
  anio: number; persona: Titular; ops: Operacion[]; realizadas: Realizada[]; dividendos: Dividendo[];
  activos: Map<number, Activo>;
}): BorradorRenta {
  const { anio, persona, ops, realizadas, dividendos, activos } = args;
  const delAnio = (f: string) => Number(f.slice(0, 4)) === anio;
  const vacio = (): RcmRenta => ({ integro: 0, retencion: 0, gastos: 0, cobros: 0, activos: [] });
  const div = vacio(), inte = vacio();
  const ext = { rendimientos: 0, pagado: 0, deducible: 0 };
  let sinCambio = 0;
  for (const d of dividendos) {
    if (!delAnio(d.fecha)) continue;
    const p = partePersona(d.titular_id, persona.id); if (!p) continue;
    const a = activos.get(d.activo_id), e = dividendoEur(d);
    if (!e.convertido) sinCambio++;
    const x = esDividendo(a) ? div : inte;
    x.integro += e.bruto * p; x.gastos += e.gastos * p; x.cobros++;
    const nombre = a?.nombre ?? '?'; if (!x.activos.includes(nombre)) x.activos.push(nombre);
    if (esExtranjeroIsin(a)) {
      // Retencion anotada en valores extranjeros = pagada en origen (deduccion por doble imposicion, no pago a cuenta)
      ext.rendimientos += e.bruto * p; ext.pagado += e.retencion * p; ext.deducible += Math.min(e.retencion, e.bruto * 0.19) * p;
    } else x.retencion += e.retencion * p;
  }

  const bloq = new Map<number, number>();
  for (const b of perdidasBloqueadas(ops, realizadas, activos)) bloq.set(b.realizada.operacion_id, b.bloqueada);
  const opPorId = new Map(ops.map((o) => [o.id, o]));
  const porValor = new Map<number, ValorRenta>();
  const ventasVistas = new Set<number>();
  for (const r of realizadas) {
    if (!delAnio(r.fecha_venta)) continue;
    const p = partePersona(r.titular_id, persona.id); if (!p) continue;
    const a = activos.get(r.activo_id); if (!a || a.tipo === 'plan_pensiones') continue;
    const v = porValor.get(a.id) ?? { activo: a, transmision: 0, adquisicion: 0, resultado: 0, noImputable: 0, retencion: 0, ventas: 0 };
    v.transmision += r.venta * p; v.adquisicion += r.coste * p; v.resultado += r.ganancia * p;
    if (!ventasVistas.has(r.operacion_id)) {
      ventasVistas.add(r.operacion_id); v.ventas++;
      v.noImputable += (bloq.get(r.operacion_id) ?? 0) * p;
      v.retencion += (opPorId.get(r.operacion_id)?.retencion_eur ?? 0) * p;
    }
    porValor.set(a.id, v);
  }
  const clases: ClaseTransmision[] = ['iic', 'acciones', 'otros', 'cripto'];
  const transmisiones = clases.map((clase) => {
    const valores = [...porValor.values()].filter((v) => claseDe(v.activo) === clase)
      .sort((x, y) => x.activo.nombre.localeCompare(y.activo.nombre, 'es'));
    return {
      clase, valores, transmision: valores.reduce((s, v) => s + v.transmision, 0),
      adquisicion: valores.reduce((s, v) => s + v.adquisicion, 0), resultado: valores.reduce((s, v) => s + v.resultado, 0),
    };
  }).filter((g) => g.valores.length);

  const comp = compensacion(realizadas.filter((r) => activos.get(r.activo_id)?.tipo !== 'plan_pensiones'), dividendos, persona.id);
  const actual = comp.find((a) => a.anio === anio) ?? null;
  const anterior = comp.find((a) => a.anio === anio - 1);
  const pendientesInicio = (anterior?.pendienteFin ?? []).filter((p) => p.anio >= anio - 4);
  const retVentas = [...porValor.values()].reduce((s, v) => s + v.retencion, 0);
  return {
    anio, persona, dividendos: div, intereses: inte, transmisiones, extranjero: ext, compensacion: actual, pendientesInicio,
    retenciones: div.retencion + inte.retencion + retVentas, sinCambio,
  };
}
