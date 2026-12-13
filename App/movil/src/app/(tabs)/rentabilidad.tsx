import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { Chips, COLOR_PATA_TEXTO, Fila, Grafico, GraficoBarras, marcasTiempo, Pantalla, T, Tarjeta, useTema } from '../../components/ui';
import { peorCaida } from '../../lib/analisis';
import { useDatos } from '../../lib/datos';
import { dividendoEur } from '../../lib/fiscal';
import { eur, fechaCorta, pct, signo } from '../../lib/formato';
import { resumen, serieDiaria, sinRebalanceo, xirr, type Dia, type Flujo } from '../../lib/rentabilidad';
import { supabase, todas } from '../../lib/supabase';
import { NOMBRE_PATA, PATAS, type PuntoEvolucion } from '../../lib/tipos';

type Ambito = 'sistema' | 'cartera';
type Periodo = 'mes' | 'anio' | '12m' | 'inicio';
const PERIODOS: { valor: Periodo; texto: string }[] = [
  { valor: 'mes', texto: 'Este mes' }, { valor: 'anio', texto: 'Este año' }, { valor: '12m', texto: '12 meses' }, { valor: 'inicio', texto: 'Desde el inicio' },
];

export default function Rentabilidad() {
  const t = useTema();
  const d = useDatos();
  const [ambito, setAmbito] = useState<Ambito>('sistema');
  const [periodo, setPeriodo] = useState<Periodo>('inicio');
  const [evol, setEvol] = useState<PuntoEvolucion[]>([]);
  const [patri, setPatri] = useState<{ fecha: string; valor: number; flujo: number }[]>([]);
  const [cargadoPara, setCargadoPara] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [abierto, setAbierto] = useState<string | null>(null);
  // Barra tocada en el grafico de ganancia por dia/semana/mes (su fecha): bocadillo y detalle
  const [barra, setBarra] = useState<string | null>(null);
  const quitar = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [ancho, setAncho] = useState(0);
  const [hoy] = useState(() => new Date().toISOString().slice(0, 10));
  const [refs, setRefs] = useState<Map<string, { fecha: string; valor: number }[]>>(new Map());
  const simRV: string = d.config.referencias?.rv ?? 'EUNL.DE';
  const simRF: string = d.config.referencias?.rf ?? 'EUNA.DE';

  const primeraOp = d.operaciones.reduce((m, o) => (o.fecha < m ? o.fecha : m), '9999-12-31');
  const inicioSistema: string = typeof d.config.inicio_sistema === 'string' ? d.config.inicio_sistema : primeraOp;
  // Toda la cartera desde el inicio (2017): serie mensual; el resto, diaria
  const mensual = ambito === 'cartera' && periodo === 'inicio';
  const desde = useMemo(() => {
    const y = Number(hoy.slice(0, 4));
    const f = periodo === 'mes' ? `${hoy.slice(0, 7)}-01` : periodo === 'anio' ? `${y}-01-01`
      : periodo === '12m' ? `${y - 1}${hoy.slice(4)}` : ambito === 'sistema' ? inicioSistema : primeraOp;
    // El dia de referencia es el anterior al periodo (su cierre es el valor inicial)
    const ref = new Date(Date.parse(f) - 864e5).toISOString().slice(0, 10);
    return ambito === 'sistema' && ref < inicioSistema ? inicioSistema : ref;
  }, [periodo, ambito, hoy, inicioSistema, primeraOp]);

  const clave = `${mensual ? 'm' : 'd'}|${desde}`;
  const cargando = cargadoPara !== clave;
  useEffect(() => {
    if (!d.operaciones.length) return;
    const p = mensual
      ? supabase.rpc('patrimonio', { con_operaciones: true }).then(({ data, error: e }) => { if (e) throw new Error(e.message); setPatri(((data ?? []) as any[]).map((r) => ({ fecha: r.fecha, valor: Number(r.valor), flujo: Number(r.flujo) }))); })
      : supabase.rpc('evolucion_json', { desde }).then(({ data, error: e }) => { if (e) throw new Error(e.message); setEvol((data ?? []) as PuntoEvolucion[]); });
    Promise.resolve(p).then(() => setError(null)).catch((e) => setError(String(e?.message ?? e))).finally(() => setCargadoPara(clave));
  }, [desde, mensual, d.operaciones, clave]);

  // Series de referencia desde el inicio del periodo
  useEffect(() => {
    todas<{ serie: string; fecha: string; valor: number }>((a, b) => supabase.from('referencias').select('serie,fecha,valor')
      .in('serie', [simRV, simRF]).gte('fecha', new Date(Date.parse(desde) - 10 * 864e5).toISOString().slice(0, 10)).order('fecha').range(a, b))
      .then((r) => {
        const m = new Map<string, { fecha: string; valor: number }[]>();
        for (const x of r) { if (!m.has(x.serie)) m.set(x.serie, []); m.get(x.serie)!.push({ fecha: x.fecha, valor: Number(x.valor) }); }
        setRefs(m);
      }).catch(() => setRefs(new Map()));
  }, [desde, simRV, simRF]);

  const dividendos: Flujo[] = useMemo(() => (ambito === 'cartera' ? d.dividendos.map((x) => ({ fecha: x.fecha, importe: dividendoEur(x).liquido })) : []),
    [ambito, d.dividendos]);

  const { dias, res } = useMemo(() => {
    if (mensual) {
      // Tramos entre fechas de operacion (TWR exacta: cada entrada o salida de dinero, traspasos incluidos, cierra un tramo)
      // y despues se agrupan por meses para mostrarlos: rentabilidad del mes = producto de sus tramos.
      const porMes = new Map<string, { fecha: string; valor: number; flujo: number; ganancia: number; f: number; valido: boolean }>();
      for (let i = 1; i < patri.length; i++) {
        const a = patri[i - 1], b = patri[i];
        const fl = b.flujo - a.flujo;
        const div = dividendos.filter((x) => x.fecha > a.fecha && x.fecha <= b.fecha).reduce((s, x) => s + x.importe, 0);
        const g = b.valor - a.valor - fl + div;
        const k = b.fecha.slice(0, 7);
        const e = porMes.get(k) ?? { fecha: b.fecha, valor: 0, flujo: 0, ganancia: 0, f: 1, valido: false };
        e.fecha = b.fecha; e.valor = b.valor; e.flujo += fl; e.ganancia += g;
        if (a.valor > 0) { e.f *= 1 + g / a.valor; e.valido = true; }
        porMes.set(k, e);
      }
      const vacio = { valor: 0, flujo: 0, ganancia: 0, rent: null };
      const ds: Dia[] = [...porMes.values()].map((e) => ({ fecha: e.fecha, valor: e.valor, flujo: e.flujo, ganancia: e.ganancia,
        rent: e.valido ? e.f - 1 : null, patas: { RV: vacio, ORO: vacio, RF: vacio, CASH: vacio } }));
      const r = patri.length ? resumen(ds, patri[0].valor, patri[0].fecha, dividendos) : null;
      // TIR exacta con cada operacion (no por meses)
      if (r && patri.length) {
        const fl: Flujo[] = [...d.operaciones.filter((o) => o.motivo === 'normal')
          .map((o) => ({ fecha: o.fecha, importe: (o.tipo === 'compra' ? -1 : 1) * o.importe_eur })),
          ...dividendos, { fecha: patri.at(-1)!.fecha, importe: patri.at(-1)!.valor }];
        r.tir = xirr(fl);
        r.tirPeriodo = r.tir == null ? null : Math.pow(1 + r.tir, r.diasPeriodo / 365) - 1;
      }
      return { dias: ds, res: r };
    }
    const s = serieDiaria(evol, d.operaciones, d.mapaActivos, ambito, dividendos);
    return { dias: s.dias, res: s.inicio ? resumen(s.dias, s.inicio.valor, s.inicio.fecha, dividendos) : null };
  }, [mensual, patri, evol, d.operaciones, d.mapaActivos, ambito, dividendos]);

  const caida = useMemo(() => (dias.length > 1 ? peorCaida(dias) : null), [dias]);
  // Sistema sin rebalancear: mismo dinero y fechas, cada pata con su rentabilidad real, lo nuevo a los pesos objetivo
  const sinReb = useMemo(() => {
    if (mensual || ambito !== 'sistema') return null;
    const obj = Object.fromEntries(PATAS.map((k) => [k, Number(d.objetivos.find((o) => o.pata === k)?.peso ?? 0)])) as Record<(typeof PATAS)[number], number>;
    return sinRebalanceo(dias, obj);
  }, [mensual, ambito, dias, d.objetivos]);

  // Mismo dinero, mismas fechas, invertido en la referencia (sin rebalancear en el 60/40)
  const comparacion = useMemo(() => {
    if (!res || !dias.length) return [];
    const precio = (serie: { fecha: string; valor: number }[], f: string) => {
      let v: number | null = null;
      for (const x of serie) { if (x.fecha <= f) v = x.valor; else break; }
      return v ?? serie[0]?.valor ?? null;
    };
    const simular = (pesos: [string, number][]) => {
      let final = 0, ini = 0, fin = 0;
      for (const [sim, w] of pesos) {
        const serie = refs.get(sim); if (!serie?.length) return null;
        const p0 = precio(serie, res.desde), pN = precio(serie, res.hasta); if (!p0 || !pN) return null;
        let u = (res.valorIni * w) / p0;
        for (const x of dias) if (Math.abs(x.flujo) > 0.005) { const px = precio(serie, x.fecha); if (px) u += (x.flujo * w) / px; }
        final += u * pN; ini += w * p0 / p0; fin += w * (pN / p0);
      }
      return { final, twr: fin / ini - 1 };
    };
    return [
      { nombre: 'Renta variable mundial (MSCI World)', r: simular([[simRV, 1]]) },
      { nombre: 'Cartera 60/40 (MSCI World + renta fija global)', r: simular([[simRV, 0.6], [simRF, 0.4]]) },
    ].filter((x) => x.r);
  }, [res, dias, refs, simRV, simRF]);

  const color = (v: number | null | undefined) => (v == null ? t.suave : v >= 0 ? t.bien : t.mal);
  const p = (v: number | null | undefined) => (v == null ? '—' : signo(v, pct(v)));
  const mejores = [...dias].sort((a, b) => b.ganancia - a.ganancia);
  // Con muchos dias las barras serian de 1 pixel: se agrupan por semanas (>70 dias) o por meses (>400)
  const { grupos, unidad } = useMemo(() => {
    if (mensual || dias.length <= 70) return { grupos: dias.map((x) => ({ fecha: x.fecha, ganancia: x.ganancia })), unidad: mensual ? 'mes' : 'día' };
    const porMes = dias.length > 400;
    const lunes = (f: string) => { const ms = Date.parse(f); const w = (new Date(ms).getUTCDay() + 6) % 7; return new Date(ms - w * 864e5).toISOString().slice(0, 10); };
    const m = new Map<string, { fecha: string; ganancia: number }>();
    for (const x of dias) {
      const k = porMes ? x.fecha.slice(0, 7) : lunes(x.fecha);
      const e = m.get(k) ?? { fecha: porMes ? `${k}-01` : k, ganancia: 0 };
      e.ganancia += x.ganancia; m.set(k, e);
    }
    return { grupos: [...m.values()], unidad: porMes ? 'mes' : 'semana' };
  }, [dias, mensual]);
  const acumulada = useMemo(() => {
    const ini = res?.desde ?? dias[0]?.fecha;
    if (!ini || !dias.length) return null;
    const t0 = Date.parse(ini), t1 = Date.parse(dias.at(-1)!.fecha);
    const puntos = [0], xs = [0];
    for (const x of dias) { puntos.push(puntos.at(-1)! + x.ganancia); xs.push(t1 > t0 ? (Date.parse(x.fecha) - t0) / (t1 - t0) : 1); }
    return { puntos, xs, ticks: marcasTiempo(t0, t1) };
  }, [dias, res?.desde]);

  const iBarra = barra ? grupos.findIndex((x) => x.fecha === barra) : -1;
  // Dia (o mes) tocado en el grafico de barras: su detalle queda debajo (solo si cada barra es un dia o un mes)
  const detalle = abierto && grupos.length === dias.length ? dias.find((x) => x.fecha === abierto) ?? null : null;
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const nombreGrupo = (f: string) => unidad === 'mes' ? `${MESES[Number(f.slice(5, 7)) - 1]} ${f.slice(0, 4)}`
    : unidad === 'semana' ? `Semana del ${fechaCorta(f)}` : fechaCorta(f);
  const grafBarras = (w: number, h: number) => grupos.length ? (
    <GraficoBarras ancho={w} alto={h} valores={grupos.map((x) => x.ganancia)} fechas={grupos.map((x) => x.fecha)}
      seleccion={iBarra >= 0 ? iBarra : detalle ? dias.indexOf(detalle) : undefined}
      onToque={(i) => { clearTimeout(quitar.current); setBarra(grupos[i].fecha); setAbierto(grupos[i].fecha); }}
      onSoltar={() => { clearTimeout(quitar.current); quitar.current = setTimeout(() => setBarra(null), 1500); }}
      bocadillo={iBarra >= 0 ? [nombreGrupo(grupos[iBarra].fecha), signo(grupos[iBarra].ganancia, eur(grupos[iBarra].ganancia))] : undefined}
      etiquetas={[fechaCorta(grupos[0].fecha), fechaCorta(grupos.at(-1)!.fecha)]} />
  ) : null;

  return (
    <Pantalla cargando={d.cargando || cargando}>
      <Chips opciones={[{ valor: 'sistema', texto: 'Sistema (4 patas)' }, { valor: 'cartera', texto: 'Toda la cartera' }]} valor={ambito}
        onCambio={(v) => { setAmbito(v); setAbierto(null); }} />
      <Chips opciones={PERIODOS} valor={periodo} onCambio={(v) => { setPeriodo(v); setAbierto(null); }} />

      {res ? (
        <Tarjeta titulo={`${fechaCorta(res.desde)} → ${fechaCorta(res.hasta)}`}>
          <Fila izq="Ganancia" der={signo(res.ganancia, eur(res.ganancia))} colorDer={color(res.ganancia)}
            sub={`Valor ${eur(res.valorIni)} → ${eur(res.valorFin)} · dinero nuevo ${signo(res.aportado, eur(res.aportado))}${res.dividendos ? ` · dividendos ${eur(res.dividendos)}` : ''}`} />
          <Fila izq="Rentabilidad total (TWR)" der={p(res.twr)} colorDer={color(res.twr)}
            sub={`Lo que han rendido las inversiones, sin que influya cuándo aportas${res.twr != null && res.diasPeriodo >= 365 ? ` · ${p(Math.pow(1 + res.twr, 365 / res.diasPeriodo) - 1)} al año` : ''}`} />
          <Fila izq="TIR anual" der={p(res.tir)} colorDer={color(res.tir)}
            sub={res.diasPeriodo < 365 && res.tirPeriodo != null ? `Rentabilidad de tu dinero, anualizada (en el periodo: ${p(res.tirPeriodo)})` : 'Rentabilidad de tu dinero teniendo en cuenta cuándo aportaste'} />
        </Tarjeta>
      ) : <Tarjeta><T suave>{cargando ? 'Calculando…' : error ? `Error al leer los datos: ${error}` : `Sin datos para este periodo (${mensual ? patri.length : evol.length} puntos recibidos desde ${fechaCorta(desde)}).`}</T></Tarjeta>}

      {res && comparacion.length ? (
        <Tarjeta titulo="Frente a una referencia">
          <Fila izq={<T peso="600">Tu {ambito === 'sistema' ? 'sistema' : 'cartera'}</T>} der={eur(res.valorFin)} sub={`Rentabilidad ${p(res.twr)}`} />
          {comparacion.map((c) => {
            const dif = res.valorFin - c.r!.final;
            return <Fila key={c.nombre} izq={c.nombre} sub={`Rentabilidad ${p(c.r!.twr)} · tú ${dif >= 0 ? 'ganas' : 'pierdes'} ${eur(Math.abs(dif))} frente a ella`}
              der={eur(c.r!.final)} colorDer={dif >= 0 ? t.bien : t.mal} />;
          })}
          <T tam={12} suave>Qué tendrías si el mismo dinero, en las mismas fechas, hubiera ido a la referencia. Referencias: ETF iShares Core MSCI World ({simRV}) y iShares Core Global Aggregate Bond cubierto a euros ({simRF}).</T>
        </Tarjeta>
      ) : null}

      {sinReb ? (
        <Tarjeta titulo="¿Ha aportado el rebalanceo?">
          <Fila izq={<T peso="600">Con rebalanceo (real)</T>} der={eur(sinReb.valorReal)} sub={`Rentabilidad ${p(sinReb.twrReal)}`} />
          <Fila izq="Sin rebalancear nunca" der={eur(sinReb.valorSin)} sub={`Rentabilidad ${p(sinReb.twrSin)}`} />
          <Fila izq="Diferencia" der={signo(sinReb.valorReal - sinReb.valorSin, eur(sinReb.valorReal - sinReb.valorSin))}
            colorDer={color(sinReb.valorReal - sinReb.valorSin)} sub={`${p(sinReb.twrReal - sinReb.twrSin)} de rentabilidad`} />
          <T tam={13} peso="600">Pesos hoy</T>
          {PATAS.map((k) => (
            <Fila key={k} izq={<T tam={13} color={COLOR_PATA_TEXTO[k]}>{NOMBRE_PATA[k]}</T>}
              der={<T tam={13}>{pct(sinReb.pesosReal[k])} real · {pct(sinReb.pesosSin[k])} sin rebalancear</T>} />
          ))}
          <T tam={12} suave>Desde el {fechaCorta(sinReb.desde)}: cada pata rinde lo que rindió de verdad, pero el dinero nuevo se reparte siempre a los pesos objetivo actuales y nunca se vende para volver a ellos. Con pocos años de datos la diferencia es sobre todo suerte: tómalo como comprobación, no como prueba (los backtests largos lo miden mejor).</T>
        </Tarjeta>
      ) : null}

      {caida ? (
        <Tarjeta titulo="Peor caída del periodo">
          <Fila izq="Mayor caída desde máximos" der={pct(caida.peor)} colorDer={caida.peor < 0 ? t.mal : t.suave}
            sub={caida.peor < 0 ? `Del ${fechaCorta(caida.pico)} al ${fechaCorta(caida.valle)} · ${caida.recuperado ? `recuperada el ${fechaCorta(caida.recuperado)}` : 'aún no recuperada'}` : 'Sin caídas en el periodo'} />
          <Fila izq="Ahora, desde el último máximo" der={pct(caida.actual)} colorDer={caida.actual < -0.0005 ? t.mal : t.bien} />
          <T tam={12} suave>Sobre la rentabilidad encadenada (sin contar aportaciones): mide cuánto llegó a caer lo invertido.</T>
        </Tarjeta>
      ) : null}

      {acumulada ? (
        <Tarjeta titulo="Ganancia acumulada" ampliar={(w, h) => <><Grafico ancho={w} alto={Math.min(h, w)} ticksX={acumulada.ticks}
              series={[{ puntos: acumulada.puntos, xs: acumulada.xs, color: t.acento }]}
              etiquetas={[fechaCorta(res?.desde ?? dias[0].fecha), fechaCorta(dias.at(-1)!.fecha)]} /></>}>
          <View onLayout={(e) => setAncho(e.nativeEvent.layout.width)}>
            <Grafico ancho={ancho} alto={200} ticksX={acumulada.ticks}
              series={[{ puntos: acumulada.puntos, xs: acumulada.xs, color: t.acento }]}
              etiquetas={[fechaCorta(res?.desde ?? dias[0].fecha), fechaCorta(dias.at(-1)!.fecha)]} />
          </View>
          <T tam={12} suave>Lo ganado desde el inicio del periodo, sin contar el dinero que has aportado o retirado.</T>
        </Tarjeta>
      ) : null}

      {dias.length ? (
        <Tarjeta titulo={`Ganancia de cada ${unidad}`} ampliar={(w, h) => grafBarras(w, Math.min(h, w * 0.7))}>
          {grafBarras(ancho, 140)}
          {detalle ? (
            <View style={{ gap: 2, paddingVertical: 4, borderTopWidth: 1, borderBottomWidth: 1, borderColor: t.borde }}>
              <Fila izq={<T peso="600">{nombreGrupo(detalle.fecha)}</T>}
                sub={`Valor ${eur(detalle.valor)}${Math.abs(detalle.flujo) >= 1 ? ` · dinero nuevo ${signo(detalle.flujo, eur(detalle.flujo))}` : ''}`}
                der={<View style={{ alignItems: 'flex-end' }}>
                  <T peso="600" color={color(detalle.ganancia)}>{signo(detalle.ganancia, eur(detalle.ganancia))}</T>
                  <T tam={12} color={color(detalle.rent)}>{p(detalle.rent)}</T>
                </View>} />
              {!mensual && ambito === 'sistema' ? PATAS.map((k) => (
                <Fila key={k} izq={<T tam={13} color={COLOR_PATA_TEXTO[k]}>{NOMBRE_PATA[k]}</T>}
                  sub={`${eur(detalle.patas[k].valor)}${Math.abs(detalle.patas[k].flujo) >= 1 ? ` · movimiento ${signo(detalle.patas[k].flujo, eur(detalle.patas[k].flujo))}` : ''}`}
                  der={<T tam={13} color={color(detalle.patas[k].ganancia)}>{signo(detalle.patas[k].ganancia, eur(detalle.patas[k].ganancia))} · {p(detalle.patas[k].rent)}</T>} />
              )) : null}
            </View>
          ) : null}
          <T tam={12} suave>Toca o desliza por las barras para ver la ganancia de cada {unidad}{grupos.length === dias.length ? ` y su detalle${!mensual && ambito === 'sistema' ? ' por patas' : ''}` : ''}. Ganancia = cambio de valor descontando el dinero que entra o sale.</T>
          <Fila izq="Mejor" sub={fechaCorta(mejores[0].fecha)} der={signo(mejores[0].ganancia, eur(mejores[0].ganancia))} colorDer={t.bien} />
          <Fila izq="Peor" sub={fechaCorta(mejores.at(-1)!.fecha)} der={signo(mejores.at(-1)!.ganancia, eur(mejores.at(-1)!.ganancia))} colorDer={t.mal} />
          <T tam={12} suave>Un punto negro encima de una barra indica un valor fuera de escala (recortado).</T>
          <T tam={12} suave>{dias.filter((x) => x.ganancia > 0).length} {mensual ? 'meses' : 'días'} en positivo y {dias.filter((x) => x.ganancia < 0).length} en negativo.{mensual ? '' : ' Los fondos publican su valor con 1-3 días de retraso: su movimiento puede aparecer un día o dos después.'}</T>
        </Tarjeta>
      ) : null}

    </Pantalla>
  );
}
