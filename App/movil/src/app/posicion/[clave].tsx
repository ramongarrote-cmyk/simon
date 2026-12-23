import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { CosteProducto, DecimalesPrecio, SimuladorVenta } from '../../components/simulador';
import { Chips, COLOR_PATA, Fila, Grafico, GraficoAportado, Pantalla, T, Tarjeta, useTema } from '../../components/ui';
import { useDatos } from '../../lib/datos';
import { fifo } from '../../lib/fifo';
import { dividendoEur } from '../../lib/fiscal';
import { eur, fechaCorta, num, pct, signo } from '../../lib/formato';
import { supabase, todas } from '../../lib/supabase';
import { GANANCIAL, NOMBRE_PATA } from '../../lib/tipos';

const RANGOS = [
  { valor: 30, texto: '1 mes' }, { valor: 91, texto: '3 meses' }, { valor: 182, texto: '6 meses' },
  { valor: 365, texto: '1 año' }, { valor: 1095, texto: '3 años' }, { valor: 0, texto: 'Todo' },
];
const MAX_PUNTOS = 180;
const COLUMNAS = [
  { t: 'Fecha', f: 1.15 }, { t: 'Operación', f: 1.25 }, { t: 'Títulos', f: 1.05, der: true },
  { t: 'Precio €', f: 1, der: true }, { t: 'Importe', f: 1.15, der: true }, { t: 'Resultado', f: 1.2, der: true },
];
const fechaTabla = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(2, 4)}`;

/** Detalle de una posicion: clave = `${activo}-${origen}` (origen del dinero = titular_id). */
export default function DetallePosicion() {
  const t = useTema();
  const d = useDatos();
  const { clave } = useLocalSearchParams<{ clave: string }>();
  const [activoId, titularId] = String(clave ?? '').split('-').map(Number);
  const activo = d.mapaActivos.get(activoId);
  const [precios, setPrecios] = useState<{ fecha: string; precio: number }[]>([]);
  // Posicion cerrada: empieza mostrando todo su historial
  const [rango, setRango] = useState(() => (d.calc.posiciones.some((p) => p.activo.id === activoId && p.titular_id === titularId) ? 365 : 0));
  const [zoom, setZoom] = useState(false);
  const [ancho, setAncho] = useState(0);
  const [ahora] = useState(() => Date.now());

  useEffect(() => {
    todas<{ fecha: string; precio: number }>((a, b) => supabase.from('precios_eur').select('fecha,precio').eq('activo_id', activoId).order('fecha').range(a, b))
      .then((r) => setPrecios(r.filter((p) => p.precio != null).map((p) => ({ fecha: p.fecha, precio: Number(p.precio) })))).catch(() => setPrecios([]));
  }, [activoId]);

  const ops = useMemo(() => d.operaciones.filter((o) => o.activo_id === activoId && o.titular_id === titularId)
    .sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : a.id - b.id)), [d.operaciones, activoId, titularId]);
  const divs = d.dividendos.filter((x) => x.activo_id === activoId && x.titular_id === titularId);
  const pos = d.calc.posiciones.find((p) => p.activo.id === activoId && p.titular_id === titularId);
  const realizadas = d.calc.realizadas.filter((r) => r.activo_id === activoId && r.titular_id === titularId);
  const realizado = realizadas.reduce((s, r) => s + r.ganancia, 0);
  const cobrado = divs.reduce((s, x) => s + dividendoEur(x).liquido, 0);
  const latente = pos?.ganancia_entrada ?? 0;
  // Llego por traspaso con otro coste fiscal: se ensenan las dos cifras
  const heredado = !!pos && Math.abs(pos.coste - pos.coste_entrada) > 0.5;
  // Resultado en este activo. Con coste heredado: lo que vale + lo que salio - lo que entro (incluye lo ya traspasado)
  const total = (pos && heredado
    ? pos.valor + ops.reduce((s, o) => s + (o.tipo === 'venta' ? 1 : -1) * Number(o.importe_eur), 0)
    : latente + realizado) + cobrado;
  const lotes = useMemo(() => fifo(ops).lotes.get(`${activoId}|${titularId}`) ?? [], [ops, activoId, titularId]);

  // Serie de precios: cotizaciones guardadas o, si no hay, el precio de cada orden
  const serieBase = useMemo(() => {
    if (precios.length) return precios;
    return ops.filter((o) => o.cantidad > 0 && o.motivo !== 'split' && o.motivo !== 'contrasplit')
      .map((o) => ({ fecha: o.fecha, precio: o.importe_eur / o.cantidad }));
  }, [precios, ops]);
  // Splits: factor de cada fecha con operaciones de split = (acciones antes + las que entran) / acciones antes.
  // ajuste(f) = producto de los factores posteriores a f; el precio de f dividido por ajuste(f) queda en acciones de
  // hoy, asi el grafico de precio no da el salto del split y es comparable con el precio medio actual.
  const splits = useMemo(() => {
    const r: { fecha: string; factor: number }[] = [];
    let q = 0;
    for (let i = 0; i < ops.length;) {
      const f = ops[i].fecha; let delta = 0, esSplit = false; const antes = q;
      for (; i < ops.length && ops[i].fecha === f; i++) {
        const o = ops[i]; const s = o.tipo === 'compra' ? o.cantidad : -o.cantidad;
        q += s;
        if (o.motivo === 'split' || o.motivo === 'contrasplit') { delta += s; esSplit = true; }
      }
      if (esSplit && antes > 0 && antes + delta > 0) r.push({ fecha: f, factor: (antes + delta) / antes });
    }
    return r;
  }, [ops]);
  const ajuste = useCallback((f: string) => splits.reduce((m, s) => (s.fecha > f ? m * s.factor : m), 1), [splits]);
  const primeraOp = ops[0]?.fecha ?? '9999';
  const desde = rango ? new Date(ahora - rango * 864e5).toISOString().slice(0, 10) : primeraOp;
  const serie = useMemo(() => {
    const s = serieBase.filter((p) => p.fecha >= desde);
    if (s.length <= MAX_PUNTOS) return s;
    const paso = s.length / MAX_PUNTOS;
    const r = Array.from({ length: MAX_PUNTOS }, (_, i) => s[Math.floor(i * paso)]);
    r[r.length - 1] = s[s.length - 1];
    return r;
  }, [serieBase, desde]);

  // Compras y ventas del periodo marcadas sobre el precio (en el punto de fecha mas cercana)
  const marcas = useMemo(() => {
    if (!serie.length) return [];
    return ops.filter((o) => o.fecha >= serie[0].fecha && o.motivo === 'normal').map((o) => {
      let i = serie.findIndex((p) => p.fecha >= o.fecha);
      if (i < 0) i = serie.length - 1;
      return { i, color: o.tipo === 'compra' ? t.bien : t.mal };
    });
  }, [serie, ops, t]);

  // Valor de la posicion frente a su coste (FIFO de lo que se tiene) en cada fecha del periodo
  // antes: lo que se tenia en el punto anterior valorado al precio de este (para dibujar bien el escalon
  // de una compra o venta: en una venta la ganancia realizada sale de golpe, no se desliza a cero)
  const evolucion = useMemo(() => {
    const est = serie.map((p) => {
      const ls = fifo(ops, p.fecha).lotes.get(`${activoId}|${titularId}`) ?? [];
      return { q: ls.reduce((s, l) => s + l.cantidad, 0), coste: ls.reduce((s, l) => s + l.coste, 0) };
    });
    return serie.map((p, j) => ({
      fecha: p.fecha, valor: est[j].q * p.precio, coste: est[j].coste,
      antes: j ? { base: est[j - 1].coste, valor: est[j - 1].q * p.precio } : undefined,
    }));
  }, [serie, ops, activoId, titularId]);

  if (!activo) return <Pantalla><Stack.Screen options={{ title: 'Posición' }} /><T>No encuentro esa posición.</T></Pantalla>;
  const precioMedio = pos && pos.cantidad ? pos.coste_entrada / pos.cantidad : null;
  const ultimo = serieBase.at(-1);
  const varPeriodo = serie.length > 1 ? (serie.at(-1)!.precio / ajuste(serie.at(-1)!.fecha)) / (serie[0].precio / ajuste(serie[0].fecha)) - 1 : null;
  const cuentas = [...new Set(ops.map((o) => o.cuenta_id))].map((id) => d.cuentas.find((c) => c.id === id)?.nombre).filter(Boolean);
  const origen = titularId === GANANCIAL ? 'Ganancial' : `Privativo de ${d.titulares.find((x) => x.id === titularId)?.nombre}`;

  return (
    <Pantalla cargando={d.cargando}>
      <Stack.Screen options={{ title: activo.nombre }} />
      <Tarjeta>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: activo.pata && activo.en_sistema ? COLOR_PATA[activo.pata] : t.suave }} />
          <View style={{ flex: 1 }}><T peso="700" tam={17}>{activo.nombre}</T></View>
        </View>
        <T tam={13} suave>{[activo.isin, activo.tipo === 'plan_pensiones' ? 'plan de pensiones' : activo.tipo,
          activo.en_sistema && activo.pata ? NOMBRE_PATA[activo.pata] : 'fuera del sistema', origen].filter(Boolean).join(' · ')}</T>
        {cuentas.length ? <T tam={13} suave>Cuentas: {cuentas.join(', ')}</T> : null}
        {ultimo ? <Fila izq="Último precio" der={`${d.fPrecio(activoId, ultimo.precio)} €`} sub={precios.length ? fechaCorta(ultimo.fecha) : 'precio de la última orden'} /> : null}
        <DecimalesPrecio activoId={activoId} />
      </Tarjeta>

      <Tarjeta titulo="Resultado">
        {pos ? <>
          <Fila izq="Valor actual" der={eur(pos.valor)} sub={`${d.fTit(activoId, pos.cantidad)} títulos`} />
          <Fila izq={heredado ? 'Coste de entrada' : 'Coste (FIFO)'} der={eur(pos.coste_entrada)} sub={precioMedio ? `Precio medio de compra ${d.fPrecio(activoId, precioMedio)} €` : undefined} />
          {heredado ? <Fila izq="Coste heredado" der={eur(pos.coste)} sub={`Precio medio heredado ${d.fPrecio(activoId, pos.coste / pos.cantidad)} €`} /> : null}
          <Fila izq="Plusvalía latente" der={signo(latente, eur(latente))} colorDer={latente >= 0 ? t.bien : t.mal}
            sub={pos.coste_entrada ? pct(latente / pos.coste_entrada) : undefined} />
          {heredado ? <Fila izq="Plusvalía heredada" der={signo(pos.ganancia, eur(pos.ganancia))} colorDer={pos.ganancia >= 0 ? t.bien : t.mal}
            sub={`${pos.coste ? `${pct(pos.ganancia / pos.coste)} · ` : ''}Con el coste de los fondos de origen de los traspasos. Es la que cuenta fiscalmente.`} /> : null}
        </> : <T suave>Posición cerrada: ya no tienes títulos.</T>}
        {activo.tipo !== 'plan_pensiones' ? <Fila izq="Plusvalía realizada" der={signo(realizado, eur(realizado))} colorDer={realizado >= 0 ? t.bien : t.mal}
          sub={`${realizadas.length} lotes vendidos`} /> : null}
        {divs.length ? <Fila izq="Dividendos cobrados" der={eur(cobrado)} sub={`${divs.length} cobros, líquido`} /> : null}
        <Fila izq={<T peso="600">{heredado ? 'Resultado en este fondo' : 'Resultado total'}</T>} der={signo(total, eur(total))}
          colorDer={total >= 0 ? t.bien : t.mal} sub={heredado ? 'Incluye lo ganado con lo que ya salió de él' : undefined} />
      </Tarjeta>

      <Tarjeta titulo="Precio" ampliar={(w, h) => <><Grafico ancho={w} alto={Math.min(h, w)} desdeCero={!zoom} marcas={marcas} fechas={serie.map((p) => p.fecha)}
            series={[{ puntos: serie.map((p) => p.precio / ajuste(p.fecha)), color: t.acento },
              ...(precioMedio ? [{ puntos: serie.map(() => precioMedio), color: t.suave, discontinua: true }] : [])]}
            etiquetas={serie.length ? [fechaCorta(serie[0].fecha), fechaCorta(serie.at(-1)!.fecha)] : undefined} /><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}><T tam={12} color={t.acento}>— Precio</T>{precioMedio ? <T tam={12} suave>- - Precio medio de compra</T> : null}<T tam={12} color={t.bien}>● Compra</T><T tam={12} color={t.mal}>● Venta</T></View></>}>
        <Chips opciones={RANGOS} valor={rango} onCambio={setRango} />
        <View onLayout={(e) => setAncho(e.nativeEvent.layout.width)}>
          <Grafico ancho={ancho} alto={200} desdeCero={!zoom} marcas={marcas} fechas={serie.map((p) => p.fecha)}
            series={[{ puntos: serie.map((p) => p.precio / ajuste(p.fecha)), color: t.acento },
              ...(precioMedio ? [{ puntos: serie.map(() => precioMedio), color: t.suave, discontinua: true }] : [])]}
            etiquetas={serie.length ? [fechaCorta(serie[0].fecha), fechaCorta(serie.at(-1)!.fecha)] : undefined} />
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          <T tam={12} color={t.acento}>— Precio</T>
          {precioMedio ? <T tam={12} suave>- - Precio medio de compra</T> : null}
          <T tam={12} color={t.bien}>● Compra</T>
          <T tam={12} color={t.mal}>● Venta</T>
        </View>
        {splits.some((x) => x.fecha >= (serie[0]?.fecha ?? '')) ? <T tam={12} suave>{`Precios anteriores al split (${splits.map((x) => `${fechaCorta(x.fecha)}, ${x.factor >= 1 ? `${num(x.factor)}:1` : `1:${num(1 / x.factor)}`}`).join('; ')}) ajustados a las acciones de hoy.`}</T> : null}
        <Chips opciones={[{ valor: 0, texto: 'Eje desde 0' }, { valor: 1, texto: 'Ampliar' }]} valor={zoom ? 1 : 0} onCambio={(v) => setZoom(v === 1)} />
        {varPeriodo != null ? <Fila izq="Variación del precio en el periodo" der={signo(varPeriodo, pct(varPeriodo))} colorDer={varPeriodo >= 0 ? t.bien : t.mal} /> : null}
      </Tarjeta>

      {evolucion.some((e) => e.valor > 0) ? (
        <Tarjeta titulo="Valor frente a coste" ampliar={(w, h) => <><GraficoAportado ancho={w} alto={Math.min(h, w)} base={evolucion.map((e) => e.coste)} valor={evolucion.map((e) => e.valor)}
            fechas={evolucion.map((e) => e.fecha)} antes={evolucion.map((e) => e.antes)}
            colorBase="#F59E0B" etiquetas={[fechaCorta(evolucion[0].fecha), fechaCorta(evolucion.at(-1)!.fecha)]} /></>}>
          <GraficoAportado ancho={ancho} alto={180} base={evolucion.map((e) => e.coste)} valor={evolucion.map((e) => e.valor)}
            fechas={evolucion.map((e) => e.fecha)} antes={evolucion.map((e) => e.antes)}
            colorBase="#F59E0B" etiquetas={[fechaCorta(evolucion[0].fecha), fechaCorta(evolucion.at(-1)!.fecha)]} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            <T tam={12} color="#F59E0B">■ Coste de lo que tienes</T>
            <T tam={12} color={t.bien}>■ Ganado</T>
            <T tam={12} color={t.mal}>■ Perdido</T>
          </View>
        </Tarjeta>
      ) : null}

      {pos ? <SimuladorVenta activo={activoId} titular={titularId} cantidad={pos.cantidad} precio={pos.precio} /> : null}

      {activo.tipo !== 'accion' ? <CosteProducto activoId={activoId} valor={pos?.valor ?? null} /> : null}

      <Tarjeta titulo={`Operaciones (${ops.length})${lotes.length ? ` · ${lotes.length} lotes abiertos` : ''}`}>
        <T tam={12} suave>«Quedan»: títulos de esa compra que aún tienes (en una venta salen primero los más antiguos, FIFO). Resultado: latente de lo que queda o realizado en la venta. Precio en gris: no lo dio el bróker, es importe ÷ títulos.{heredado ? ' Lo latente se mide desde el precio de entrada en este fondo, no desde el coste heredado.' : ''}</T>
        <View style={{ flexDirection: 'row', borderBottomWidth: 1, borderColor: t.borde, paddingBottom: 4 }}>
          {COLUMNAS.map((c) => <View key={c.t} style={{ flex: c.f }}><T tam={11} peso="600" suave alinear={c.der ? 'right' : 'left'}>{c.t}</T></View>)}
        </View>
        {[...ops].reverse().map((o) => {
          const abiertos = lotes.filter((l) => l.op === o.id);
          const quedan = abiertos.reduce((s, l) => s + l.cantidad, 0);
          const costeQ = abiertos.reduce((s, l) => s + l.coste, 0);
          const latenteQ = quedan > 0 && pos?.precio != null ? quedan * pos.precio - costeQ : null;
          const real = realizadas.filter((r) => r.operacion_id === o.id);
          const ganada = real.length ? real.reduce((s, r) => s + r.ganancia, 0) : null;
          const res = o.tipo === 'venta' ? ganada : latenteQ;
          const tipo = o.motivo === 'normal' ? (o.tipo === 'compra' ? 'Compra' : 'Venta')
            : `${o.motivo === 'traspaso' ? 'Traspaso' : o.motivo === 'split' || o.motivo === 'contrasplit' ? 'Split' : o.motivo} ${o.tipo === 'compra' ? 'entra' : 'sale'}`;
          const cuenta = d.cuentas.find((c) => c.id === o.cuenta_id)?.nombre;
          return (
            <View key={o.id} style={{ borderBottomWidth: 0.5, borderColor: t.borde, paddingVertical: 5 }}>
              <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
                <View style={{ flex: COLUMNAS[0].f }}><T tam={12}>{fechaTabla(o.fecha)}</T></View>
                <View style={{ flex: COLUMNAS[1].f }}><T tam={12} color={o.tipo === 'compra' ? t.texto : t.acento}>{tipo}</T></View>
                <View style={{ flex: COLUMNAS[2].f, alignItems: 'flex-end' }}>
                  <T tam={12}>{d.fTit(activoId, o.cantidad)}</T>
                  {o.tipo === 'compra' && quedan > 1e-6 ? <T tam={10} color={t.bien}>quedan {d.fTit(activoId, quedan)}</T> : null}
                </View>
                <View style={{ flex: COLUMNAS[3].f, alignItems: 'flex-end' }}><T tam={12} suave={!!o.precio_calculado}>{o.moneda === 'EUR' && o.precio ? d.fPrecio(activoId, o.precio) : o.cantidad && o.importe_eur ? d.fPrecio(activoId, o.importe_eur / o.cantidad) : '—'}</T></View>
                <View style={{ flex: COLUMNAS[4].f, alignItems: 'flex-end' }}><T tam={12}>{o.importe_eur ? eur(o.importe_eur) : '—'}</T></View>
                <View style={{ flex: COLUMNAS[5].f, alignItems: 'flex-end' }}>
                  {res != null ? <>
                    <T tam={12} peso="600" color={res >= 0 ? t.bien : t.mal}>{signo(res, eur(res))}</T>
                    <T tam={10} suave>{o.tipo === 'venta' ? 'realizado' : 'latente'}</T>
                  </> : <T tam={12} suave>—</T>}
                </View>
              </View>
              {cuenta || (o.notas && o.motivo === 'normal') ? (
                <T tam={11} suave>{[cuenta, o.notas && o.motivo === 'normal' ? `«${o.notas}»` : null].filter(Boolean).join(' · ')}</T>
              ) : null}
            </View>
          );
        })}
      </Tarjeta>

      {divs.length ? (
        <Tarjeta titulo={`Dividendos (${divs.length})`}>
          {[...divs].sort((a, b) => (a.fecha < b.fecha ? 1 : -1)).map((x) => (
            <Fila key={x.id} izq={fechaCorta(x.fecha)} sub={`Bruto ${num(x.bruto, 2)} ${x.moneda} · retención ${num(x.retencion, 2)}`} der={`${num(x.liquido, 2)} ${x.moneda}`} />
          ))}
        </Tarjeta>
      ) : null}
    </Pantalla>
  );
}
