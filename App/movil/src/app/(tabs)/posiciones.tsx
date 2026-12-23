import { useMemo, useState } from 'react';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { Campo, Chips, COLOR_PATA, Fila, Pantalla, T, Tarjeta, useTema } from '../../components/ui';
import { useDatos } from '../../lib/datos';
import { eur, fechaCorta, pct, signo } from '../../lib/formato';
import { GANANCIAL } from '../../lib/tipos';

export default function Posiciones() {
  const t = useTema();
  const d = useDatos();
  const [filtro, setFiltro] = useState<number>(0);
  const [modo, setModo] = useState<'abiertas' | 'cerradas'>('abiertas');
  const [busca, setBusca] = useState('');
  // Posiciones cerradas: (activo, origen) con operaciones pero sin titulos hoy
  const cerradas = useMemo(() => {
    const abiertas = new Set(d.calc.posiciones.map((p) => `${p.activo.id}|${p.titular_id}`));
    const m = new Map<string, { activo_id: number; titular_id: number; desde: string; hasta: string; ops: number; realizado: number; dividendos: number }>();
    for (const o of d.operaciones) {
      const k = `${o.activo_id}|${o.titular_id}`;
      if (abiertas.has(k)) continue;
      const e = m.get(k) ?? { activo_id: o.activo_id, titular_id: o.titular_id, desde: o.fecha, hasta: o.fecha, ops: 0, realizado: 0, dividendos: 0 };
      e.ops++; if (o.fecha < e.desde) e.desde = o.fecha; if (o.fecha > e.hasta) e.hasta = o.fecha;
      m.set(k, e);
    }
    for (const r of d.calc.realizadas) { const e = m.get(`${r.activo_id}|${r.titular_id}`); if (e) e.realizado += r.ganancia; }
    for (const x of d.dividendos) { const e = m.get(`${x.activo_id}|${x.titular_id}`); if (e) e.dividendos += x.liquido; }
    return [...m.values()].sort((a, b) => (a.hasta < b.hasta ? 1 : -1));
  }, [d.operaciones, d.calc.posiciones, d.calc.realizadas, d.dividendos]);
  const q = busca.trim().toLowerCase();
  const listaCerradas = cerradas.filter((c) => (!filtro || c.titular_id === filtro)
    && (!q || (d.mapaActivos.get(c.activo_id)?.nombre ?? '').toLowerCase().includes(q)));
  const totCerradas = listaCerradas.reduce((s, c) => s + c.realizado + c.dividendos, 0);
  const lista = d.calc.posiciones.filter((p) => !filtro || p.titular_id === filtro);
  // Titulos por cuenta de cada posicion (activo + origen del dinero)
  const enCuentas = useMemo(() => {
    const m = new Map<string, Map<number, number>>();
    for (const o of d.operaciones) {
      if (!o.cuenta_id) continue;
      const k = `${o.activo_id}|${o.titular_id}`;
      if (!m.has(k)) m.set(k, new Map());
      const c = m.get(k)!;
      c.set(o.cuenta_id, (c.get(o.cuenta_id) ?? 0) + (o.tipo === 'compra' ? o.cantidad : -o.cantidad));
    }
    return m;
  }, [d.operaciones]);
  const cuentasDe = (activo: number, titular: number) => [...(enCuentas.get(`${activo}|${titular}`) ?? new Map<number, number>()).entries()]
    .filter(([, q]) => q > 1e-3).map(([id]) => d.cuentas.find((c) => c.id === id)).filter((c) => !!c)
    .map((c) => `${c!.nombre} (a nombre de ${c!.titular}${c!.cotitular ? ` y ${c!.cotitular}` : ''})`);
  const total = lista.reduce((s, p) => s + p.valor, 0);
  const coste = lista.reduce((s, p) => s + p.coste, 0);

  return (
    <Pantalla cargando={d.cargando} onRefrescar={d.refrescar}>
      <Chips opciones={[{ valor: 'abiertas', texto: `Abiertas (${d.calc.posiciones.length})` }, { valor: 'cerradas', texto: `Cerradas (${cerradas.length})` }]}
        valor={modo} onCambio={setModo} />
      <Chips opciones={[{ valor: 0, texto: 'Todas' }, ...d.titulares.filter((x) => d.operaciones.some((o) => o.titular_id === x.id)).map((x) => ({ valor: x.id, texto: x.id === GANANCIAL ? x.nombre : `${x.nombre} (privativo)` }))]} valor={filtro} onCambio={setFiltro} />
      {modo === 'cerradas' ? <>
        <Campo etiqueta="" placeholder="Buscar por nombre" value={busca} onChangeText={setBusca} />
        <Tarjeta>
          <Fila izq="Resultado de las cerradas" der={signo(totCerradas, eur(totCerradas))} colorDer={totCerradas >= 0 ? t.bien : t.mal}
            sub={`${listaCerradas.length} posiciones · plusvalías realizadas + dividendos líquidos`} />
        </Tarjeta>
        <Tarjeta>
          {listaCerradas.map((c) => {
            const a = d.mapaActivos.get(c.activo_id); const tot = c.realizado + c.dividendos;
            return (
              <Pressable key={`${c.activo_id}-${c.titular_id}`} onPress={() => router.push(`/posicion/${c.activo_id}-${c.titular_id}`)}
                style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1, paddingVertical: 4 })}>
                <Fila izq={a?.nombre ?? '?'}
                  sub={`${fechaCorta(c.desde)} → ${fechaCorta(c.hasta)} · ${c.ops} op.${c.dividendos ? ` · div. ${eur(c.dividendos)}` : ''}${c.titular_id === GANANCIAL ? '' : ' · privativo'}`}
                  der={signo(tot, eur(tot))} colorDer={tot >= 0 ? t.bien : t.mal} />
              </Pressable>
            );
          })}
          <T tam={12} suave>Toca una para ver su detalle y gráficos.</T>
        </Tarjeta>
      </> : <>
      <Tarjeta>
        <Fila izq="Valor" der={eur(total)} />
        <Fila izq="Coste (FIFO)" der={eur(coste)} />
        <Fila izq="Plusvalía latente" der={signo(total - coste, eur(total - coste))} colorDer={total >= coste ? t.bien : t.mal}
          sub="Valor actual menos coste fiscal (FIFO) de lo que tienes; los traspasos conservan el del fondo de origen" />
      </Tarjeta>
      {d.calc.avisos.length ? <Tarjeta titulo="Avisos">{d.calc.avisos.map((a, i) => <T key={i} tam={13} color={t.mal}>{a}</T>)}</Tarjeta> : null}
      {lista.map((p) => (
        <Pressable key={`${p.activo.id}-${p.titular_id}`} onPress={() => router.push(`/posicion/${p.activo.id}-${p.titular_id}`)}
          style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
        <Tarjeta>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: p.activo.pata && p.activo.en_sistema ? COLOR_PATA[p.activo.pata] : t.suave }} />
            <View style={{ flex: 1 }}><T peso="600">{p.activo.nombre}</T></View>
          </View>
          <Fila izq={<T tam={13} suave>{p.titular_id === GANANCIAL ? 'Ganancial' : `Privativo de ${d.titulares.find((x) => x.id === p.titular_id)?.nombre}`} · {p.activo.en_sistema ? p.activo.pata : 'fuera del sistema'}{p.activo.tipo === 'plan_pensiones' ? ' · plan de pensiones' : ''}</T>}
            der={eur(p.valor)} />
          <Fila izq={<T tam={13} suave>{d.fTit(p.activo.id, p.cantidad)} títulos × {p.precio != null ? d.fPrecio(p.activo.id, p.precio) : '—'}{p.fecha_precio ? ` (${fechaCorta(p.fecha_precio)})` : ' (precio de la última orden)'}</T>}
            der={<T tam={13} color={p.ganancia_entrada >= 0 ? t.bien : t.mal}>{signo(p.ganancia_entrada, eur(p.ganancia_entrada))} · {p.coste_entrada ? pct(p.ganancia_entrada / p.coste_entrada) : '—'}</T>} />
          {cuentasDe(p.activo.id, p.titular_id).length ? <T tam={12} suave>Cuenta: {cuentasDe(p.activo.id, p.titular_id).join(' · ')}</T> : null}
          <T tam={12} suave>Coste {eur(p.coste_entrada, true)} · precio medio de compra {d.fPrecio(p.activo.id, p.coste_entrada / p.cantidad)} €</T>
          {Math.abs(p.coste - p.coste_entrada) > 0.5 ? <T tam={12} suave>Plusvalía heredada {signo(p.ganancia, eur(p.ganancia))} (la que cuenta fiscalmente) · precio medio heredado {d.fPrecio(p.activo.id, p.coste / p.cantidad)} €</T> : null}
          <T tam={12} color={t.acento}>Ver detalle y gráficos ›</T>
        </Tarjeta>
        </Pressable>
      ))}
      </>}
    </Pantalla>
  );
}
