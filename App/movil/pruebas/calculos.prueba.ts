/**
 * Pruebas de los calculos que acaban en la renta o en las decisiones: FIFO, regla de los 2 meses, compensacion,
 * escala del ahorro, borrador de la renta, TIR/TWR y reparto del DCA. Casos pequenos con el resultado hecho a mano.
 * Ejecutar desde app\movil:  npm run pruebas
 */
import { proyectar } from '../src/lib/analisis';
import { pesos, posiciones, repartoDCA } from '../src/lib/calculos';
import { fifo } from '../src/lib/fifo';
import { borradorRenta, compensacion, cuotaAhorro, perdidasBloqueadas, simularVenta } from '../src/lib/fiscal';
import { cierresDudosos, informePosiciones, pdfInforme } from '../src/lib/informe';
import { anchoTexto, enLineas } from '../src/lib/pdf';
import { resumen, sinRebalanceo, xirr, type Dia } from '../src/lib/rentabilidad';
import type { Activo, Dividendo, Operacion, Pata } from '../src/lib/tipos';

// ---------------------------------------------------------------- mini marco de pruebas
let fallos = 0, total = 0;
function prueba(nombre: string, f: () => void) {
  total++;
  try { f(); console.log(`  ok  ${nombre}`); } catch (e: any) { fallos++; console.log(`  MAL ${nombre}\n      ${e?.message ?? e}`); }
}
function igual(real: unknown, esperado: unknown, que = '') {
  if (JSON.stringify(real) !== JSON.stringify(esperado)) throw new Error(`${que} esperaba ${JSON.stringify(esperado)} y salió ${JSON.stringify(real)}`);
}
function cerca(real: number | null | undefined, esperado: number, tol = 0.005, que = '') {
  if (real == null || Math.abs(real - esperado) > tol) throw new Error(`${que} esperaba ${esperado} y salió ${real}`);
}

// ---------------------------------------------------------------- datos de ejemplo
let sig = 1;
const op = (o: Partial<Operacion> & Pick<Operacion, 'fecha' | 'tipo' | 'cantidad' | 'importe_eur'>): Operacion => ({
  id: sig++, activo_id: 1, titular_id: 1, plataforma_id: null, es_traspaso: false, traspaso_id: null,
  precio: o.importe_eur / o.cantidad, moneda: 'EUR', tipo_cambio: 1, gastos_eur: 0, retencion_eur: 0, notas: null, origen: 'prueba',
  motivo: 'normal', cuenta_id: null, cuenta_estimada: false, razon: null, ...o,
});
const activo = (id: number, tipo: string, isin: string | null = 'ES0000000001'): Activo => ({
  id, nombre: `Activo ${id}`, isin, simbolo_precio: null, moneda: 'EUR', tipo, pata: null, en_sistema: false,
  traspasable: tipo === 'fondo', vigente: true, notas: null, ter: null, ter_estimado: false, exposicion: null,
});
const div = (d: Partial<Dividendo> & Pick<Dividendo, 'fecha' | 'bruto'>): Dividendo => ({
  id: sig++, activo_id: 1, titular_id: 1, retencion: 0, gastos: 0, liquido: d.bruto, moneda: 'EUR', fx_eur: null, ...d,
});
const RAMON = { id: 1, nombre: 'Persona 1' };
const GANANCIAL = 3;

console.log('FIFO');
prueba('vende primero los títulos más antiguos', () => {
  const ops = [
    op({ fecha: '2024-01-10', tipo: 'compra', cantidad: 10, importe_eur: 1000 }),
    op({ fecha: '2024-02-10', tipo: 'compra', cantidad: 10, importe_eur: 1200 }),
    op({ fecha: '2024-06-10', tipo: 'venta', cantidad: 15, importe_eur: 1950 }),
  ];
  const r = fifo(ops);
  igual(r.realizadas.length, 2, 'lotes vendidos');
  cerca(r.realizadas[0].ganancia, 300, 0.005, 'lote 1');
  cerca(r.realizadas[1].ganancia, 50, 0.005, 'lote 2');
  cerca(r.realizadas.reduce((s, x) => s + x.ganancia, 0), 350, 0.005, 'ganancia total');
  const quedan = r.lotes.get('1|1')!;
  cerca(quedan[0].cantidad, 5, 1e-9, 'títulos que quedan'); cerca(quedan[0].coste, 600, 0.005, 'coste que queda');
});
prueba('un traspaso entre fondos no genera ganancia y conserva fecha y coste', () => {
  const ops = [
    op({ fecha: '2020-01-01', tipo: 'compra', cantidad: 10, importe_eur: 1000 }),
    op({ fecha: '2024-01-01', tipo: 'venta', cantidad: 10, importe_eur: 1500, motivo: 'traspaso', traspaso_id: 't1' }),
    op({ fecha: '2024-01-03', tipo: 'compra', activo_id: 2, cantidad: 50, importe_eur: 1500, motivo: 'traspaso', traspaso_id: 't1' }),
  ];
  const r = fifo(ops);
  igual(r.realizadas.length, 0, 'ganancias');
  const l = r.lotes.get('2|1')![0];
  igual(l.fecha, '2020-01-01', 'fecha del lote'); cerca(l.coste, 1000, 0.005, 'coste'); cerca(l.cantidad, 50, 1e-9, 'títulos');
});
prueba('tras un traspaso, el precio medio es el de entrada y el coste fiscal, el heredado', () => {
  const ops = [
    op({ fecha: '2024-01-01', tipo: 'compra', cantidad: 10, importe_eur: 2000 }),
    op({ fecha: '2024-06-01', tipo: 'venta', cantidad: 10, importe_eur: 1500, motivo: 'traspaso', traspaso_id: 't2' }),
    op({ fecha: '2024-06-03', tipo: 'compra', activo_id: 2, cantidad: 50, importe_eur: 1500, motivo: 'traspaso', traspaso_id: 't2' }),
    // split 2:1 del segundo: no cambia ninguno de los dos costes
    op({ fecha: '2024-07-01', tipo: 'venta', activo_id: 2, cantidad: 50, importe_eur: 0, motivo: 'split', traspaso_id: 's2' }),
    op({ fecha: '2024-07-01', tipo: 'compra', activo_id: 2, cantidad: 100, importe_eur: 0, motivo: 'split', traspaso_id: 's2' }),
  ];
  const p = posiciones(ops, new Map([[1, activo(1, 'fondo')], [2, activo(2, 'fondo')]]), new Map([[2, { fecha: '2024-08-01', precio: 16 }]])).posiciones;
  igual(p.length, 1, 'posiciones');
  cerca(p[0].coste, 2000, 0.005, 'coste fiscal'); cerca(p[0].ganancia, -400, 0.005, 'plusvalía fiscal');
  cerca(p[0].coste_entrada, 1500, 0.005, 'coste de entrada'); cerca(p[0].ganancia_entrada, 100, 0.005, 'ganancia en el fondo');
});
prueba('avisa si se venden más títulos de los que hay', () => {
  const r = fifo([op({ fecha: '2024-01-01', tipo: 'compra', cantidad: 5, importe_eur: 500 }), op({ fecha: '2024-02-01', tipo: 'venta', cantidad: 8, importe_eur: 800 })]);
  igual(r.avisos.length, 1, 'avisos');
});

console.log('Informe de fin de año');
prueba('solo cuentan las operaciones hasta el 31 de diciembre, al cierre de entonces', () => {
  const ops = [
    op({ fecha: '2023-05-01', tipo: 'compra', cantidad: 10, importe_eur: 1000 }),
    op({ fecha: '2023-12-31', tipo: 'compra', cantidad: 5, importe_eur: 600 }),
    op({ fecha: '2024-01-01', tipo: 'venta', cantidad: 15, importe_eur: 3000 }),
  ];
  const base = { hoy: '2026-12-25', ops, activos: new Map([[1, activo(1, 'etf')]]), titulares: [RAMON] };
  const r = informePosiciones({ ...base, anio: 2023, cierres: new Map([[1, { fecha: '2023-12-29', precio: 120 }]]) });
  igual(r.fecha, '2023-12-31', 'fecha'); cerca(r.totales.valor, 1800, 0.005, 'valor'); cerca(r.totales.ganancia, 200, 0.005, 'plusvalía');
  igual(cierresDudosos(r), { sinCierre: [], atrasados: [] }, 'dudosos');
  igual(informePosiciones({ ...base, anio: 2024, cierres: new Map() }).grupos.length, 0, 'posiciones en 2024');
});
prueba('sin cierre: precio de la última orden ajustado por el split, y señalado', () => {
  const ops = [
    op({ fecha: '2023-05-01', tipo: 'compra', cantidad: 2, importe_eur: 2000 }),
    op({ fecha: '2023-06-01', tipo: 'venta', cantidad: 2, importe_eur: 0, motivo: 'split', traspaso_id: 's9' }),
    op({ fecha: '2023-06-01', tipo: 'compra', cantidad: 20, importe_eur: 0, motivo: 'split', traspaso_id: 's9' }),
    op({ fecha: '2024-02-01', tipo: 'compra', cantidad: 1, importe_eur: 500 }),
  ];
  const r = informePosiciones({ anio: 2023, hoy: '2026-12-25', ops, activos: new Map([[1, activo(1, 'accion')]]), titulares: [RAMON], cierres: new Map() });
  const p = r.grupos[0].posiciones[0];
  cerca(p.precio, 100, 0.005, 'precio'); cerca(p.valor, 2000, 0.005, 'valor'); igual(p.origen_precio, 'orden', 'origen');
  igual(cierresDudosos(r).sinCierre.length, 1, 'sin cierre');
});
prueba('año en curso: a día de hoy, y un cierre de hace más de 7 días queda señalado', () => {
  const r = informePosiciones({ anio: 2026, hoy: '2026-12-25', ops: [op({ fecha: '2026-01-10', tipo: 'compra', cantidad: 1, importe_eur: 10 })],
    activos: new Map([[1, activo(1, 'fondo')]]), titulares: [RAMON], cierres: new Map([[1, { fecha: '2026-12-10', precio: 12 }]]) });
  igual([r.fecha, r.provisional], ['2026-12-25', true], 'fecha'); igual(cierresDudosos(r).atrasados.length, 1, 'atrasados');
});
prueba('un traspaso a caballo del año sale como dinero en traspaso, no como posición', () => {
  const ops = [
    op({ fecha: '2023-01-01', tipo: 'compra', cantidad: 10, importe_eur: 1000 }),
    op({ fecha: '2023-12-28', tipo: 'venta', cantidad: 10, importe_eur: 1500, motivo: 'traspaso', traspaso_id: 't9' }),
    op({ fecha: '2024-01-03', tipo: 'compra', activo_id: 2, cantidad: 50, importe_eur: 1500, motivo: 'traspaso', traspaso_id: 't9' }),
  ];
  const r = informePosiciones({ anio: 2023, hoy: '2026-12-25', ops, activos: new Map([[1, activo(1, 'fondo')], [2, activo(2, 'fondo')]]), titulares: [RAMON], cierres: new Map() });
  igual(r.grupos.length, 0, 'posiciones'); igual(r.enTraspaso.length, 1, 'traspasos'); cerca(r.enTraspaso[0].importe, 1500, 0.005, 'importe');
});
prueba('el PDF está bien formado: índice de objetos y número de páginas', () => {
  const ops = Array.from({ length: 60 }, (_, i) => op({ fecha: '2023-01-01', tipo: 'compra', activo_id: i + 1, cantidad: 1, importe_eur: 100 }));
  const r = informePosiciones({ anio: 2023, hoy: '2026-12-25', ops, activos: new Map(ops.map((o) => [o.activo_id, activo(o.activo_id, 'fondo')])), titulares: [RAMON], cierres: new Map() });
  const s = Array.from(pdfInforme(r, '2026-12-25', () => ({ tit: 2, precio: 2 })), (c) => String.fromCharCode(c)).join('');
  const xref = Number(/startxref\n(\d+)/.exec(s)![1]);
  igual(s.slice(xref, xref + 4), 'xref', 'posición del índice');
  s.slice(xref).split('\n').filter((l) => l.endsWith(' n ')).forEach((l, i) => {
    const o = `${i + 1} 0 obj`; igual(s.substr(Number(l.slice(0, 10)), o.length), o, 'objeto');
  });
  const paginas = Number(/\/Count (\d+)/.exec(s)![1]);
  igual(paginas > 1 && paginas === s.split('/Type /Page ').length - 1, true, 'páginas');
});
prueba('texto del PDF: anchos de Helvetica y reparto en líneas', () => {
  cerca(anchoTexto('año €', 10), 25.02 + 0, 0.005, 'ancho');
  igual(enLineas('uno dos tres', anchoTexto('uno dos', 9), 9), ['uno dos', 'tres'], 'líneas');
});

console.log('Fiscal');
prueba('escala del ahorro: 10.000 € pagan 1.980 €', () => cerca(cuotaAhorro(10000), 1980));
prueba('escala del ahorro: 0 € pagan 0 €', () => cerca(cuotaAhorro(0), 0));
prueba('regla de los 2 meses: recomprar 15 días después bloquea la pérdida', () => {
  const ops = [
    op({ fecha: '2024-01-01', tipo: 'compra', cantidad: 10, importe_eur: 1000 }),
    op({ fecha: '2024-03-01', tipo: 'venta', cantidad: 10, importe_eur: 800 }),
    op({ fecha: '2024-03-15', tipo: 'compra', cantidad: 10, importe_eur: 790 }),
  ];
  const b = perdidasBloqueadas(ops, fifo(ops).realizadas, new Map([[1, activo(1, 'accion')]]));
  igual(b.length, 1, 'ventas bloqueadas'); cerca(b[0].bloqueada, -200, 0.005, 'pérdida bloqueada');
});
prueba('regla de los 2 meses: recomprar 3 meses después no bloquea', () => {
  const ops = [
    op({ fecha: '2024-01-01', tipo: 'compra', cantidad: 10, importe_eur: 1000 }),
    op({ fecha: '2024-03-01', tipo: 'venta', cantidad: 10, importe_eur: 800 }),
    op({ fecha: '2024-06-15', tipo: 'compra', cantidad: 10, importe_eur: 790 }),
  ];
  igual(perdidasBloqueadas(ops, fifo(ops).realizadas, new Map([[1, activo(1, 'accion')]])).length, 0, 'ventas bloqueadas');
});
prueba('regla de los 2 meses: comprar y vender con pérdida antes de 2 meses no bloquea', () => {
  const ops = [
    op({ fecha: '2024-02-01', tipo: 'compra', cantidad: 10, importe_eur: 1000 }),
    op({ fecha: '2024-03-01', tipo: 'venta', cantidad: 10, importe_eur: 800 }),
  ];
  igual(perdidasBloqueadas(ops, fifo(ops).realizadas, new Map([[1, activo(1, 'accion')]])).length, 0, 'ventas bloqueadas');
});
prueba('simular venta: no avisa de recompra por los títulos que se venden', () => {
  const ops = [op({ fecha: '2024-02-01', tipo: 'compra', cantidad: 10, importe_eur: 1000 })];
  const s = simularVenta({ ops, activos: new Map([[1, activo(1, 'accion')]]), titulares: [RAMON], dividendos: [], activo: 1, titular: 1, cantidad: 10, precio: 80, fecha: '2024-03-01' });
  cerca(s.ganancia, -200, 0.005, 'pérdida'); igual(s.bloqueo?.compras.length, 0, 'compras que bloquean');
});
prueba('compensación: pérdida contra el 25 % de dividendos y el resto a años siguientes', () => {
  // 2024: pierde 1.000 y cobra 2.000 de dividendos -> compensa 500 (25 %), quedan 500 pendientes.
  // 2025: gana 300 y cobra 400 -> aplica 300 contra ganancias y 100 contra el 25 % de 400; quedan 100.
  const ops = [
    op({ fecha: '2023-01-01', tipo: 'compra', cantidad: 10, importe_eur: 2000 }),
    op({ fecha: '2024-05-01', tipo: 'venta', cantidad: 10, importe_eur: 1000 }),
    op({ fecha: '2024-06-01', tipo: 'compra', activo_id: 2, cantidad: 10, importe_eur: 1000 }),
    op({ fecha: '2025-05-01', tipo: 'venta', activo_id: 2, cantidad: 10, importe_eur: 1300 }),
  ];
  const divs = [div({ fecha: '2024-07-01', bruto: 2000 }), div({ fecha: '2025-07-01', bruto: 400 })];
  const c = compensacion(fifo(ops).realizadas, divs, 1);
  const a24 = c.find((x) => x.anio === 2024)!, a25 = c.find((x) => x.anio === 2025)!;
  cerca(a24.cruce, 500, 0.005, '2024 cruce'); cerca(a24.base, 1500, 0.005, '2024 base');
  cerca(a24.pendienteFin[0]?.importe, 500, 0.005, '2024 pendiente');
  cerca(a25.compensadoAnterior, 400, 0.005, '2025 compensado'); cerca(a25.base, 300, 0.005, '2025 base');
  cerca(a25.pendienteFin[0]?.importe, 100, 0.005, '2025 pendiente');
});
prueba('compensación: lo ganancial cuenta al 50 % para cada persona', () => {
  const c = compensacion([], [div({ fecha: '2024-03-01', bruto: 1000, titular_id: GANANCIAL })], 1);
  cerca(c[0].rcm, 500, 0.005, 'dividendos de la persona');
});
prueba('borrador de la renta: dividendos, extranjero y ventas por valor', () => {
  const activos = new Map([[1, activo(1, 'etf', 'IE0000000001')], [2, activo(2, 'accion', 'ES0000000002')]]);
  const ops = [
    op({ fecha: '2024-01-01', tipo: 'compra', activo_id: 2, cantidad: 10, importe_eur: 1000, titular_id: GANANCIAL }),
    op({ fecha: '2025-02-01', tipo: 'venta', activo_id: 2, cantidad: 4, importe_eur: 600, titular_id: GANANCIAL }),
    op({ fecha: '2025-03-01', tipo: 'venta', activo_id: 2, cantidad: 6, importe_eur: 660, titular_id: GANANCIAL }),
  ];
  const divs = [
    div({ fecha: '2025-04-01', activo_id: 2, bruto: 100, retencion: 19, titular_id: GANANCIAL }),   // español
    div({ fecha: '2025-05-01', activo_id: 1, bruto: 200, retencion: 30, titular_id: 1 }),           // extranjero (15 %)
    div({ fecha: '2024-05-01', activo_id: 1, bruto: 999, titular_id: 1 }),                          // otro año
  ];
  const b = borradorRenta({ anio: 2025, persona: RAMON, ops, realizadas: fifo(ops).realizadas, dividendos: divs, activos });
  cerca(b.dividendos.integro, 250, 0.005, 'íntegros (50 + 200)');
  cerca(b.dividendos.retencion, 9.5, 0.005, 'retención española');
  cerca(b.extranjero.rendimientos, 200, 0.005, 'rendimientos extranjeros');
  cerca(b.extranjero.deducible, 30, 0.005, 'deducible (15 % < 19 %)');
  igual(b.transmisiones.length, 1, 'clases');
  const v = b.transmisiones[0].valores[0];
  igual(b.transmisiones[0].clase, 'acciones', 'clase');
  igual(v.ventas, 2, 'ventas del valor');
  cerca(v.transmision, 630, 0.005, 'transmisión (50 % de 1.260)'); cerca(v.adquisicion, 500, 0.005, 'adquisición (50 % de 1.000)');
  cerca(v.resultado, 130, 0.005, 'resultado');
});

console.log('Rentabilidad');
prueba('TIR: 1.000 € que son 1.100 € un año después ≈ 10 %', () => cerca(xirr([{ fecha: '2021-01-01', importe: -1000 }, { fecha: '2022-01-01', importe: 1100 }]), 0.10, 1e-4));
prueba('TIR: sin flujos de los dos signos no hay TIR', () => igual(xirr([{ fecha: '2021-01-01', importe: -1000 }]), null));
prueba('TWR: +10 % y luego −10 % dejan −1 % (sin importar las aportaciones)', () => {
  const p = { RV: { valor: 0, flujo: 0, ganancia: 0, rent: null }, ORO: { valor: 0, flujo: 0, ganancia: 0, rent: null }, RF: { valor: 0, flujo: 0, ganancia: 0, rent: null }, CASH: { valor: 0, flujo: 0, ganancia: 0, rent: null } };
  const serie: Dia[] = [
    { fecha: '2024-01-02', valor: 1100, flujo: 0, ganancia: 100, rent: 0.10, patas: p },
    { fecha: '2024-01-03', valor: 5990, flujo: 5000, ganancia: -110, rent: -0.10, patas: p },
  ];
  cerca(resumen(serie, 1000, '2024-01-01')!.twr, -0.01, 1e-9, 'TWR');
});

prueba('sin rebalanceo: cada pata rinde lo suyo y lo nuevo va a los pesos objetivo', () => {
  const pata = (valor: number, rent: number | null) => ({ valor, flujo: 0, ganancia: 0, rent });
  // Dia 1: 500 RV + 500 RF. Dia 2: RV +20 %, RF 0 %, entran 100 € (real: van a RF). Real final = 600 + 600 = 1.200.
  const serie: Dia[] = [
    { fecha: '2024-01-01', valor: 1000, flujo: 0, ganancia: 0, rent: 0, patas: { RV: pata(500, 0), ORO: pata(0, null), RF: pata(500, 0), CASH: pata(0, null) } },
    { fecha: '2024-01-02', valor: 1200, flujo: 100, ganancia: 100, rent: 0.1, patas: { RV: pata(600, 0.2), ORO: pata(0, null), RF: pata(600, 0), CASH: pata(0, null) } },
  ];
  const r = sinRebalanceo(serie, { RV: 0.5, ORO: 0, RF: 0.5, CASH: 0 })!;
  // Sin rebalancear: RV 500 x 1,2 + 50 = 650; RF 500 + 50 = 550 -> 1.200 (mismo dinero), pesos 54 % / 46 %
  cerca(r.valorSin, 1200, 0.005, 'valor'); cerca(r.twrSin, 0.1, 1e-9, 'TWR'); cerca(r.pesosSin.RV, 650 / 1200, 1e-9, 'peso RV');
});

console.log('Sistema');
prueba('reparto del DCA: todo a la pata que falta', () => {
  const objetivos = (['RV', 'ORO', 'RF', 'CASH'] as Pata[]).map((pata, i) => ({ pata, peso: [0.3, 0.25, 0.25, 0.2][i], banda: null }));
  const pos = (['RV', 'ORO', 'RF', 'CASH'] as Pata[]).map((pata, i) => ({
    activo: { ...activo(10 + i, 'etf'), pata, en_sistema: true }, titular_id: 1, cantidad: 1, coste: 0, precio: null, fecha_precio: null,
    valor: [300, 250, 250, 100][i], ganancia: 0, coste_entrada: 0, ganancia_entrada: 0,
  }));
  const w = pesos(pos, objetivos);
  const r = repartoDCA(w.patas, w.total, 100);
  cerca(r.CASH, 100, 0.005, 'monetario'); cerca(r.RV + r.ORO + r.RF, 0, 0.005, 'resto');
});
prueba('reparto del DCA: si no falta nada, según los pesos objetivo', () => {
  const objetivos = (['RV', 'ORO', 'RF', 'CASH'] as Pata[]).map((pata, i) => ({ pata, peso: [0.3, 0.25, 0.25, 0.2][i], banda: null }));
  const pos = (['RV', 'ORO', 'RF', 'CASH'] as Pata[]).map((pata, i) => ({
    activo: { ...activo(10 + i, 'etf'), pata, en_sistema: true }, titular_id: 1, cantidad: 1, coste: 0, precio: null, fecha_precio: null,
    valor: [300, 250, 250, 200][i], ganancia: 0, coste_entrada: 0, ganancia_entrada: 0,
  }));
  const w = pesos(pos, objetivos);
  const r = repartoDCA(w.patas, w.total, 1000);
  cerca(r.RV, 300, 0.005, 'RV'); cerca(r.CASH, 200, 0.005, 'monetario');
});

console.log('Proyección');
prueba('remuestreo histórico: con +1 % cada mes, 100 € son 112,68 € al año', () => {
  const r = proyectar({ inicial: 100, mensual: 0, anios: 1, mu: 0, sigma: 0, inflacion: 0, deflactar: false, anioInicio: 2027, mesInicio: 1,
    anioParada: null, gasto: 0, historico: Array(24).fill(0.01), caminos: 20 });
  cerca(r[1].p50, 100 * Math.pow(1.01, 12), 1e-6, 'valor');
});
prueba('remuestreo histórico: los bloques son meses seguidos de la historia', () => {
  // Historia: 12 meses a -10 % y 12 a +0 %. Un bloque de 12 empezando en un mes al azar recorre meses seguidos,
  // así que el resultado de un año es 0,9^n con n entre 0 y 12; nunca se mezclan meses sueltos al azar.
  const h = [...Array(12).fill(-0.1), ...Array(12).fill(0)];
  const r = proyectar({ inicial: 100, mensual: 0, anios: 1, mu: 0, sigma: 0, inflacion: 0, deflactar: false, anioInicio: 2027, mesInicio: 1,
    anioParada: null, gasto: 0, historico: h, caminos: 200 });
  for (const v of [r[1].p10, r[1].p50, r[1].p90]) {
    const n = Math.log(v / 100) / Math.log(0.9);
    cerca(n, Math.round(n), 1e-6, `meses a -10 % (${n.toFixed(3)})`);
  }
  if (r[1].p10 >= r[1].p90) throw new Error('sin dispersión entre escenarios');
});

console.log(`\n${total - fallos} de ${total} pruebas bien${fallos ? `, ${fallos} MAL` : ''}.`);
if (fallos) throw new Error(`${fallos} pruebas fallidas`);
