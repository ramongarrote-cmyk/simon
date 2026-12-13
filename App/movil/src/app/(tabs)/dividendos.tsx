import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Alert } from '../../lib/aviso';
import { Boton, Campo, Fila, GraficoBarras, Pantalla, T, Tarjeta, useTema } from '../../components/ui';
import { previsionDividendos } from '../../lib/analisis';
import { useDatos } from '../../lib/datos';
import { dividendoEur } from '../../lib/fiscal';
import { eur, fechaCorta, hoy, leerNumero, num } from '../../lib/formato';
import { supabase } from '../../lib/supabase';
import type { DividendoPendiente } from '../../lib/tipos';

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function Pendiente({ p }: { p: DividendoPendiente }) {
  const t = useTema();
  const d = useDatos();
  const a = d.mapaActivos.get(p.activo_id);
  const brutoMon = p.por_accion * p.cantidad;
  const brutoEur = p.moneda === 'EUR' ? brutoMon : p.fx_eur ? brutoMon / p.fx_eur : null;
  const [bruto, setBruto] = useState(brutoEur != null ? brutoEur.toFixed(2).replace('.', ',') : '');
  const [liquido, setLiquido] = useState('');
  const [gastos, setGastos] = useState('');
  const [fecha, setFecha] = useState(hoy());
  const [guardando, setGuardando] = useState(false);
  const b = leerNumero(bruto), l = leerNumero(liquido), g = leerNumero(gastos) || 0;
  const retencion = b > 0 && l > 0 ? b - l - g : null;

  async function confirmar() {
    if (!(b > 0) || !(l > 0) || l > b + 0.005) return Alert.alert('Faltan datos', 'Indica el bruto y lo que te ha llegado a la cuenta (no puede ser mayor que el bruto).');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return Alert.alert('Fecha', 'Usa el formato AAAA-MM-DD.');
    setGuardando(true);
    const r1 = await supabase.from('dividendos').insert({
      fecha, activo_id: p.activo_id, titular_id: p.titular_id, bruto: Math.round(b * 100) / 100, retencion: Math.round((b - l - g) * 100) / 100,
      gastos: g, liquido: l, moneda: 'EUR', origen: 'detectado',
    });
    if (r1.error) { setGuardando(false); return Alert.alert('No se ha guardado', r1.error.message); }
    await supabase.from('dividendos_pendientes').update({ estado: 'confirmado' }).eq('id', p.id);
    setGuardando(false); await d.recargar();
  }
  async function descartar() {
    Alert.alert('Descartar', 'No se registrará este dividendo (por ejemplo, si no lo llegaste a cobrar).', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Descartar', style: 'destructive', onPress: async () => {
        await supabase.from('dividendos_pendientes').update({ estado: 'descartado' }).eq('id', p.id); await d.recargar();
      } },
    ]);
  }

  return (
    <View style={{ gap: 6, paddingVertical: 6, borderTopWidth: 1, borderTopColor: t.borde }}>
      <T peso="600">{a?.nombre ?? '?'}</T>
      <T tam={13} suave>Fecha ex-dividendo {fechaCorta(p.fecha)} · {num(p.cantidad)} títulos × {num(p.por_accion, 4)} {p.moneda} = {num(brutoMon, 2)} {p.moneda} brutos
        {p.moneda !== 'EUR' && brutoEur != null ? ` (≈ ${eur(brutoEur, true)})` : ''} · {d.titulares.find((x) => x.id === p.titular_id)?.nombre}</T>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Campo etiqueta="Bruto (€)" value={bruto} onChangeText={setBruto} keyboardType="decimal-pad" />
        <Campo etiqueta="Recibido en cuenta (€)" value={liquido} onChangeText={setLiquido} keyboardType="decimal-pad" />
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Campo etiqueta="Comisión (€)" value={gastos} onChangeText={setGastos} keyboardType="decimal-pad" placeholder="0" />
        <Campo etiqueta="Fecha de cobro" value={fecha} onChangeText={setFecha} />
      </View>
      {retencion != null ? <T tam={13} suave>Retención resultante: {eur(retencion, true)} ({b ? Math.round((retencion / b) * 1000) / 10 : 0} %)</T> : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}><Boton texto="No lo cobré" secundario onPress={descartar} deshabilitado={guardando} /></View>
        <View style={{ flex: 1 }}><Boton texto={guardando ? 'Guardando…' : 'Confirmar'} onPress={confirmar} deshabilitado={guardando} /></View>
      </View>
    </View>
  );
}

export default function Dividendos() {
  const t = useTema();
  const d = useDatos();
  const [ancho, setAncho] = useState(0);
  const [ahora] = useState(() => hoy());
  const porAnio = useMemo(() => {
    const m = new Map<number, number>();
    for (const x of d.dividendos) { const y = Number(x.fecha.slice(0, 4)); m.set(y, (m.get(y) ?? 0) + dividendoEur(x).liquido); }
    return [...m.entries()].sort((a, b) => a[0] - b[0]);
  }, [d.dividendos]);
  const prevision = useMemo(() => previsionDividendos(d.dividendos, d.operaciones, d.calc.posiciones, ahora), [d.dividendos, d.operaciones, d.calc.posiciones, ahora]);
  const porMes = Array.from({ length: 12 }, (_, i) => prevision.reduce((s, p) => s + p.cobros.filter((c) => c.mes === i + 1).reduce((a, c) => a + c.importe, 0), 0));
  const totalPrev = prevision.reduce((s, p) => s + p.total, 0);
  const top = useMemo(() => {
    const m = new Map<number, number>();
    for (const x of d.dividendos) m.set(x.activo_id, (m.get(x.activo_id) ?? 0) + dividendoEur(x).liquido);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
  }, [d.dividendos]);

  return (
    <Pantalla cargando={d.cargando} onRefrescar={d.refrescar}>
      <Tarjeta titulo={`Por confirmar (${d.pendientes.length})`}>
        {d.pendientes.length ? <>
          <T tam={13} suave>La app detecta cada noche los dividendos de tus posiciones. Indica lo que te ha llegado a la cuenta: la diferencia con el bruto es la retención (y la comisión, si la hay).</T>
          {d.pendientes.map((p) => <Pendiente key={p.id} p={p} />)}
        </> : <T tam={13} suave>No hay cobros pendientes. Cuando una de tus posiciones pague dividendo aparecerá aquí para que confirmes lo recibido.</T>}
      </Tarjeta>

      <Tarjeta titulo="Cobrado por año (líquido)">
        <View onLayout={(e) => setAncho(e.nativeEvent.layout.width)}>
          {porAnio.length ? <GraficoBarras ancho={ancho} alto={140} valores={porAnio.map(([, v]) => v)} categorias={porAnio.map(([y]) => `'${String(y).slice(2)}`)}
            etiquetas={[String(porAnio[0][0]), String(porAnio.at(-1)![0])]} /> : null}
        </View>
        {[...porAnio].reverse().map(([y, v]) => <Fila key={y} izq={String(y)} der={eur(v, true)} />)}
      </Tarjeta>

      <Tarjeta titulo="Previsión próximos 12 meses">
        <T tam={24} peso="700">{eur(totalPrev)}</T>
        {totalPrev > 0 ? <GraficoBarras ancho={ancho} alto={120} valores={porMes} etiquetas={['ene', 'dic']} categorias={['e', 'f', 'm', 'a', 'm', 'j', 'j', 'a', 's', 'o', 'n', 'd']} /> : null}
        {prevision.map((p) => (
          <Fila key={`${p.activo.id}-${p.titular_id}`} izq={p.activo.nombre} sub={p.cobros.map((c) => MESES[c.mes - 1]).join(', ')} der={eur(p.total, true)} />
        ))}
        <T tam={12} suave>Repite lo cobrado por título en los últimos 12 meses con los títulos que tienes hoy. Tus fondos de acumulación no reparten: reinvierten dentro.</T>
      </Tarjeta>

      {top.length ? (
        <Tarjeta titulo="Los que más han pagado">
          {top.map(([id, v]) => <Fila key={id} izq={d.mapaActivos.get(id)?.nombre ?? '?'} der={eur(v, true)} />)}
          <T tam={12} suave>Líquido acumulado desde el principio, en euros.</T>
        </Tarjeta>
      ) : null}
      <T tam={11} color={t.suave}>Dividendos en otra moneda pasados a euros al cambio del día de cobro.</T>
    </Pantalla>
  );
}
