import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Avisos } from '../../components/avisos';
import { avisarMercados, PanelMercados } from '../../components/mercados';
import { PosicionesEn } from '../../components/posicionesEn';
import { Chips, COLOR_PATA, Fila, Grafico, GraficoAportado, GraficoCascada, Leyenda, Pantalla, T, Tarjeta, useTema } from '../../components/ui';
import { preciosViejos } from '../../lib/analisis';
import { densificarPatrimonio, serieDiaria } from '../../lib/rentabilidad';
import { useDatos } from '../../lib/datos';
import { eur, fechaCorta, pct, signo } from '../../lib/formato';
import { supabase } from '../../lib/supabase';
import { PATAS, type Pata, type PuntoEvolucion } from '../../lib/tipos';

/** Activo del sistema que se tenia un dia y aun no tiene precio de ese dia ni posterior; `ultimo` = fecha de su ultimo precio. */
type Falta = { nombre: string; ultimo: string };
const DIA_SEM = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const fechaTexto = (f: string) => { const d = new Date(`${f}T12:00:00Z`); return `${d.getUTCDate()} ${MESES[d.getUTCMonth()]}`; };
const antesCierreAhora = () => { const a = new Date(); return a.getUTCHours() * 60 + a.getUTCMinutes() < 22 * 60 + 15; };
const pct2 = (v: number) => `${v > 0 ? '+' : ''}${(v * 100).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} %`;

const RANGOS = [
  { valor: 30, texto: '1 mes' }, { valor: 91, texto: '3 meses' }, { valor: 182, texto: '6 meses' },
  { valor: 365, texto: '1 año' }, { valor: 0, texto: 'Desde el inicio del sistema' },
];

export default function Resumen() {
  const t = useTema();
  const d = useDatos();
  const [ancho, setAncho] = useState(0);
  const [anchoDias, setAnchoDias] = useState(0);
  const [rango, setRango] = useState(91);
  const [evol, setEvol] = useState<PuntoEvolucion[]>([]);
  const [ocultas, setOcultas] = useState<string[]>([]);
  // Toque en un grafico: que grafico y que fecha (muestra las posiciones abiertas ese dia)
  const [toque, setToque] = useState<string | null>(null);
  // Rentabilidad del sistema: barras diarias (2 semanas) o semanales (tantas como quepan con un ancho comodo)
  const [modoRent, setModoRent] = useState<'dias' | 'semanas'>('dias');
  // Barra elegida en la grafica de rentabilidad (fecha del dia o lunes de la semana): muestra su detalle debajo
  const [selRent, setSelRent] = useState<string | null>(null);
  const [evolSem, setEvolSem] = useState<PuntoEvolucion[]>([]);
  const [patri, setPatri] = useState<{ fecha: string; valor: number; aportado: number }[]>([]);

  useEffect(() => {
    supabase.rpc('patrimonio', { con_operaciones: true }).then(({ data }) =>
      setPatri(((data ?? []) as any[]).map((r) => ({ fecha: r.fecha, valor: Number(r.valor), aportado: Number(r.aportado) }))));
  }, [d.operaciones]);

  // Inicio del sistema: configurable (clave inicio_sistema); si no existe, la primera operacion.
  const primeraOp = d.operaciones.reduce((m, o) => (o.fecha < m ? o.fecha : m), '9999-12-31');
  const INICIO_SISTEMA: string = typeof d.config.inicio_sistema === 'string' ? d.config.inicio_sistema : primeraOp;

  useEffect(() => {
    if (!d.operaciones.length) return;
    const desde = rango ? new Date(Date.now() - rango * 864e5).toISOString().slice(0, 10) : INICIO_SISTEMA;
    supabase.rpc('evolucion_json', { desde: desde < INICIO_SISTEMA ? INICIO_SISTEMA : desde })
      .then(({ data, error }) => setEvol(error ? [] : (data ?? []) as PuntoEvolucion[]), () => setEvol([]));
  }, [rango, d.operaciones, INICIO_SISTEMA]);

  const serie = useMemo(() => {
    const m = new Map<string, { total: number; sistema: number; RV: number; ORO: number; RF: number; CASH: number }>();
    for (const p of evol) {
      if (!m.has(p.fecha)) m.set(p.fecha, { total: 0, sistema: 0, RV: 0, ORO: 0, RF: 0, CASH: 0 });
      const e = m.get(p.fecha)!; const v = Number(p.valor);
      e.total += v;
      if (p.en_sistema && p.pata) { e.sistema += v; e[p.pata] += v; }
    }
    return [...m.entries()].sort(([a], [b]) => (a < b ? -1 : 1));
  }, [evol]);

  const pos = d.calc.posiciones;
  const total = pos.reduce((s, p) => s + p.valor, 0);
  const coste = pos.reduce((s, p) => s + p.coste, 0);
  const latente = total - coste;
  const anio = new Date().getFullYear();
  const realizadoAnio = d.calc.realizadas.filter((r) => r.fecha_venta.startsWith(String(anio))).reduce((s, r) => s + r.ganancia, 0);
  const primero = serie[0]?.[1].total; const ultimo = serie.at(-1)?.[1].total;
  // Beneficio acumulado, calculado solo con los datos de la app:
  // valor de la cartera - dinero aportado neto + dividendos liquidos cobrados hasta esa fecha.
  const hist = useMemo(() => {
    const divs = [...d.dividendos].sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
    const res: { fecha: string; beneficio_eur: number; dividendos: number }[] = [];
    let k = 0, acum = 0;
    for (const p of patri) {
      while (k < divs.length && divs[k].fecha <= p.fecha) acum += divs[k++].liquido;
      res.push({ fecha: p.fecha, beneficio_eur: p.valor - p.aportado + acum, dividendos: acum });
    }
    return res;
  }, [d.dividendos, patri]);
  const lineas = [{ clave: 'Total', texto: 'Total', color: t.texto, puntos: serie.map(([, v]) => v.total) },
    ...PATAS.map((p) => ({ clave: p as string, texto: p as string, color: COLOR_PATA[p], puntos: serie.map(([, v]) => v[p]) }))];
  const visibles = lineas.filter((l) => !ocultas.includes(l.clave));
  const pIni = patri[0]; const pFin = patri.at(-1);
  const xsHist = useMemo(() => {
    const t0 = Date.parse(hist[0]?.fecha ?? ''), t1 = Date.parse(hist.at(-1)?.fecha ?? '');
    return hist.map((h) => (t1 > t0 ? (Date.parse(h.fecha) - t0) / (t1 - t0) : 0));
  }, [hist]);
  const patriDenso = useMemo(() => densificarPatrimonio(patri, d.operaciones), [patri, d.operaciones]);
  // Ultimos 5 dias habiles del sistema (ganancia descontando aportaciones). Un dia es provisional si es hoy (hasta el
  // cierre) o si alguna posicion del sistema que se tenia ese dia aun no tiene ningun precio de esa fecha o posterior
  // (p. ej. el valor liquidativo de un fondo que se publica con 1-3 dias de retraso). Si ya hay un precio posterior
  // pero no el de ese dia (festivo sin VL), ese precio ya no va a llegar y el dia cuenta como definitivo.
  const hoyTxt = new Date().toISOString().slice(0, 10);
  // Cuadricula de 2 semanas (L-V): fila de arriba la semana actual, abajo la anterior. Un dia es provisional si es hoy
  // (hasta el cierre) o si alguna posicion del sistema que se tenia ese dia aun no tiene ningun precio de esa fecha o
  // posterior (p. ej. el valor liquidativo de un fondo que se publica con 1-3 dias de retraso). Si ya hay un precio
  // posterior pero no el de ese dia (festivo sin VL), ese precio ya no va a llegar y el dia cuenta como definitivo.
  // Activos del sistema que faltan por publicar su valor un dia (ver arriba). Solo se recorren las operaciones si
  // algun activo del sistema tiene su ultimo precio antes de ese dia.
  const faltanEn = useMemo(() => {
    const ultimos = [...d.precios.entries()].filter(([id]) => { const a = d.mapaActivos.get(id); return a?.en_sistema && a.pata; });
    const minimo = ultimos.reduce((m, [, p]) => (p.fecha < m ? p.fecha : m), '9999-12-31');
    return (fecha: string): Falta[] => {
      if (fecha <= minimo) return [];
      const q = new Map<number, number>();
      for (const o of d.operaciones) if (o.fecha <= fecha) q.set(o.activo_id, (q.get(o.activo_id) ?? 0) + (o.tipo === 'compra' ? o.cantidad : -o.cantidad));
      const faltan: Falta[] = [];
      for (const [id, c] of q) {
        const a = d.mapaActivos.get(id); const pr = d.precios.get(id);
        if (c > 1e-4 && a?.en_sistema && a.pata && pr && pr.fecha < fecha) faltan.push({ nombre: a.nombre, ultimo: pr.fecha });
      }
      faltan.sort((x, y) => x.nombre.localeCompare(y.nombre, 'es'));
      return faltan;
    };
  }, [d.operaciones, d.mapaActivos, d.precios]);
  const semanas = useMemo(() => {
    const porFecha = new Map(serieDiaria(evol, d.operaciones, d.mapaActivos, 'sistema').dias.map((x) => [x.fecha, x]));
    const ms = Date.parse(`${hoyTxt}T12:00:00Z`); const w = (new Date(ms).getUTCDay() + 6) % 7; // 0 = lunes
    const lunes = ms - w * 864e5; // en fin de semana, la fila de arriba es la semana que acaba de terminar
    const ahora = new Date(); const antesCierre = ahora.getUTCHours() * 60 + ahora.getUTCMinutes() < 22 * 60 + 15;
    return [0, 1].map((k) => [0, 1, 2, 3, 4].map((i) => {
      const fecha = new Date(lunes - k * 7 * 864e5 + i * 864e5).toISOString().slice(0, 10);
      const x = porFecha.get(fecha);
      if (fecha > hoyTxt || !x) return { fecha, futuro: fecha > hoyTxt, dato: null };
      return { fecha, futuro: false, dato: { ...x, hoy: fecha >= hoyTxt && antesCierre, faltan: faltanEn(fecha) } };
    }));
  }, [evol, d.operaciones, d.mapaActivos, faltanEn, hoyTxt]);
  // Semanal: ~40 px por barra, minimo 10 semanas (en el movil quedan mas estrechas) y maximo 26.
  // Se piden unos dias de mas para tener el valor de partida.
  const nSem = Math.max(10, Math.min(26, Math.floor((anchoDias - 34) / 40)));
  const lunesTxt = semanas[0][0].fecha;
  useEffect(() => {
    if (modoRent !== 'semanas' || !d.operaciones.length) return;
    const desde = new Date(Date.parse(`${lunesTxt}T12:00:00Z`) - ((nSem - 1) * 7 + 5) * 864e5).toISOString().slice(0, 10);
    supabase.rpc('evolucion_json', { desde: desde < INICIO_SISTEMA ? INICIO_SISTEMA : desde })
      .then(({ data, error }) => setEvolSem(error ? [] : (data ?? []) as PuntoEvolucion[]), () => setEvolSem([]));
  }, [modoRent, nSem, lunesTxt, d.operaciones, INICIO_SISTEMA]);
  const barrasSem = useMemo(() => {
    const dias = serieDiaria(evolSem, d.operaciones, d.mapaActivos, 'sistema').dias;
    const l0 = Date.parse(`${lunesTxt}T12:00:00Z`);
    const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    return Array.from({ length: nSem }, (_, j) => {
      const k = nSem - 1 - j; // semanas hacia atras desde la actual
      const lunes = new Date(l0 - k * 7 * 864e5); const ini = lunes.toISOString().slice(0, 10);
      const fin = new Date(l0 - k * 7 * 864e5 + 6 * 864e5).toISOString().slice(0, 10);
      const suyos = dias.filter((x) => x.fecha >= ini && x.fecha <= fin);
      // Valores pendientes de la semana: los activos que faltan algun dia (cada uno una vez, con su ultimo precio)
      const lista = new Map<string, Falta>();
      for (const x of suyos) for (const f of faltanEn(x.fecha)) if (!lista.has(f.nombre)) lista.set(f.nombre, f);
      const hoy = k === 0 && suyos.some((x) => x.fecha >= hoyTxt) && antesCierreAhora();
      return {
        fecha: ini, futuro: !suyos.length, valor: suyos.length ? suyos.reduce((a, x) => a + x.ganancia, 0) : null,
        provisional: hoy || lista.size > 0, faltan: lista.size, lista: [...lista.values()], hoy, suyos, fin,
        etiqueta: String(lunes.getUTCDate()), sub: MES[lunes.getUTCMonth()],
      };
    });
  }, [evolSem, d.operaciones, d.mapaActivos, lunesTxt, nSem, faltanEn, hoyTxt]);

  // Detalle de la barra elegida: periodo, ganancia, rentabilidad, valor, aportaciones, ganancia por pata y que falta
  const detalle = useMemo(() => {
    if (!selRent) return null;
    type D = { fecha: string; valor: number; flujo: number; ganancia: number; rent: number | null; patas: Record<Pata, { ganancia: number }> };
    const resumir = (titulo: string, dias: D[], hoy: boolean, faltan: Falta[]) => {
      let r = 1, hayRent = false;
      for (const x of dias) if (x.rent != null && Number.isFinite(x.rent)) { r *= 1 + x.rent; hayRent = true; }
      const patas = Object.fromEntries(PATAS.map((p) => [p, dias.reduce((a, x) => a + x.patas[p].ganancia, 0)])) as Record<Pata, number>;
      return { titulo, nDias: dias.length, ganancia: dias.reduce((a, x) => a + x.ganancia, 0), rent: hayRent ? r - 1 : null,
        valor: dias.at(-1)?.valor ?? null, flujo: dias.reduce((a, x) => a + x.flujo, 0), patas, hoy, faltan };
    };
    if (modoRent === 'dias') {
      const c = semanas.flat().find((x) => x.fecha === selRent);
      if (!c) return null;
      const titulo = `${DIA_SEM[new Date(`${c.fecha}T12:00:00Z`).getUTCDay()]} ${fechaTexto(c.fecha)}`;
      return c.dato ? resumir(titulo, [c.dato], c.dato.hoy, c.dato.faltan) : resumir(titulo, [], false, []);
    }
    const b = barrasSem.find((x) => x.fecha === selRent);
    if (!b) return null;
    const ultimo = b.suyos.at(-1)?.fecha ?? b.fin;
    return resumir(`Semana del ${fechaTexto(b.fecha)} al ${fechaTexto(ultimo)}`, b.suyos, b.hoy, b.lista);
  }, [selRent, modoRent, semanas, barrasSem]);

  // Activos del sistema con mas de 3 dias habiles sin precio: se avisa desde que dia faltan (agrupados por fecha)
  const sinDatos = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const { pos: p } of preciosViejos(d.calc.posiciones.filter((x) => x.activo.en_sistema && x.activo.pata), hoyTxt).viejos) {
      const f = p.fecha_precio!; m.set(f, [...(m.get(f) ?? []), p.activo.nombre]);
    }
    return [...m.entries()].sort(([a], [b]) => (a < b ? -1 : 1));
  }, [d.calc.posiciones, hoyTxt]);

  const fechasEvol = serie.map(([f]) => f);
  const grafEvol = (w: number, h: number) => (
    <Grafico ancho={w} alto={h} series={visibles.map((l) => ({ puntos: l.puntos, color: l.color }))} fechas={fechasEvol}
      etiquetas={serie.length ? [fechaCorta(serie[0][0]), fechaCorta(serie.at(-1)![0])] : undefined} />
  );
  // Patrimonio: al tocar o deslizar, tarjeta flotante con las posiciones de ese dia, en el lado contrario al punto
  const fechasPatri = patriDenso.map((p) => p.fecha);
  const iToque = toque ? fechasPatri.indexOf(toque) : -1;
  const grafPatri = (w: number, h: number) => {
    if (!pIni || !pFin) return null;
    const t0 = Date.parse(fechasPatri[0]), t1 = Date.parse(fechasPatri.at(-1)!);
    const derecha = toque ? (Date.parse(toque) - t0) / Math.max(1, t1 - t0) > 0.5 : false;
    return (
      <View>
        <GraficoAportado ancho={w} alto={h} base={patriDenso.map((p) => p.aportado)} valor={patriDenso.map((p) => p.valor)}
          fechas={fechasPatri} colorBase="#F59E0B" etiquetas={[fechaCorta(pIni.fecha), fechaCorta(pFin.fecha)]}
          seleccion={iToque >= 0 ? iToque : null} onToque={(j) => setToque(fechasPatri[j])} />
        {toque ? (
          <View style={{ position: 'absolute', top: 0, width: Math.min(w * 0.66, 420), ...(derecha ? { left: 30 } : { right: 0 }) }}>
            <PosicionesEn fecha={toque} alto={h - 20} onCerrar={() => setToque(null)} />
          </View>
        ) : null}
      </View>
    );
  };
  const grafBenef = (w: number, h: number) => hist.length ? (
    <Grafico ancho={w} alto={h} fechas={hist.map((x) => x.fecha)} series={[{ puntos: hist.map((x) => x.beneficio_eur), color: t.acento, xs: xsHist }]}
      etiquetas={[fechaCorta(hist[0].fecha), fechaCorta(hist.at(-1)!.fecha)]} />
  ) : null;

  return (
    <Pantalla cargando={d.cargando} onRefrescar={() => { d.refrescar(); avisarMercados(); }}>
      {d.error ? <Tarjeta><T color={t.mal}>{d.error}</T></Tarjeta> : null}
      <Avisos />
      <Tarjeta titulo="Patrimonio invertido">
        <T tam={32} peso="700">{eur(total)}</T>
        <Fila izq="Sistema (4 patas)" der={eur(d.calc.total)} />
        <Fila izq="Fuera del sistema" der={eur(total - d.calc.total)} />
        <Fila izq="Plusvalía latente" der={signo(latente, eur(latente))} colorDer={latente >= 0 ? t.bien : t.mal}
          sub={coste ? `${pct(latente / coste)} sobre el coste` : undefined} />
        <Fila izq={`Plusvalía realizada ${anio}`} der={signo(realizadoAnio, eur(realizadoAnio))} colorDer={realizadoAnio >= 0 ? t.bien : t.mal} />
      </Tarjeta>

      <Tarjeta titulo="Rentabilidad del sistema">
        <Chips opciones={[{ valor: 'dias' as const, texto: 'Diario' }, { valor: 'semanas' as const, texto: 'Semanal' }]} valor={modoRent}
          onCambio={(m) => { setModoRent(m); setSelRent(null); }} />
        <View onLayout={(e) => setAnchoDias(e.nativeEvent.layout.width)}>
          {modoRent === 'dias' ? (
            <GraficoCascada ancho={anchoDias} alto={262} hoy={hoyTxt} semanas={[1, 0].map((k) => ({
              titulo: k ? 'Semana pasada' : 'Esta semana',
              dias: semanas[k].map((c) => ({ fecha: c.fecha, futuro: c.futuro, valor: c.dato?.ganancia ?? null,
                provisional: !!c.dato && (c.dato.hoy || c.dato.faltan.length > 0), faltan: c.dato?.faltan.length ?? 0 })),
            }))} seleccion={selRent} onToque={setSelRent} />
          ) : (
            <GraficoCascada ancho={anchoDias} alto={262} hoy={lunesTxt} semanas={[{ titulo: `Últimas ${nSem} semanas`, dias: barrasSem }]}
              seleccion={selRent} onToque={setSelRent} />
          )}
        </View>
        {detalle ? (
          <View style={{ borderWidth: 1, borderColor: t.borde, borderRadius: 10, padding: 10, gap: 4 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <T peso="700">{detalle.titulo.charAt(0).toUpperCase() + detalle.titulo.slice(1)}</T>
              <Pressable onPress={() => setSelRent(null)} hitSlop={10} accessibilityLabel="Cerrar el detalle">
                <T suave tam={16}>✕</T>
              </Pressable>
            </View>
            {detalle.nDias ? <>
              <Fila izq="Ganancia"
                der={`${detalle.hoy || detalle.faltan.length ? '≈ ' : ''}${signo(detalle.ganancia, eur(detalle.ganancia))}`}
                colorDer={detalle.ganancia >= 0 ? t.bien : t.mal} />
              {detalle.rent != null ? <Fila izq="Rentabilidad" der={pct2(detalle.rent)} colorDer={detalle.rent >= 0 ? t.bien : t.mal}
                sub={modoRent === 'semanas' ? `Encadenada de ${detalle.nDias} ${detalle.nDias === 1 ? 'día' : 'días'}, sin contar aportaciones` : 'Sin contar aportaciones'} /> : null}
              {detalle.valor != null ? <Fila izq="Valor del sistema al cierre" der={eur(detalle.valor)} /> : null}
              {Math.abs(detalle.flujo) >= 1 ? <Fila izq={detalle.flujo > 0 ? 'Dinero aportado' : 'Dinero retirado'} der={eur(Math.abs(detalle.flujo))} /> : null}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 2 }}>
                {PATAS.map((p) => (
                  <T key={p} tam={12} color={COLOR_PATA[p]}>{`${p} ${signo(detalle.patas[p], eur(detalle.patas[p]))}`}</T>
                ))}
              </View>
              {detalle.faltan.length ? <>
                <T tam={13} peso="600" color={t.mal}>{`Faltan ${detalle.faltan.length} ${detalle.faltan.length === 1 ? 'valor' : 'valores'} por publicar:`}</T>
                {detalle.faltan.map((f) => (
                  <T key={f.nombre} tam={12}>{`• ${f.nombre}`}<T tam={12} suave>{` · último valor del ${fechaTexto(f.ultimo)}`}</T></T>
                ))}
                <T tam={11} suave>Hasta que se publiquen, estos activos cuentan con su último valor conocido.</T>
              </> : detalle.hoy ? <T tam={12} suave>Provisional hasta el cierre de hoy.</T>
                : <T tam={12} suave>Todos los valores publicados: dato definitivo.</T>}
            </> : <T tam={12} suave>{modoRent === 'dias' ? 'Sin datos ese día (festivo o mercado cerrado).' : 'Sin datos esa semana.'}</T>}
          </View>
        ) : null}
        {sinDatos.map(([f, nombres]) => (
          <T key={f} tam={12} suave>{`Sin datos desde el ${fechaCorta(f)}: ${[...new Set(nombres)].join(', ')}.`}</T>
        ))}
        {detalle ? null : <T tam={11} suave>Toca una barra para ver su detalle y qué valores faltan.</T>}
        <T tam={11} suave>{modoRent === 'dias'
          ? '≈ provisional: aún falta algún valor liquidativo (llega con 1-3 días) o es hoy, hasta el cierre. El número romano bajo el día indica cuántos valores faltan.'
          : '≈ provisional: semana en curso o con valores liquidativos pendientes (el número romano indica cuántos faltan).'}</T>
      </Tarjeta>

      <PanelMercados />

      <Tarjeta titulo="Evolución" ampliar={(w, h) => <>
        {grafEvol(w, Math.min(h - 110, w))}
        <Leyenda items={lineas} ocultas={ocultas} onCambio={setOcultas} />
      </>}>
        <Chips opciones={RANGOS} valor={rango} onCambio={setRango} />
        <View onLayout={(e) => setAncho(e.nativeEvent.layout.width)}>
          {grafEvol(ancho, 200)}
        </View>
        <Leyenda items={lineas} ocultas={ocultas} onCambio={setOcultas} />
        <T tam={11} suave>Pulsa una serie para ocultarla o mostrarla.</T>
        {primero && ultimo ? <Fila izq="Variación del periodo" der={signo(ultimo - primero, eur(ultimo - primero))} colorDer={ultimo >= primero ? t.bien : t.mal}
          sub="Incluye aportaciones y retiradas" /> : null}
      </Tarjeta>

      {pIni && pFin ? (
        <Tarjeta titulo="Patrimonio desde el inicio" ampliar={(w, h) => <>{grafPatri(w, Math.min(h - 40, w))}</>}>
          {grafPatri(ancho, 200)}
          
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            <T tam={12} color="#F59E0B">■ Dinero aportado</T>
            <T tam={12} color={t.bien}>■ Ganado</T>
            <T tam={12} color={t.mal}>■ Perdido</T>
          </View>
          <T tam={11} suave>Toca o desliza el dedo por el gráfico para ver las posiciones de ese día.</T>
          <Fila izq="Aportado neto" der={eur(pFin.aportado)} />
          <Fila izq="Valor actual" der={eur(pFin.valor)} />
          <Fila izq="Diferencia" der={signo(pFin.valor - pFin.aportado, eur(pFin.valor - pFin.aportado))}
            colorDer={pFin.valor >= pFin.aportado ? t.bien : t.mal}
            sub="Aportado = compras menos ventas (sin traspasos ni splits). No incluye dividendos cobrados." />
        </Tarjeta>
      ) : null}

      {hist.length ? (
        <Tarjeta titulo="Beneficio acumulado desde el inicio" ampliar={(w, h) => <>{grafBenef(w, Math.min(h - 40, w))}</>}>
          {grafBenef(ancho, 180)}
          
          <Fila izq={`Hoy (${fechaCorta(hist.at(-1)!.fecha)})`} der={signo(hist.at(-1)!.beneficio_eur, eur(hist.at(-1)!.beneficio_eur))}
            colorDer={hist.at(-1)!.beneficio_eur >= 0 ? t.bien : t.mal}
            sub={`Plusvalías latentes y realizadas + ${eur(hist.at(-1)!.dividendos)} de dividendos. Un punto por fin de mes y hoy.`} />
        </Tarjeta>
      ) : null}
    </Pantalla>
  );
}
