import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Alert } from '../../lib/aviso';
import { Boton, Campo, Chips, Fila, Pantalla, T, Tarjeta, useTema } from '../../components/ui';
import { cantidadEn } from '../../lib/fifo';
import { useDatos } from '../../lib/datos';
import { CampoFecha } from '../../components/calendario';
import { eur, fechaCorta, hoy, leerNumero, num } from '../../lib/formato';
import { supabase } from '../../lib/supabase';
import { GANANCIAL, NOMBRE_RAZON, PATAS, type Activo, type Dividendo, type Operacion, type Pata, type Razon } from '../../lib/tipos';

type Tipo = 'compra' | 'venta' | 'traspaso' | 'split' | 'dividendo' | 'activo';
const TIPOS: { valor: Tipo; texto: string }[] = [
  { valor: 'compra', texto: 'Compra' }, { valor: 'venta', texto: 'Venta' }, { valor: 'traspaso', texto: 'Traspaso' },
  { valor: 'split', texto: 'Split' }, { valor: 'dividendo', texto: 'Dividendo' }, { valor: 'activo', texto: 'Nuevo activo' },
];
const uuid = () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
  const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
});

function Selector({ etiqueta, activos, valor, onCambio }: { etiqueta: string; activos: Activo[]; valor: number | null; onCambio: (id: number) => void }) {
  const t = useTema();
  const [busca, setBusca] = useState('');
  const sel = activos.find((a) => a.id === valor);
  const lista = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const base = q ? activos.filter((a) => a.nombre.toLowerCase().includes(q) || (a.isin ?? '').toLowerCase().includes(q)) : activos.filter((a) => a.vigente);
    return base.slice(0, 8);
  }, [busca, activos]);
  return (
    <View style={{ gap: 6 }}>
      <T tam={13} suave>{etiqueta}{sel ? `: ${sel.nombre}` : ''}</T>
      <Campo etiqueta="" placeholder="Buscar por nombre o ISIN (vacío = vigentes)" value={busca} onChangeText={setBusca} />
      {lista.map((a) => (
        <Pressable key={a.id} onPress={() => { onCambio(a.id); setBusca(''); }}
          style={{ paddingVertical: 6, paddingHorizontal: 8, borderRadius: 8, backgroundColor: a.id === valor ? t.chip : 'transparent' }}>
          <T tam={14} peso={a.id === valor ? '600' : '400'}>{a.nombre}</T>
        </Pressable>
      ))}
    </View>
  );
}

export default function Operar() {
  const t = useTema();
  const d = useDatos();
  const [tipo, setTipo] = useState<Tipo>('compra');
  const [activo, setActivo] = useState<number | null>(null);
  const [destino, setDestino] = useState<number | null>(null);
  const [titular, setTitular] = useState<number>(GANANCIAL);
  const [plataforma, setPlataforma] = useState<number | null>(null);
  const [cuenta, setCuenta] = useState<number | null>(null);
  const [fecha, setFecha] = useState(hoy());
  const [fecha2, setFecha2] = useState(hoy());
  const [cantidad, setCantidad] = useState('');
  const [cantidad2, setCantidad2] = useState('');
  const [precio, setPrecio] = useState('');
  const [precio2, setPrecio2] = useState('');
  const [importe, setImporte] = useState('');
  const [importe2, setImporte2] = useState('');
  const [gastos, setGastos] = useState('');
  const [retencion, setRetencion] = useState('');
  const [moneda, setMoneda] = useState('EUR');
  const [cambio, setCambio] = useState('');
  const [ratio, setRatio] = useState('');
  const [nuevo, setNuevo] = useState({ nombre: '', isin: '', simbolo: '', tipo: 'fondo', pata: null as Pata | null, sistema: false, traspasable: false });
  const [guardando, setGuardando] = useState(false);
  const [editOp, setEditOp] = useState<Operacion | null>(null);
  const [editDiv, setEditDiv] = useState<Dividendo | null>(null);
  const [razon, setRazon] = useState<Razon | null>(null);
  const [notas, setNotas] = useState('');

  const n = (s: string) => leerNumero(s);
  const q = n(cantidad), p = n(precio), g = n(gastos) || 0, tc = moneda === 'EUR' ? 1 : n(cambio);
  const importeAuto = q > 0 && p > 0 && tc > 0 ? (q * p) / tc + (tipo === 'compra' ? g : -g) : NaN;
  const importeFinal = importe ? n(importe) : importeAuto;
  const tenido = (activo ? cantidadEn(d.operaciones, activo, titular, fecha) : 0)
    + (editOp && editOp.tipo === 'venta' && editOp.activo_id === activo && editOp.titular_id === titular && editOp.fecha <= fecha ? editOp.cantidad : 0);
  const s2 = (v: number) => (v ? String(v).replace('.', ',') : '');
  const fechaOk = /^\d{4}-\d{2}-\d{2}$/.test(fecha);

  function cancelarEdicion() { setEditOp(null); setEditDiv(null); limpiar(); }

  function editarOperacion(o: Operacion) {
    if (o.motivo !== 'normal') return Alert.alert('No editable', 'Los traspasos y splits tienen dos partes enlazadas: bórralo (mantén pulsado) y vuelve a crearlo.');
    setEditDiv(null); setEditOp(o); setTipo(o.tipo); setActivo(o.activo_id); setTitular(o.titular_id); setPlataforma(o.plataforma_id); setCuenta(o.cuenta_id);
    setFecha(o.fecha); setCantidad(s2(o.cantidad)); setPrecio(o.precio_calculado ? '' : s2(o.precio)); setImporte(s2(o.importe_eur)); setGastos(s2(o.gastos_eur));
    setMoneda(o.moneda || 'EUR'); setCambio(o.moneda && o.moneda !== 'EUR' ? s2(o.tipo_cambio) : '');
    setRazon(o.razon ?? null); setNotas(o.notas ?? '');
  }
  function editarDividendo(x: Dividendo) {
    setEditOp(null); setEditDiv(x); setTipo('dividendo'); setActivo(x.activo_id); setTitular(x.titular_id); setFecha(x.fecha);
    setImporte(s2(x.bruto)); setRetencion(s2(x.retencion)); setGastos(s2(x.gastos)); setMoneda(x.moneda || 'EUR');
  }

  function limpiar() {
    setCantidad(''); setCantidad2(''); setPrecio(''); setPrecio2(''); setImporte(''); setImporte2(''); setGastos(''); setRetencion(''); setRatio(''); setCambio(''); setRazon(null); setNotas('');
  }

  async function guardar(fn: () => Promise<{ error: any } | void>, texto: string) {
    setGuardando(true);
    try {
      const r = await fn();
      if (r && r.error) throw r.error;
      limpiar(); setEditOp(null); setEditDiv(null);
      await d.recargar();
      Alert.alert('Guardado', texto);
    } catch (e: any) {
      Alert.alert('No se ha guardado', String(e?.message ?? e));
    } finally { setGuardando(false); }
  }

  function enviar() {
    if (tipo !== 'activo' && !fechaOk) return Alert.alert('Fecha', 'Usa el formato AAAA-MM-DD.');
    if (tipo === 'compra' || tipo === 'venta') {
      if (!activo || !(q > 0) || !(importeFinal > 0)) return Alert.alert('Faltan datos', 'Activo, cantidad y precio o importe.');
      if (d.cuentas.length && !cuenta) return Alert.alert('Falta la cuenta', 'Elige en qué cuenta se ha hecho.');
      if (tipo === 'venta' && q > tenido + 1e-6) return Alert.alert('Cantidad', `Solo tienes ${num(tenido)} títulos en esa fecha.`);
      const fila = {
        fecha, activo_id: activo, titular_id: titular, plataforma_id: plataforma, cuenta_id: cuenta, cuenta_estimada: false, tipo, cantidad: q,
        precio: p > 0 ? p : importeFinal / q, precio_calculado: !(p > 0), moneda, tipo_cambio: tc > 0 ? tc : 1,
        importe_eur: Math.round(importeFinal * 100) / 100, gastos_eur: g, motivo: 'normal', razon: razon ?? (tipo === 'compra' ? 'dca' : null), notas: notas.trim() || null,
      };
      if (editOp) return guardar(async () => supabase.from('operaciones').update(fila).eq('id', editOp.id), 'Operación modificada.');
      return guardar(async () => supabase.from('operaciones').insert(fila), `${tipo === 'compra' ? 'Compra' : 'Venta'} registrada.`);
    }
    if (tipo === 'traspaso') {
      const q2 = n(cantidad2), p2 = n(precio2);
      const i1 = importe ? n(importe) : q * p;
      const i2 = importe2 ? n(importe2) : q2 > 0 && p2 > 0 ? q2 * p2 : i1;
      if (!activo || !destino || !(q > 0) || !(q2 > 0) || !(i1 > 0)) return Alert.alert('Faltan datos', 'Origen, destino, participaciones y precio o importe.');
      if (q > tenido + 1e-6) return Alert.alert('Cantidad', `Solo tienes ${num(tenido)} participaciones del origen.`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha2) || fecha2 < fecha) return Alert.alert('Fecha', 'La fecha de compra debe ser igual o posterior a la de venta.');
      const id = uuid();
      const base = { titular_id: titular, plataforma_id: plataforma, cuenta_id: cuenta, es_traspaso: true, traspaso_id: id, motivo: 'traspaso', razon, notas: notas.trim() || null };
      return guardar(async () => supabase.from('operaciones').insert([
        { ...base, fecha, activo_id: activo, tipo: 'venta', cantidad: q, precio: p > 0 ? p : i1 / q, precio_calculado: !(p > 0), importe_eur: Math.round(i1 * 100) / 100 },
        { ...base, fecha: fecha2, activo_id: destino, tipo: 'compra', cantidad: q2, precio: p2 > 0 ? p2 : i2 / q2, precio_calculado: !(p2 > 0), importe_eur: Math.round(i2 * 100) / 100 },
      ]), 'Traspaso registrado. El destino hereda el coste y las fechas del origen.');
    }
    if (tipo === 'split') {
      const r = n(ratio);
      if (!activo || !(r > 0) || r === 1) return Alert.alert('Faltan datos', 'Activo y ratio (10 = split 10 por 1; 0,1 = contrasplit 1 por 10).');
      if (!(tenido > 0)) return Alert.alert('Sin títulos', 'No tienes títulos de ese activo y titular en esa fecha.');
      const id = uuid(); const motivo = r > 1 ? 'split' : 'contrasplit';
      const base = { fecha, activo_id: activo, titular_id: titular, traspaso_id: id, motivo, precio: 0, importe_eur: 0, notas: `${motivo} ratio ${r}` };
      return guardar(async () => supabase.from('operaciones').insert([
        { ...base, tipo: 'venta', cantidad: tenido }, { ...base, tipo: 'compra', cantidad: tenido * r },
      ]), `${num(tenido)} títulos pasan a ${num(tenido * r)}. Coste y fechas se conservan.`);
    }
    if (tipo === 'dividendo') {
      const b = n(importe), ret = n(retencion) || 0;
      if (!activo || !(b > 0)) return Alert.alert('Faltan datos', 'Activo e importe bruto.');
      const fila = { fecha, activo_id: activo, titular_id: titular, bruto: b, retencion: ret, gastos: g, liquido: b - ret - g, moneda };
      if (editDiv) return guardar(async () => supabase.from('dividendos').update(fila).eq('id', editDiv.id), 'Dividendo modificado.');
      return guardar(async () => supabase.from('dividendos').insert(fila), 'Dividendo registrado.');
    }
    if (tipo === 'activo') {
      if (!nuevo.nombre.trim()) return Alert.alert('Falta el nombre');
      return guardar(async () => supabase.from('activos').insert({
        nombre: nuevo.nombre.trim(), isin: nuevo.isin.trim() || null, simbolo_precio: nuevo.simbolo.trim() || null,
        fuente_precio: nuevo.simbolo.trim() ? 'yahoo' : 'manual', tipo: nuevo.tipo, pata: nuevo.pata,
        en_sistema: nuevo.sistema, traspasable: nuevo.traspasable, vigente: true,
      }), 'Activo creado. Ya puedes registrar operaciones con él.');
    }
  }

  async function borrar(id: number, traspaso: string | null) {
    Alert.alert('Borrar operación', traspaso ? 'Se borrarán las dos partes del traspaso o split.' : '¿Seguro?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Borrar', style: 'destructive', onPress: () => guardar(async () =>
          traspaso ? supabase.from('operaciones').delete().eq('traspaso_id', traspaso) : supabase.from('operaciones').delete().eq('id', id), 'Operación borrada.') },
    ]);
  }

  const activos = d.activos;
  const recientes = [...d.operaciones].sort((a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : b.id - a.id)).slice(0, 25);
  const ultDivs = [...d.dividendos].sort((a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : b.id - a.id)).slice(0, 15);
  function borrarDividendo(id: number) {
    Alert.alert('Borrar dividendo', '¿Seguro?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Borrar', style: 'destructive', onPress: () => guardar(async () => supabase.from('dividendos').delete().eq('id', id), 'Dividendo borrado.') },
    ]);
  }
  const editando = editOp || editDiv;
  // Solo titulares con alguna operacion (si no hay ninguna todavia, todos)
  const conOps = d.titulares.filter((x) => d.operaciones.some((o) => o.titular_id === x.id));
  const titulares = (conOps.length ? conOps : d.titulares).map((x) => ({ valor: x.id, texto: x.id === GANANCIAL ? x.nombre : `${x.nombre} (privativo)` }));
  // Cuentas activas, las usadas mas recientemente primero
  const ultimoUso = new Map<number, string>();
  for (const o of d.operaciones) if (o.cuenta_id && (ultimoUso.get(o.cuenta_id) ?? '') < o.fecha) ultimoUso.set(o.cuenta_id, o.fecha);
  const cuentas = d.cuentas.filter((c) => c.activa)
    .sort((a, b) => (ultimoUso.get(b.id) ?? '').localeCompare(ultimoUso.get(a.id) ?? '') || a.nombre.localeCompare(b.nombre));
  function elegirCuenta(id: number) {
    const c = d.cuentas.find((x) => x.id === id);
    setCuenta(id);
    if (c) { setPlataforma(c.plataforma_id); setTitular(c.origen_defecto); }
  }
  const nombreCuenta = (id: number | null) => d.cuentas.find((c) => c.id === id)?.nombre;

  return (
    <Pantalla cargando={d.cargando || guardando}>
      {editando ? (
        <Tarjeta estilo={{ borderColor: t.acento, borderWidth: 1 }}>
          <T peso="600">Editando {editOp ? `${editOp.tipo} del ${fechaCorta(editOp.fecha)}` : `dividendo del ${fechaCorta(editDiv!.fecha)}`}</T>
          <Boton texto="Cancelar edición" secundario onPress={cancelarEdicion} />
        </Tarjeta>
      ) : <Chips opciones={TIPOS} valor={tipo} onCambio={(v) => { setTipo(v); limpiar(); }} />}

      {tipo === 'activo' ? (
        <Tarjeta titulo="Nuevo activo">
          <Campo etiqueta="Nombre" value={nuevo.nombre} onChangeText={(v) => setNuevo({ ...nuevo, nombre: v })} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Campo etiqueta="ISIN" value={nuevo.isin} onChangeText={(v) => setNuevo({ ...nuevo, isin: v })} autoCapitalize="characters" />
            <Campo etiqueta="Símbolo Yahoo" value={nuevo.simbolo} onChangeText={(v) => setNuevo({ ...nuevo, simbolo: v })} autoCapitalize="characters" />
          </View>
          <Chips opciones={['fondo', 'etf', 'etc', 'accion', 'plan_pensiones', 'cripto', 'crowdfunding', 'otro'].map((x) => ({ valor: x, texto: x }))}
            valor={nuevo.tipo} onCambio={(v) => setNuevo({ ...nuevo, tipo: v, traspasable: v === 'fondo' || v === 'plan_pensiones' })} />
          <T tam={13} suave>Pata del sistema</T>
          <Chips opciones={[{ valor: 'ninguna', texto: 'Ninguna' }, ...PATAS.map((x) => ({ valor: x, texto: x }))]} valor={nuevo.pata ?? 'ninguna'}
            onCambio={(v) => setNuevo({ ...nuevo, pata: v === 'ninguna' ? null : (v as Pata), sistema: v !== 'ninguna' })} />
          <T tam={13} suave>{nuevo.traspasable ? 'Traspasable (fondo)' : 'No traspasable'} · {nuevo.sistema ? 'cuenta en el sistema' : 'fuera del sistema'}</T>
          <Boton texto="Crear activo" onPress={enviar} deshabilitado={guardando} />
        </Tarjeta>
      ) : (
        <Tarjeta titulo={TIPOS.find((x) => x.valor === tipo)?.texto}>
          <Selector etiqueta={tipo === 'traspaso' ? 'Fondo de origen' : 'Activo'} activos={activos} valor={activo} onCambio={setActivo} />
          {tipo !== 'split' && tipo !== 'dividendo' ? <>
            <T tam={13} suave>Cuenta</T>
            <Chips opciones={cuentas.map((c) => ({ valor: c.id, texto: c.nombre }))} valor={cuenta} onCambio={elegirCuenta} />
          </> : null}
          <T tam={13} suave>Origen del dinero</T>
          <Chips opciones={titulares} valor={titular} onCambio={setTitular} />
          <CampoFecha etiqueta={tipo === 'traspaso' ? 'Fecha de venta' : 'Fecha'} valor={fecha} onCambio={setFecha} />
          {activo && tipo !== 'compra' && tipo !== 'dividendo' ? <T tam={13} suave>Títulos en esa fecha: {num(tenido)}</T> : null}

          {tipo === 'compra' || tipo === 'venta' ? <>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Campo etiqueta="Cantidad" value={cantidad} onChangeText={setCantidad} keyboardType="decimal-pad" />
              <Campo etiqueta={`Precio (${moneda})`} value={precio} onChangeText={setPrecio} keyboardType="decimal-pad" />
            </View>
            <Chips opciones={['EUR', 'USD', 'GBP', 'CHF', 'DKK'].map((x) => ({ valor: x, texto: x }))} valor={moneda} onCambio={setMoneda} />
            {moneda !== 'EUR' ? <Campo etiqueta={`Cambio (${moneda} por 1 EUR)`} value={cambio} onChangeText={setCambio} keyboardType="decimal-pad" /> : null}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Campo etiqueta="Gastos (€)" value={gastos} onChangeText={setGastos} keyboardType="decimal-pad" />
              <Campo etiqueta="Importe líquido (€)" value={importe} onChangeText={setImporte} keyboardType="decimal-pad"
                placeholder={Number.isFinite(importeAuto) ? importeAuto.toFixed(2) : ''} />
            </View>
            <T tam={12} suave>Si dejas el importe vacío se calcula: cantidad × precio ÷ cambio {tipo === 'compra' ? '+' : '−'} gastos.</T>
          </> : null}

          {tipo === 'traspaso' ? <>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Campo etiqueta="Participaciones que salen" value={cantidad} onChangeText={setCantidad} keyboardType="decimal-pad" />
              <Campo etiqueta="Precio por participación (€)" value={precio} onChangeText={setPrecio} keyboardType="decimal-pad" />
            </View>
            <Campo etiqueta="Importe (€)" value={importe} onChangeText={setImporte} keyboardType="decimal-pad"
              placeholder={q > 0 && p > 0 ? (q * p).toFixed(2) : ''} />
            <Selector etiqueta="Fondo de destino" activos={activos.filter((a) => a.traspasable)} valor={destino} onCambio={setDestino} />
            <CampoFecha etiqueta="Fecha de compra en destino" valor={fecha2} onCambio={setFecha2} />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Campo etiqueta="Participaciones que entran" value={cantidad2} onChangeText={setCantidad2} keyboardType="decimal-pad" />
              <Campo etiqueta="Precio por participación (€)" value={precio2} onChangeText={setPrecio2} keyboardType="decimal-pad" />
            </View>
            <Campo etiqueta="Importe en destino (€)" value={importe2} onChangeText={setImporte2} keyboardType="decimal-pad"
              placeholder={n(cantidad2) > 0 && n(precio2) > 0 ? (n(cantidad2) * n(precio2)).toFixed(2) : importe || (q > 0 && p > 0 ? (q * p).toFixed(2) : '')} />
            <T tam={12} suave>Si dejas un importe vacío se calcula como participaciones × precio. El coste fiscal lo hereda el destino igualmente.</T>
          </> : null}

          {tipo === 'split' ? <>
            <Campo etiqueta="Ratio (10 = split 10×1; 0,1 = contrasplit 1×10)" value={ratio} onChangeText={setRatio} keyboardType="decimal-pad" />
            {n(ratio) > 0 && tenido > 0 ? <T tam={13}>{num(tenido)} títulos pasarán a {num(tenido * n(ratio))}.</T> : null}
            <T tam={12} suave>Si el broker paga en dinero las fracciones de un contrasplit, regístralo además como una venta normal.</T>
          </> : null}

          {tipo === 'dividendo' ? <>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Campo etiqueta="Bruto" value={importe} onChangeText={setImporte} keyboardType="decimal-pad" />
              <Campo etiqueta="Retención" value={retencion} onChangeText={setRetencion} keyboardType="decimal-pad" />
              <Campo etiqueta="Gastos" value={gastos} onChangeText={setGastos} keyboardType="decimal-pad" />
            </View>
            <Chips opciones={['EUR', 'USD', 'GBP', 'CHF', 'DKK'].map((x) => ({ valor: x, texto: x }))} valor={moneda} onCambio={setMoneda} />
          </> : null}

          {tipo === 'compra' || tipo === 'venta' || tipo === 'traspaso' ? <>
            <T tam={13} suave>¿Por qué? (diario de decisiones){tipo === 'compra' && !razon ? ' · si no eliges, una compra cuenta como DCA' : ''}</T>
            <Chips opciones={(Object.keys(NOMBRE_RAZON) as Razon[]).map((x) => ({ valor: x, texto: NOMBRE_RAZON[x] }))} valor={razon} onCambio={setRazon} />
            <Campo etiqueta="Nota (opcional)" value={notas} onChangeText={setNotas} placeholder="Qué te llevó a hacerla" multiline />
          </> : null}

          <Boton texto={guardando ? 'Guardando…' : editando ? 'Guardar cambios' : 'Guardar'} onPress={enviar} deshabilitado={guardando} />
        </Tarjeta>
      )}

      <Tarjeta titulo="Últimas operaciones">
        <T tam={12} suave>Toca para modificar · mantén pulsado para borrar.</T>
        {recientes.map((o) => (
          <Pressable key={o.id} onPress={() => editarOperacion(o)} onLongPress={() => borrar(o.id, o.traspaso_id)}
            style={{ opacity: editOp?.id === o.id ? 0.5 : 1 }}>
            <Fila izq={d.mapaActivos.get(o.activo_id)?.nombre ?? '?'}
              sub={`${fechaCorta(o.fecha)} · ${o.tipo}${o.motivo !== 'normal' ? ` (${o.motivo})` : ''} · ${d.fTit(o.activo_id, o.cantidad)} tít. · ${nombreCuenta(o.cuenta_id) ?? 'sin cuenta'}${o.cuenta_estimada ? ' (estimada)' : ''} · ${d.titulares.find((x) => x.id === o.titular_id)?.nombre}`}
              der={eur(o.importe_eur)} colorDer={o.tipo === 'compra' ? t.texto : t.bien} />
          </Pressable>
        ))}
      </Tarjeta>

      <Tarjeta titulo="Últimos dividendos">
        <T tam={12} suave>Toca para modificar · mantén pulsado para borrar.</T>
        {ultDivs.map((x) => (
          <Pressable key={x.id} onPress={() => editarDividendo(x)} onLongPress={() => borrarDividendo(x.id)}
            style={{ opacity: editDiv?.id === x.id ? 0.5 : 1 }}>
            <Fila izq={d.mapaActivos.get(x.activo_id)?.nombre ?? '?'}
              sub={`${fechaCorta(x.fecha)} · ${d.titulares.find((y) => y.id === x.titular_id)?.nombre} · retención ${num(x.retencion, 2)}`}
              der={`${num(x.bruto, 2)} ${x.moneda}`} />
          </Pressable>
        ))}
      </Tarjeta>
    </Pantalla>
  );
}
