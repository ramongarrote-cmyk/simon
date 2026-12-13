import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Chips, COLOR_PATA_TEXTO, Fila, Pantalla, T, Tarjeta, useTema } from '../../components/ui';
import { useDatos } from '../../lib/datos';
import { eur, fechaCorta, pct } from '../../lib/formato';
import { NOMBRE_PATA, NOMBRE_RAZON, type Operacion, type Razon } from '../../lib/tipos';

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

type Filtro = Razon | 'sin' | 'todas';

export default function Diario() {
  const t = useTema();
  const d = useDatos();
  const inicio: string = typeof d.config.inicio_sistema === 'string' ? d.config.inicio_sistema : '0000';
  const [filtro, setFiltro] = useState<Filtro>('todas');
  const ops = useMemo(() => d.operaciones.filter((o) => o.motivo === 'normal' || o.motivo === 'traspaso')
    .filter((o) => !(o.motivo === 'traspaso' && o.tipo === 'compra'))
    .sort((a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : b.id - a.id)), [d.operaciones]);
  const desdeInicio = ops.filter((o) => o.fecha >= inicio);
  const cuenta = (r: Filtro) => desdeInicio.filter((o) => (r === 'sin' ? !o.razon : o.razon === r)).length;
  const fueraSistema = desdeInicio.filter((o) => !d.mapaActivos.get(o.activo_id)?.en_sistema);
  const tacticas = cuenta('tactica');
  const disciplina = desdeInicio.length ? 1 - (fueraSistema.length + tacticas) / desdeInicio.length : null;
  const lista = ops.filter((o) => filtro === 'todas' || (filtro === 'sin' ? !o.razon : o.razon === filtro)).slice(0, 150);

  // Destino de cada traspaso y factor de los splits posteriores (para comparar precios en la misma base)
  const { destino, splits } = useMemo(() => {
    const destino = new Map<string, Operacion>();
    const pares = new Map<string, { venta?: Operacion; compra?: Operacion }>();
    for (const o of d.operaciones) {
      if (!o.traspaso_id) continue;
      if (o.motivo === 'traspaso' && o.tipo === 'compra') destino.set(o.traspaso_id, o);
      if (o.motivo === 'split' || o.motivo === 'contrasplit') {
        const e = pares.get(o.traspaso_id) ?? {}; e[o.tipo === 'venta' ? 'venta' : 'compra'] = o; pares.set(o.traspaso_id, e);
      }
    }
    const splits = [...pares.values()].filter((x) => x.venta && x.compra && x.venta.cantidad > 0)
      .map((x) => ({ activo: x.venta!.activo_id, fecha: x.venta!.fecha, factor: x.compra!.cantidad / x.venta!.cantidad }));
    return { destino, splits };
  }, [d.operaciones]);
  // Variacion del precio desde la operacion hasta hoy
  const variacion = (o: Operacion) => {
    const hoy = d.precios.get(o.activo_id)?.precio;
    if (hoy == null || !o.cantidad || !o.importe_eur) return null;
    const f = splits.filter((x) => x.activo === o.activo_id && x.fecha > o.fecha).reduce((m, x) => m * x.factor, 1);
    const precioOp = (o.precio && o.tipo_cambio ? o.precio / o.tipo_cambio : o.importe_eur / o.cantidad) / f;
    return precioOp > 0 ? hoy / precioOp - 1 : null;
  };
  const meses = useMemo(() => {
    const m = new Map<string, Operacion[]>();
    for (const o of lista) { const k = o.fecha.slice(0, 7); if (!m.has(k)) m.set(k, []); m.get(k)!.push(o); }
    return [...m.entries()];
  }, [lista]);

  return (
    <Pantalla cargando={d.cargando} onRefrescar={d.refrescar}>
      <Tarjeta titulo={`Desde el inicio del sistema (${fechaCorta(inicio)})`}>
        <Fila izq="Operaciones" der={String(desdeInicio.length)} />
        {(Object.keys(NOMBRE_RAZON) as Razon[]).map((r) => <Fila key={r} izq={NOMBRE_RAZON[r]} der={String(cuenta(r))} />)}
        <Fila izq="Sin clasificar" der={String(cuenta('sin'))} />
        <Fila izq="En activos fuera del sistema" der={String(fueraSistema.length)} colorDer={fueraSistema.length ? t.mal : t.bien} />
        {disciplina != null ? <Fila izq={<T peso="600">Ceñido al sistema</T>} der={pct(disciplina)} colorDer={disciplina >= 0.9 ? t.bien : t.mal}
          sub="Operaciones que no son tácticas ni en activos de fuera del sistema" /> : null}
        <T tam={12} suave>Al registrar una compra, venta o traspaso, marca el porqué y, si quieres, una nota. Dentro de un año verás qué decisiones salieron del plan y cómo les fue.</T>
      </Tarjeta>
      <Chips opciones={[{ valor: 'todas' as Filtro, texto: 'Todas' }, ...(Object.keys(NOMBRE_RAZON) as Razon[]).map((r) => ({ valor: r as Filtro, texto: NOMBRE_RAZON[r] })),
        { valor: 'sin' as Filtro, texto: 'Sin clasificar' }]} valor={filtro} onCambio={setFiltro} />
      <Tarjeta titulo={`Tus operaciones (${lista.length}${lista.length === 150 ? '+' : ''})`}>
        <T tam={12} suave>Cada orden de compra, venta o traspaso que has registrado, de la más reciente a la más antigua. Importe: −, dinero que sale de tu cuenta para invertir; +, dinero que vuelve a tu cuenta; ↔, traspaso entre fondos (no entra ni sale dinero). A la derecha, cuánto ha variado el precio desde entonces: en una compra, verde si ha subido; en una venta, verde si ha bajado (vendiste bien).</T>
      </Tarjeta>
      {meses.map(([mes, lst]) => {
        const invertido = lst.filter((o) => o.motivo === 'normal' && o.tipo === 'compra').reduce((s, o) => s + o.importe_eur, 0);
        const vendido = lst.filter((o) => o.motivo === 'normal' && o.tipo === 'venta').reduce((s, o) => s + o.importe_eur, 0);
        return (
          <Tarjeta key={mes} titulo={`${MESES[Number(mes.slice(5, 7)) - 1]} ${mes.slice(0, 4)}`}>
            <T tam={12} suave>{lst.length} operaci{lst.length === 1 ? 'ón' : 'ones'}{invertido ? ` · invertido ${eur(invertido)}` : ''}{vendido ? ` · vendido ${eur(vendido)}` : ''}</T>
            {lst.map((o) => {
              const a = d.mapaActivos.get(o.activo_id);
              const esTraspaso = o.motivo === 'traspaso';
              const dest = esTraspaso && o.traspaso_id ? destino.get(o.traspaso_id) : undefined;
              const aDest = dest ? d.mapaActivos.get(dest.activo_id) : undefined;
              const tipo = esTraspaso ? 'Traspaso' : o.tipo === 'compra' ? 'Compra' : 'Venta';
              const colorTipo = esTraspaso ? t.acento : o.tipo === 'compra' ? t.texto : t.bien;
              const v = esTraspaso ? null : variacion(o);
              // En una venta, que el precio baje despues es bueno (vendiste bien)
              const acierto = v == null ? null : o.tipo === 'compra' ? v >= 0 : v <= 0;
              const pata = a?.en_sistema && a.pata ? NOMBRE_PATA[a.pata] : 'fuera del sistema';
              return (
                <View key={o.id} style={{ paddingVertical: 6, borderTopWidth: 0.5, borderColor: t.borde, gap: 2 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <View style={{ paddingHorizontal: 7, paddingVertical: 1, borderRadius: 8, borderWidth: 1, borderColor: colorTipo }}>
                      <T tam={11} peso="600" color={colorTipo}>{tipo}</T>
                    </View>
                    <View style={{ flex: 1 }}><T tam={14} peso="600">{a?.nombre ?? '?'}{aDest ? ` → ${aDest.nombre}` : ''}</T></View>
                    <T tam={14} peso="600">{esTraspaso ? `↔ ${eur(o.importe_eur)}` : `${o.tipo === 'compra' ? '−' : '+'}${eur(o.importe_eur)}`}</T>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
                    <View style={{ flex: 1 }}>
                      <T tam={12} suave>{fechaCorta(o.fecha)} · {d.fTit(o.activo_id, o.cantidad)} tít. · <T tam={12} color={a?.en_sistema && a.pata ? COLOR_PATA_TEXTO[a.pata] : t.mal}>{pata}</T> · {o.razon ? NOMBRE_RAZON[o.razon] : 'sin clasificar'}</T>
                      {o.notas && o.motivo === 'normal' ? <T tam={12} suave>«{o.notas}»</T> : null}
                    </View>
                    {v != null ? (
                      <View style={{ alignItems: 'flex-end' }}>
                        <T tam={12} peso="600" color={acierto ? t.bien : t.mal}>{v >= 0 ? '+' : ''}{pct(v)}</T>
                        <T tam={10} suave>{o.tipo === 'compra' ? 'desde la compra' : 'desde la venta'}</T>
                      </View>
                    ) : null}
                  </View>
                </View>
              );
            })}
          </Tarjeta>
        );
      })}
    </Pantalla>
  );
}
