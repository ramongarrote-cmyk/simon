import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Boton, Campo, Chips, Fila, Grafico, GraficoBarras, Leyenda, Pantalla, T, Tarjeta, useTema } from '../../components/ui';
import { Alert } from '../../lib/aviso';
import { useDatos } from '../../lib/datos';
import { eur, leerNumero, signo } from '../../lib/formato';
import { supabase, todas } from '../../lib/supabase';

type Cat = 'invertido' | 'urbanitae' | 'bancos' | 'metalico' | 'me_deben' | 'debo' | 'vivienda' | 'ingresos' | 'extra' | 'vivienda_mov';
interface Partida { id: number; nombre: string; categoria: Cat }

const PARTIDAS: { c: Cat; texto: string; manual: boolean }[] = [
  { c: 'invertido', texto: 'Invertido', manual: false },
  { c: 'urbanitae', texto: 'Invertido en Urbanitae', manual: true },
  { c: 'bancos', texto: 'Efectivo en bancos y cuentas', manual: true },
  { c: 'metalico', texto: 'Efectivo en metálico', manual: true },
  { c: 'me_deben', texto: 'Lo que me deben', manual: true },
  { c: 'debo', texto: 'Lo que debo', manual: true },
  { c: 'vivienda', texto: 'Vivienda (estimada)', manual: true },
];
/** Flujos del mes: no son saldos y no se arrastran de un mes a otro. */
const FLUJOS: { c: Cat; texto: string; ayuda: string; negativo: boolean }[] = [
  { c: 'ingresos', texto: 'Sueldos netos cobrados', ayuda: 'lo que entró de nóminas ese mes', negativo: false },
  { c: 'extra', texto: 'Ingresos extraordinarios', ayuda: 'herencias, regalos, ventas… (no cuentan como ahorro)', negativo: false },
  { c: 'vivienda_mov', texto: 'Dinero puesto en vivienda', ayuda: 'compra u obras en positivo; venta en negativo', negativo: true },
];
type Analisis = { clave: string; etiqueta: string; dP: number; rend: number; extra: number; vivMov: number; ahorro: number; ingresos: number | null; gasto: number | null; mesesSinSueldo: number };
const METRICAS = [{ valor: 'ahorro', texto: 'Ahorro' }, { valor: 'rend', texto: 'Rendimiento' }, { valor: 'gasto', texto: 'Gasto' }, { valor: 'tasa', texto: '% ahorro' }];
const ABR = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
/** '2026-11-30' -> '30-nov-2026' */
const fechaLarga = (f: string) => `${Number(f.slice(8, 10))}-${ABR[Number(f.slice(5, 7)) - 1]}-${f.slice(0, 4)}`;
/** Ultimo dia natural del mes ('2026-11-01' -> '2026-11-30'). */
const finMes = (m: string) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).toISOString().slice(0, 10);
const sumarMes = (m: string, k: number) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + k, 1)).toISOString().slice(0, 10);
/** Ultimo dia laborable (lunes a viernes) del mes. */
function ultimoLaborable(m: string) {
  const d = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0));
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
const PERIODOS = [{ valor: 12, texto: '1 año' }, { valor: 36, texto: '3 años' }, { valor: 60, texto: '5 años' }, { valor: 0, texto: 'Todo' }];

export default function Patrimonio() {
  const t = useTema();
  const d = useDatos();
  const [partidas, setPartidas] = useState<Partida[]>([]);
  const [saldos, setSaldos] = useState<{ partida_id: number; mes: string; importe: number }[]>([]);
  const [invApp, setInvApp] = useState<Map<string, number>>(new Map());
  const [flujoApp, setFlujoApp] = useState<Map<string, number>>(new Map());
  const [escalaA, setEscalaA] = useState<'mes' | 'anio'>('anio');
  const [metrica, setMetrica] = useState('ahorro');
  const [barraA, setBarraA] = useState<number | null>(null);
  const [origen, setOrigen] = useState<'abajo' | 'evolucion' | 'ahorro'>('abajo');
  const [error, setError] = useState<string | null>(null);
  const [ancho, setAncho] = useState(0);
  const [periodo, setPeriodo] = useState(36);
  const [toque, setToque] = useState<number | null>(null);
  const [mesCierre, setMesCierre] = useState<string | null>(null);
  const [valores, setValores] = useState<Partial<Record<Cat, string>>>({});
  const [guardando, setGuardando] = useState(false);
  const [ocultas, setOcultas] = useState<string[]>([]);
  const [escala, setEscala] = useState<'mes' | 'anio'>('mes');
  const [conViv, setConViv] = useState(false);
  const [barra, setBarra] = useState<number | null>(null);

  const desde: string = d.config.patrimonio_neto?.inversiones_app_desde ?? '2026-12-01';
  const hoyTxt = new Date().toISOString().slice(0, 10);
  const mesHoy = hoyTxt.slice(0, 7) + '-01';
  /** Fecha a la que se refieren los datos de un mes: su ultimo dia (o hoy, si el mes no ha terminado). */
  const fechaDe = (m: string) => (m >= mesHoy ? `hoy, ${fechaLarga(hoyTxt)}` : fechaLarga(finMes(m)));

  const cargar = useCallback(async () => {
    let filas: any[];
    try {
      filas = await todas<any>((a, b) => supabase.from('pat_saldos').select('*').order('mes').order('partida_id').range(a, b));
    } catch (e: any) { setError(e.message); return; }
    const [p, inv] = await Promise.all([supabase.from('pat_partidas').select('id,nombre,categoria'), supabase.rpc('patrimonio')]);
    const e = p.error ?? inv.error;
    if (e) { setError(e.message); return; }
    setError(null);
    setPartidas((p.data ?? []) as Partida[]);
    setSaldos(filas.map((x) => ({ partida_id: x.partida_id, mes: x.mes, importe: Number(x.importe) })));
    // Valor de lo invertido en la app al final de cada mes (el mes en curso: hoy)
    const m = new Map<string, number>(), f = new Map<string, number>();
    for (const r of (inv.data ?? []) as any[]) { const k = String(r.fecha).slice(0, 7) + '-01'; m.set(k, Number(r.valor)); f.set(k, Number(r.flujo)); }
    setInvApp(m); setFlujoApp(f);
  }, []);
  useFocusEffect(useCallback(() => { cargar(); }, [cargar]));

  /** ¿Han llegado ya los precios de fin de mes de todo lo que tiene cotizacion? */
  const consolidado = useCallback((mes: string) => {
    if (mes >= mesHoy) return false;
    const f = ultimoLaborable(mes);
    return d.calc.posiciones.every((p) => { const u = d.precios.get(p.activo.id); return !u || u.fecha >= f; });
  }, [d.calc.posiciones, d.precios, mesHoy]);

  const meses = useMemo(() => {
    const catDe = new Map(partidas.map((p) => [p.id, p.categoria]));
    const porMes = new Map<string, Partial<Record<Cat, number>>>();
    for (const s of saldos) {
      const c = catDe.get(s.partida_id);
      if (!c) continue;
      if (!porMes.has(s.mes)) porMes.set(s.mes, {});
      porMes.get(s.mes)![c] = s.importe;
    }
    for (let m = desde; m <= mesHoy; m = sumarMes(m, 1)) if (!porMes.has(m)) porMes.set(m, {});
    // Meses del historico sin foto de saldos (solo flujos): sus flujos pasan al siguiente mes con foto,
    // porque la variacion del patrimonio se mide entre dos fotos.
    const esFlujo = (c: string) => FLUJOS.some((f) => f.c === c);
    const pendiente: Partial<Record<Cat, number>> = {};
    const claves = [...porMes.keys()].sort().filter((mes) => {
      const v = porMes.get(mes)!;
      if (mes >= desde || Object.keys(v).some((c) => !esFlujo(c))) {
        for (const [c, x] of Object.entries(pendiente)) v[c as Cat] = (v[c as Cat] ?? 0) + (x ?? 0);
        for (const c of Object.keys(pendiente)) delete pendiente[c as Cat];
        return true;
      }
      for (const [c, x] of Object.entries(v)) pendiente[c as Cat] = (pendiente[c as Cat] ?? 0) + (x ?? 0);
      return false;
    });
    const ultimo: Partial<Record<Cat, number>> = {};
    return claves.map((mes) => {
      const v = { ...porMes.get(mes)! };
      let arrastrado = false;
      if (mes >= desde) {
        for (const p of PARTIDAS) if (p.manual && v[p.c] == null && ultimo[p.c] != null) { v[p.c] = ultimo[p.c]; arrastrado = true; }
        v.invertido = invApp.get(mes) ?? 0;
      }
      for (const p of PARTIDAS) if (v[p.c] != null) ultimo[p.c] = v[p.c];
      const g = (c: Cat) => v[c] ?? 0;
      const total = g('invertido') + g('urbanitae') + g('bancos') + g('metalico') + g('me_deben') - g('debo');
      return { mes, v, total, conVivienda: total + g('vivienda'), arrastrado };
    });
  }, [saldos, partidas, invApp, desde, mesHoy]);

  const estado = (mes: string) => (mes < desde ? 'dato del Excel' : mes >= mesHoy ? 'mes en curso: valor de hoy'
    : consolidado(mes) ? 'cierre de mes consolidado' : `provisional: faltan valores liquidativos del ${fechaLarga(ultimoLaborable(mes))}`);

  const ult = meses[meses.length - 1];
  const ant = meses[meses.length - 2];
  const haceAnio = ult ? meses.find((x) => x.mes === sumarMes(ult.mes, -12)) : undefined;
  const vis = periodo && ult ? meses.filter((x) => x.mes > sumarMes(ult.mes, -periodo)) : meses;
  const sel = toque != null && toque < vis.length ? vis[toque] : null;

  function abrirCierre(m: string) {
    const fila = meses.find((x) => x.mes === m);
    const v: Partial<Record<Cat, string>> = {};
    for (const p of [...PARTIDAS.filter((x) => x.manual), ...FLUJOS]) { const n = fila?.v[p.c]; v[p.c] = n != null ? String(n).replace('.', ',') : ''; }
    setValores(v); setMesCierre(m);
  }
  async function guardarCierre(mes: string) {
    const filas: { partida_id: number; mes: string; importe: number }[] = [];
    for (const p of PARTIDAS.filter((x) => x.manual)) {
      const id = partidas.find((x) => x.categoria === p.c)?.id;
      if (!id) continue;
      const txt = (valores[p.c] ?? '').trim();
      const n = txt ? leerNumero(txt) : 0;
      if (!Number.isFinite(n) || n < 0) return Alert.alert('Importe', `Revisa «${p.texto}»: un número positivo («Lo que debo» ya resta solo).`);
      filas.push({ partida_id: id, mes, importe: Math.round(n * 100) / 100 });
    }
    const borrar: number[] = [];
    for (const p of FLUJOS) {
      const id = partidas.find((x) => x.categoria === p.c)?.id;
      if (!id) continue;
      const txt = (valores[p.c] ?? '').trim();
      if (!txt) { borrar.push(id); continue; }
      const n = leerNumero(txt);
      if (!Number.isFinite(n) || (!p.negativo && n < 0)) return Alert.alert('Importe', `Revisa «${p.texto}».`);
      filas.push({ partida_id: id, mes, importe: Math.round(n * 100) / 100 });
    }
    setGuardando(true);
    if (borrar.length) await supabase.from('pat_saldos').delete().eq('mes', mes).in('partida_id', borrar);
    const { error: e } = await supabase.from('pat_saldos').upsert(filas);
    setGuardando(false);
    if (e) return Alert.alert('No se ha guardado', e.message);
    setMesCierre(null); await cargar();
  }

  const desglose = (x: NonNullable<typeof ult>, tam = 15) => PARTIDAS.filter((p) => p.c !== 'vivienda' && Math.abs(x.v[p.c] ?? 0) > 0.5).map((p) => (
    <Fila key={p.c} izq={<T tam={tam}>{p.texto}</T>} der={<T tam={tam} color={p.c === 'debo' ? t.mal : t.texto}>{eur(p.c === 'debo' ? -(x.v[p.c] ?? 0) : x.v[p.c] ?? 0)}</T>}
      sub={p.c === 'invertido' && tam >= 15 ? estado(x.mes) : undefined} />
  ));

  // Capas de abajo arriba: cada una se apila sobre las visibles de debajo.
  const SERIES: { clave: string; texto: string; color: string; valor: (x: (typeof meses)[number]) => number }[] = [
    { clave: 'efectivo', texto: 'Efectivo (cuentas + metálico)', color: '#2563EB', valor: (x) => (x.v.bancos ?? 0) + (x.v.metalico ?? 0) },
    { clave: 'invertido', texto: 'Invertido', color: '#16A34A', valor: (x) => (x.v.invertido ?? 0) + (x.v.urbanitae ?? 0) },
    { clave: 'vivienda', texto: 'Vivienda', color: '#A16207', valor: (x) => x.v.vivienda ?? 0 },
  ];
  const visibles = SERIES.filter((x) => !ocultas.includes(x.clave));
  const capas = (() => {
    let acum = vis.map(() => 0);
    return visibles.map((x) => {
      const base = acum; const puntos = vis.map((m, k) => base[k] + Math.max(0, x.valor(m)));
      acum = puntos;
      return { puntos, base, color: x.color };
    });
  })();
  const grafLineas = (w: number, h: number) => (
    <Grafico ancho={w} alto={h} fechas={vis.map((x) => x.mes)} seleccion={sel ? toque : null} onToque={(i) => { setToque(i); setMesCierre(null); }}
      series={capas.length ? [...capas].reverse() : [{ puntos: vis.map(() => 0), color: t.suave }]} />
  );
  const leyenda = <Leyenda items={SERIES.map((x) => ({ clave: x.clave, texto: x.texto, color: x.color }))} ocultas={ocultas} onCambio={setOcultas} />;

  // Variacion mensual o anual, con o sin la vivienda.
  const valorVar = (x: (typeof meses)[number]) => (conViv ? x.conVivienda : x.total);
  const varis: { valor: number; fecha: string; etiqueta: string; categoria?: string }[] = escala === 'mes'
    ? vis.slice(1).map((x, k) => ({ valor: valorVar(x) - valorVar(vis[k]), fecha: x.mes, etiqueta: fechaDe(x.mes) }))
    : (() => {
      const finAnio = new Map<string, (typeof meses)[number]>();
      meses.forEach((x) => finAnio.set(x.mes.slice(0, 4), x));
      const anios = [...finAnio.keys()].sort();
      return anios.slice(1).map((a, k) => {
        const x = finAnio.get(a)!, p = finAnio.get(anios[k])!;
        return { valor: valorVar(x) - valorVar(p), fecha: x.mes, categoria: a,
          etiqueta: x.mes >= mesHoy ? `${a} (hasta hoy, ${fechaLarga(hoyTxt)})` : `${a} (31-dic-${a})` };
      });
    })();
  const iB = barra != null && barra < varis.length ? barra : null;
  const grafBarras = (w: number, h: number) => (
    <GraficoBarras ancho={w} alto={h} valores={varis.map((x) => x.valor)} fechas={escala === 'mes' ? varis.map((x) => x.fecha) : undefined}
      categorias={escala === 'anio' ? varis.map((x) => x.categoria!) : undefined} seleccion={iB ?? undefined} onToque={setBarra}
      bocadillo={iB != null ? [varis[iB].etiqueta, signo(varis[iB].valor, eur(varis[iB].valor))] : undefined} />
  );
  const controlesVar = <View style={{ gap: 6 }}>
    <Chips opciones={[{ valor: 'mes', texto: 'Mensual' }, { valor: 'anio', texto: 'Anual' }]} valor={escala} onCambio={(v) => { setEscala(v as 'mes' | 'anio'); setBarra(null); }} />
    <Chips opciones={[{ valor: 'no', texto: 'Sin la vivienda' }, { valor: 'si', texto: 'Con la vivienda' }]} valor={conViv ? 'si' : 'no'} onCambio={(v) => { setConViv(v === 'si'); setBarra(null); }} />
  </View>;

  // Ahorro, rendimiento y gasto. Variacion del patrimonio (sin vivienda) = rendimiento + ahorro + extraordinarios - dinero puesto en vivienda.
  // Rendimiento = lo que gano lo invertido en la app (variacion de valor menos dinero neto metido) + dividendos cobrados.
  const divMes = useMemo(() => {
    const r = new Map<string, number>();
    for (const x of d.dividendos) { const k = x.fecha.slice(0, 7) + '-01'; r.set(k, (r.get(k) ?? 0) + x.liquido / (x.fx_eur || 1)); }
    return r;
  }, [d.dividendos]);
  const porMes: Analisis[] = meses.slice(1).map((x, k) => {
    const p = meses[k];
    const rend = (invApp.get(x.mes) ?? 0) - (invApp.get(p.mes) ?? 0) - ((flujoApp.get(x.mes) ?? 0) - (flujoApp.get(p.mes) ?? 0)) + (divMes.get(x.mes) ?? 0);
    const dP = x.total - p.total, extra = x.v.extra ?? 0, vivMov = x.v.vivienda_mov ?? 0;
    const ahorro = dP - rend - extra + vivMov;
    const ingresos = x.v.ingresos ?? null;
    return { clave: x.mes, etiqueta: fechaDe(x.mes), dP, rend, extra, vivMov, ahorro, ingresos, gasto: ingresos != null ? ingresos - ahorro : null, mesesSinSueldo: ingresos == null ? 1 : 0 };
  });
  const porAnio: Analisis[] = (() => {
    const g = new Map<string, Analisis>();
    for (const a of porMes) {
      const y = a.clave.slice(0, 4);
      const o = g.get(y) ?? { clave: y, etiqueta: a.clave >= mesHoy.slice(0, 4) ? `${y} (hasta hoy)` : y, dP: 0, rend: 0, extra: 0, vivMov: 0, ahorro: 0, ingresos: null, gasto: null, mesesSinSueldo: 0 };
      o.dP += a.dP; o.rend += a.rend; o.extra += a.extra; o.vivMov += a.vivMov; o.ahorro += a.ahorro; o.mesesSinSueldo += a.mesesSinSueldo;
      if (a.ingresos != null) o.ingresos = (o.ingresos ?? 0) + a.ingresos;
      g.set(y, o);
    }
    return [...g.values()].map((o) => ({ ...o, etiqueta: o.clave === mesHoy.slice(0, 4) ? `${o.clave} (hasta hoy)` : o.clave, gasto: o.ingresos != null ? o.ingresos - o.ahorro : null }));
  })();
  const serieA = escalaA === 'mes' ? porMes.filter((a) => vis.some((v) => v.mes === a.clave)) : porAnio;
  const tasa = (a: Analisis) => (a.ingresos ? a.ahorro / a.ingresos : null);
  const valorMetrica = (a: Analisis) => metrica === 'ahorro' ? a.ahorro : metrica === 'rend' ? a.rend : metrica === 'gasto' ? a.gasto ?? 0 : tasa(a) ?? 0;
  const fmtMetrica = (a: Analisis) => metrica === 'tasa' ? (tasa(a) == null ? 'sin sueldos' : `${(tasa(a)! * 100).toFixed(0)} %`)
    : metrica === 'gasto' && a.gasto == null ? 'sin sueldos' : signo(valorMetrica(a), eur(valorMetrica(a)));
  const iA = barraA != null && barraA < serieA.length ? barraA : null;
  const selA = iA != null ? serieA[iA] : null;
  const grafAhorro = (w: number, h: number) => (
    <GraficoBarras ancho={w} alto={h} valores={serieA.map(valorMetrica)} unidad={metrica === 'tasa' ? '%' : '€'} fechas={escalaA === 'mes' ? serieA.map((a) => a.clave) : undefined}
      categorias={escalaA === 'anio' ? serieA.map((a) => a.clave) : undefined} seleccion={iA ?? undefined} onToque={(i) => { setBarraA(i); setMesCierre(null); }}
      bocadillo={selA ? [selA.etiqueta, fmtMetrica(selA)] : undefined} />
  );
  const controlesA = <View style={{ gap: 6 }}>
    <Chips opciones={[{ valor: 'mes', texto: 'Mensual' }, { valor: 'anio', texto: 'Anual' }]} valor={escalaA} onCambio={(v) => { setEscalaA(v as 'mes' | 'anio'); setBarraA(null); }} />
    <Chips opciones={METRICAS} valor={metrica} onCambio={(v) => { setMetrica(String(v)); }} />
  </View>;
  const editar = (mes: string, o: 'abajo' | 'evolucion' | 'ahorro') => { setOrigen(o); abrirCierre(mes); };
  const botonEditar = (mes: string, o: 'evolucion' | 'ahorro') => (
    <Pressable onPress={() => editar(mes, o)} hitSlop={6}><T tam={13} color={t.acento} peso="600">Editar los datos de este mes</T></Pressable>
  );
  const formulario = (mes: string) => (
    <View style={{ gap: 8 }}>
          {PARTIDAS.filter((p) => p.manual).map((p) => (
            <Campo key={p.c} etiqueta={p.c === 'debo' ? `${p.texto} (tarjetas, préstamos: resta)` : p.texto} value={valores[p.c] ?? ''} keyboardType="decimal-pad"
              onChangeText={(v) => setValores((x) => ({ ...x, [p.c]: v }))} />
          ))}
          {mes >= desde ? <T tam={13} suave>{mes >= mesHoy ? `Invertido hoy: ${eur(invApp.get(mes) ?? 0)}. El dato definitivo será el del ${fechaLarga(finMes(mes))}, cuando lleguen los valores liquidativos de ese día.`
            : `Invertido a ${fechaLarga(finMes(mes))}: ${eur(invApp.get(mes) ?? 0)} (${estado(mes)}; valores liquidativos del ${fechaLarga(ultimoLaborable(mes))}).`}</T> : null}
          <T tam={13} peso="600">Movimientos del mes</T>
          {FLUJOS.map((p) => (
            <Campo key={p.c} etiqueta={`${p.texto} (${p.ayuda})`} value={valores[p.c] ?? ''} keyboardType={p.negativo ? 'numbers-and-punctuation' : 'decimal-pad'}
              onChangeText={(v) => setValores((x) => ({ ...x, [p.c]: v }))} placeholder="vacío = sin dato" />
          ))}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}><Boton texto="Cancelar" secundario onPress={() => setMesCierre(null)} /></View>
            <View style={{ flex: 1 }}><Boton texto={guardando ? 'Guardando…' : 'Guardar'} deshabilitado={guardando} onPress={() => guardarCierre(mes)} /></View>
          </View>
    </View>
  );
  const editando = (mes: string, o: 'evolucion' | 'ahorro') => mesCierre === mes && origen === o;
  const detalleA = (a: Analisis) => editando(a.clave, 'ahorro') ? (
    <View style={{ borderWidth: 1, borderColor: t.acento, borderRadius: 10, padding: 10, gap: 6 }}>
      <T peso="600">{`Editar datos a ${fechaLarga(finMes(a.clave))}`}</T>
      {formulario(a.clave)}
    </View>
  ) : (
    <View style={{ borderWidth: 1, borderColor: t.borde, borderRadius: 10, padding: 10, gap: 4 }}>
      <T peso="600">{escalaA === 'mes' ? a.etiqueta : `Año ${a.etiqueta}`}</T>
      <Fila izq="Variación del patrimonio (sin vivienda)" der={signo(a.dP, eur(a.dP))} />
      <Fila izq="  · Rendimiento de lo invertido" der={signo(a.rend, eur(a.rend))} />
      {Math.abs(a.extra) > 0.5 ? <Fila izq="  · Ingresos extraordinarios" der={signo(a.extra, eur(a.extra))} /> : null}
      {Math.abs(a.vivMov) > 0.5 ? <Fila izq="  · Dinero puesto en vivienda" der={signo(-a.vivMov, eur(-a.vivMov))} /> : null}
      <Fila izq={<T peso="600">  · Ahorro</T>} der={<T peso="600" color={a.ahorro >= 0 ? t.bien : t.mal}>{signo(a.ahorro, eur(a.ahorro))}</T>} />
      {a.ingresos != null ? <>
        <Fila izq="Sueldos netos" der={eur(a.ingresos)} sub={a.mesesSinSueldo ? `faltan los sueldos de ${a.mesesSinSueldo} ${a.mesesSinSueldo === 1 ? 'mes' : 'meses'}: el gasto sale incompleto` : undefined} />
        <Fila izq={<T peso="600">Gasto (sueldos − ahorro)</T>} der={<T peso="600">{eur(a.gasto ?? 0)}</T>} />
        <Fila izq="Tasa de ahorro" der={`${((tasa(a) ?? 0) * 100).toFixed(0)} %`} />
      </> : <T tam={12} suave>Sin sueldos anotados: anótalos para ver el gasto y la tasa de ahorro.</T>}
      {a.clave < desde ? <T tam={12} suave>Antes de diciembre de 2026 lo invertido viene del Excel y parte no está en la app: sus cambios cuentan como ahorro. Aproximado.</T> : null}
      {escalaA === 'mes' ? botonEditar(a.clave, 'ahorro') : null}
    </View>
  );

  return (
    <Pantalla cargando={d.cargando} onRefrescar={cargar}>
      {error ? <Tarjeta><T color={t.mal}>{error}</T></Tarjeta> : null}
      {ult ? <Tarjeta titulo={`Patrimonio a ${fechaDe(ult.mes)}`}>
        <T tam={28} peso="700">{eur(ult.total)}</T>
        {ant ? <Fila izq={`Respecto al ${fechaLarga(finMes(ant.mes))}`} der={signo(ult.total - ant.total, eur(ult.total - ant.total))} colorDer={ult.total >= ant.total ? t.bien : t.mal} /> : null}
        {haceAnio ? <Fila izq="Respecto a hace un año" der={signo(ult.total - haceAnio.total, eur(ult.total - haceAnio.total))} colorDer={ult.total >= haceAnio.total ? t.bien : t.mal} /> : null}
        {desglose(ult)}
        <Fila izq={<T peso="600">Con la vivienda</T>} der={eur(ult.conVivienda)} sub={`Vivienda estimada en ${eur(ult.v.vivienda ?? 0)}`} />
        {ult.arrastrado ? <T tam={12} suave>Aún no has anotado los saldos de este mes: se usan los últimos que anotaste.</T> : null}
      </Tarjeta> : null}

      <Tarjeta titulo="Evolución" ampliar={(w, h) => <>{grafLineas(w, Math.max(200, h - 90))}{leyenda}</>}>
        <Chips opciones={PERIODOS} valor={periodo} onCambio={(v) => { setPeriodo(v); setToque(null); setBarra(null); }} />
        <View onLayout={(e) => setAncho(e.nativeEvent.layout.width)}>{grafLineas(ancho, 220)}</View>
        {leyenda}
        {sel && editando(sel.mes, 'evolucion') ? (
          <View style={{ borderWidth: 1, borderColor: t.acento, borderRadius: 10, padding: 10, gap: 6 }}>
            <T peso="600">{`Editar datos a ${fechaLarga(finMes(sel.mes))}`}</T>
            {formulario(sel.mes)}
          </View>
        ) : sel ? (
          <View style={{ borderWidth: 1, borderColor: t.borde, borderRadius: 10, padding: 10, gap: 4 }}>
            <T peso="600">{fechaDe(sel.mes)}</T>
            {[...SERIES].reverse().map((x) => <Fila key={x.clave} izq={<T tam={13} color={x.color}>{x.texto}</T>} der={<T tam={13}>{eur(x.valor(sel))}</T>} />)}
            <Fila izq={<T tam={13} peso="600">Patrimonio (sin la vivienda)</T>} der={<T tam={13} peso="600">{eur(sel.total)}</T>} />
            <Fila izq={<T tam={13} peso="600">Con la vivienda</T>} der={<T tam={13} peso="600">{eur(sel.conVivienda)}</T>} />
            <T tam={12} suave>{`Invertido incluye Urbanitae (${eur(sel.v.urbanitae ?? 0)}); ${estado(sel.mes)}. El patrimonio suma también lo que te deben (${eur(sel.v.me_deben ?? 0)}) y resta lo que debes (${eur(sel.v.debo ?? 0)}).`}</T>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              {botonEditar(sel.mes, 'evolucion')}
              <Pressable onPress={() => setToque(null)} hitSlop={6}><T tam={13} color={t.acento}>Cerrar</T></Pressable>
            </View>
          </View>
        ) : <T tam={12} suave>Cada color se apila sobre el anterior: la altura total es efectivo + invertido + vivienda. Toca la gráfica para ver los valores de un mes, o la leyenda para quitar o poner una capa.</T>}
      </Tarjeta>

      {meses.length > 1 ? (
        <Tarjeta titulo={`Variación ${escala === 'mes' ? 'mensual' : 'anual'} ${conViv ? 'con' : 'sin'} la vivienda`}
          ampliar={(w, h) => <>{controlesVar}{grafBarras(w, Math.max(160, h - 120))}</>}>
          {controlesVar}
          {grafBarras(ancho, 150)}
          <T tam={12} suave>{escala === 'mes' ? 'Toca una barra para ver cuánto cambió el patrimonio ese mes.' : 'Toca una barra para ver cuánto cambió el patrimonio ese año (de 31 de diciembre a 31 de diciembre; el año en curso, hasta hoy).'}</T>
        </Tarjeta>
      ) : null}

      {porMes.length ? (
        <Tarjeta titulo="Ahorro, rendimiento y gasto" ampliar={(w, h) => <>{controlesA}{grafAhorro(w, Math.max(160, h - 160))}{selA ? detalleA(selA) : null}</>}>
          {controlesA}
          {grafAhorro(ancho, 150)}
          {selA ? detalleA(selA) : <T tam={12} suave>Toca una barra para ver el desglose. Ahorro = lo que sube el patrimonio (sin vivienda) quitando lo que rinde lo invertido y los ingresos extraordinarios. Gasto = sueldos − ahorro.</T>}
          {escalaA === 'anio' ? <View style={{ gap: 2, marginTop: 4 }}>
            <View style={{ flexDirection: 'row' }}>
              {['Año', 'Rendim.', 'Ahorro', 'Sueldos', 'Gasto', '% ah.'].map((c, k) => <View key={c} style={{ flex: k ? 1.3 : 0.9 }}><T tam={11} suave alinear={k ? 'right' : 'left'}>{c}</T></View>)}
            </View>
            {[...porAnio].reverse().map((a) => (
              <View key={a.clave} style={{ flexDirection: 'row' }}>
                {[a.clave, eur(a.rend), eur(a.ahorro), a.ingresos != null ? eur(a.ingresos) : '—', a.gasto != null ? eur(a.gasto) : '—', tasa(a) != null ? `${(tasa(a)! * 100).toFixed(0)} %` : '—']
                  .map((c, k) => <View key={k} style={{ flex: k ? 1.3 : 0.9 }}><T tam={12} alinear={k ? 'right' : 'left'}>{c}</T></View>)}
              </View>
            ))}
          </View> : null}
        </Tarjeta>
      ) : null}

      <Tarjeta titulo={mesCierre && origen === 'abajo' ? `Saldos a ${fechaLarga(finMes(mesCierre))}` : 'Anotar saldos'}>
        {mesCierre == null || origen !== 'abajo' ? <>
          <T tam={13} suave>Cada mes se guarda a su último día: anota lo que había ese día en lo que no lleva la app. Lo invertido sale solo, con los valores liquidativos de ese mismo día.</T>
          <Chips opciones={[sumarMes(mesHoy, -1), mesHoy].map((m) => ({ valor: m, texto: m >= mesHoy ? `${fechaLarga(finMes(m))} (mes en curso)` : fechaLarga(finMes(m)) }))} valor={null} onCambio={(m) => editar(String(m), 'abajo')} />
        </> : <>
          {formulario(mesCierre)}
        </>}
      </Tarjeta>
    </Pantalla>
  );
}
