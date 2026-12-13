import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Alert } from '../lib/aviso';
import { supabase } from '../lib/supabase';
import { useDatos } from '../lib/datos';
import { simularVenta } from '../lib/fiscal';
import { eur, fechaCorta, hoy, leerNumero, num, pct, signo } from '../lib/formato';
import { Boton, Campo, Fila, T, Tarjeta, useTema } from './ui';

/** "Si vendo hoy": FIFO real, plusvalia, impuesto marginal por persona y aviso de la regla de los 2 meses. */
export function SimuladorVenta({ activo, titular, cantidad, precio }: { activo: number; titular: number; cantidad: number; precio: number | null }) {
  const t = useTema();
  const d = useDatos();
  const [qTxt, setQTxt] = useState('');
  const [pTxt, setPTxt] = useState('');
  const q = qTxt ? leerNumero(qTxt) : cantidad;
  const p = pTxt ? leerNumero(pTxt) : precio ?? 0;
  const a = d.mapaActivos.get(activo);
  const sim = useMemo(() => (q > 0 && p > 0 ? simularVenta({
    ops: d.operaciones, activos: d.mapaActivos, titulares: d.titulares, dividendos: d.dividendos,
    activo, titular, cantidad: Math.min(q, cantidad), precio: p, fecha: hoy(),
  }) : null), [q, p, d.operaciones, d.mapaActivos, d.titulares, d.dividendos, activo, titular, cantidad]);
  const esPlan = a?.tipo === 'plan_pensiones';

  return (
    <Tarjeta titulo="Simular una venta hoy">
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Campo etiqueta="Títulos" value={qTxt} onChangeText={setQTxt} keyboardType="decimal-pad" placeholder={num(cantidad)} />
        <Campo etiqueta="Precio (€)" value={pTxt} onChangeText={setPTxt} keyboardType="decimal-pad" placeholder={precio ? num(precio, 4) : ''} />
      </View>
      {q > cantidad + 1e-6 ? <T tam={12} color={t.mal}>Solo tienes {num(cantidad)} títulos: se simula con todos.</T> : null}
      {sim ? <>
        <Fila izq="Importe de la venta" der={eur(sim.importe, true)} />
        <Fila izq="Coste FIFO de esos títulos" der={eur(sim.coste, true)} sub={`${sim.lotes.length} lote(s), del ${fechaCorta(sim.lotes[0]?.fecha ?? hoy())} en adelante`} />
        <Fila izq={<T peso="600">{sim.ganancia >= 0 ? 'Plusvalía' : 'Minusvalía'}</T>} der={signo(sim.ganancia, eur(sim.ganancia, true))}
          colorDer={sim.ganancia >= 0 ? t.bien : t.mal} sub={sim.coste ? pct(sim.ganancia / sim.coste) : undefined} />
        {esPlan ? <T tam={12} suave>Plan de pensiones: el rescate tributa como rendimiento del trabajo (base general), no como plusvalía.</T> : <>
          {sim.porPersona.map((x) => (
            <Fila key={x.persona.id} izq={x.persona.nombre} sub={`Le corresponden ${eur(x.ganancia, true)}`}
              der={x.cuotaExtra >= 0 ? `+${eur(x.cuotaExtra, true)} de IRPF` : `${eur(x.cuotaExtra, true)} de IRPF`}
              colorDer={x.cuotaExtra > 0 ? t.mal : t.bien} />
          ))}
          <Fila izq={<T peso="600">Impuesto estimado</T>} der={sim.impuesto >= 0 ? eur(sim.impuesto, true) : `Ahorro de ${eur(-sim.impuesto, true)}`}
            colorDer={sim.impuesto > 0 ? t.mal : t.bien} />
          <T tam={12} suave>Diferencia de cuota en la base del ahorro de cada uno este año, con lo ya vendido, los dividendos y las pérdidas pendientes de años anteriores que tiene la app. Lo ganancial va al 50 %.</T>
          {sim.ganancia > 0 && a?.traspasable ? (
            <T tam={13} color={t.acento}>Es un fondo traspasable: si vas a reinvertir en otro fondo, un traspaso no tributa.</T>
          ) : null}
          {sim.bloqueo ? (
            <View style={{ gap: 4 }}>
              <T tam={13} color={sim.bloqueo.compras.length ? t.mal : t.acento}>
                {sim.bloqueo.compras.length
                  ? `Ojo: has comprado este valor en los ${sim.bloqueo.meses === 12 ? '12 meses' : '2 meses'} anteriores (${sim.bloqueo.compras.map((o) => fechaCorta(o.fecha)).join(', ')}). Hacienda no te dejaría compensar esta pérdida ahora; se difiere hasta que vendas esos títulos.`
                  : `Para poder compensar la pérdida, no vuelvas a comprar este valor hasta el ${fechaCorta(sim.bloqueo.noRecomprarHasta)} (${sim.bloqueo.meses === 12 ? '1 año en fondos no cotizados' : '2 meses en valores cotizados'}).`}
              </T>
            </View>
          ) : null}
        </>}
      </> : <T suave>Indica títulos y precio.</T>}
    </Tarjeta>
  );
}

/** TER del producto, editable (corrige el dato aproximado inicial). */
/** Decimales con los que se muestra el precio del activo: automático (de las operaciones) o fijado a mano. */
export function DecimalesPrecio({ activoId }: { activoId: number }) {
  const d = useDatos();
  const [txt, setTxt] = useState<string | null>(null);
  const info = d.decimales.get(activoId);
  if (!info) return null;
  async function guardar(v: number | null) {
    if (v != null && !(Number.isInteger(v) && v >= 0 && v <= 8)) return Alert.alert('Decimales', 'Un número entero de 0 a 8.');
    const { error } = await supabase.from('activos').update({ decimales_precio: v }).eq('id', activoId);
    if (error) return Alert.alert('No se ha guardado', error.message);
    setTxt(null); await d.recargar();
  }
  return txt == null ? (
    <Pressable onPress={() => setTxt(info.manual ? String(info.precio) : '')}>
      <Fila izq={<T tam={13} suave>Decimales del precio</T>} der={`${info.precio}`}
        sub={info.manual ? 'fijado a mano · toca para cambiar' : 'automático, según tus operaciones · toca para cambiar'} />
    </Pressable>
  ) : <>
    <Campo etiqueta="Decimales del precio (vacío = automático)" value={txt} onChangeText={setTxt} keyboardType="number-pad" />
    <View style={{ flexDirection: 'row', gap: 8 }}>
      <View style={{ flex: 1 }}><Boton texto="Cancelar" secundario onPress={() => setTxt(null)} /></View>
      <View style={{ flex: 1 }}><Boton texto="Guardar" onPress={() => guardar(txt.trim() ? Number(txt.trim()) : null)} /></View>
    </View>
  </>;
}

export function CosteProducto({ activoId, valor }: { activoId: number; valor: number | null }) {
  const d = useDatos();
  const activo = d.mapaActivos.get(activoId);
  const [terTxt, setTerTxt] = useState<string | null>(null);
  if (!activo) return null;
  const ter = activo.ter;
  async function guardar(txt: string) {
    const v = txt.trim() ? leerNumero(txt) / 100 : null;
    const { error } = await supabase.from('activos').update({ ter: v, ter_estimado: false }).eq('id', activoId);
    if (error) return Alert.alert('No se ha guardado', error.message);
    setTerTxt(null); await d.recargar();
  }
  return (
    <Tarjeta titulo="Coste anual del producto">
      {terTxt == null ? <>
        <Fila izq="Gastos corrientes (TER)" der={ter == null ? 'sin dato' : pct(ter)}
          sub={activo.ter_estimado ? 'Dato aproximado de la ficha pública: revísalo' : undefined} />
        {valor != null && ter != null ? <Fila izq="Te cuesta al año" der={eur(valor * ter, true)} sub="Se descuenta del valor liquidativo, no lo pagas aparte" /> : null}
        <Boton texto="Cambiar" secundario onPress={() => setTerTxt(ter == null ? '' : String(Math.round(ter * 10000) / 100).replace('.', ','))} />
      </> : <>
        <Campo etiqueta="TER (% anual)" value={terTxt} onChangeText={setTerTxt} keyboardType="decimal-pad" />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}><Boton texto="Cancelar" secundario onPress={() => setTerTxt(null)} /></View>
          <View style={{ flex: 1 }}><Boton texto="Guardar" onPress={() => guardar(terTxt)} /></View>
        </View>
      </>}
    </Tarjeta>
  );
}
