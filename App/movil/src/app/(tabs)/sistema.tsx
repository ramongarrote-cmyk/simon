import { useState } from 'react';
import { View } from 'react-native';
import { Alert } from '../../lib/aviso';
import { Boton, Campo, COLOR_PATA, COLOR_PATA_TEXTO, Fila, GraficoPesos, Pantalla, T, Tarjeta, useTema } from '../../components/ui';
import { Divisas, Rebalanceo } from '../../components/rebalanceo';
import { instrumento, repartoDCA } from '../../lib/calculos';
import { useDatos } from '../../lib/datos';
import { eur, leerNumero, pct, signo, tapar } from '../../lib/formato';
import { supabase } from '../../lib/supabase';
import { GANANCIAL, NOMBRE_PATA, PATAS, type Pata } from '../../lib/tipos';

const milesEur = (v: number) => `${tapar(`${(v / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1 })}k`)} €`;

export default function Sistema() {
  const t = useTema();
  const d = useDatos();
  const { patas, total } = d.calc;
  const aport = d.config.aportacion ?? { importe_mensual: 4000, titular_id: GANANCIAL };
  const [importeTxt, setImporteTxt] = useState(String(aport.importe_mensual ?? 4000));
  const importe = leerNumero(importeTxt) || 0;
  const reparto = repartoDCA(patas, total, importe);
  const titularDCA = Number(aport.titular_id ?? GANANCIAL);
  const nombreTit = d.titulares.find((x) => x.id === titularDCA)?.nombre ?? '';
  const maxDesv = Math.max(...patas.map((p) => Math.abs(p.desviacion)));
  const [editando, setEditando] = useState(false);
  const [ancho, setAncho] = useState(0);
  const banda = new Map(d.objetivos.map((o) => [o.pata, o.banda == null ? null : Number(o.banda)]));
  const [obj, setObj] = useState<Record<Pata, string>>({ RV: '', ORO: '', RF: '', CASH: '' });
  const sumaObj = PATAS.reduce((s, k) => s + (leerNumero(obj[k]) || 0), 0);

  function editar() {
    setObj(Object.fromEntries(patas.map((p) => [p.pata, String(Math.round(p.objetivo * 1000) / 10).replace('.', ',')])) as Record<Pata, string>);
    setEditando(true);
  }
  async function guardarObjetivos() {
    if (Math.abs(sumaObj - 100) > 0.01) return Alert.alert('Objetivos', `Deben sumar 100 % (ahora ${sumaObj.toFixed(1)} %).`);
    for (const k of PATAS) {
      const { error } = await supabase.from('objetivos').update({ peso: (leerNumero(obj[k]) || 0) / 100 }).eq('pata', k);
      if (error) return Alert.alert('No se ha guardado', error.message);
    }
    setEditando(false);
    await d.recargar();
  }

  return (
    <Pantalla cargando={d.cargando} onRefrescar={d.refrescar}>
      <Tarjeta titulo="Pesos frente al objetivo">
        <T tam={24} peso="700">{eur(total)}</T>
        <View onLayout={(e) => setAncho(e.nativeEvent.layout.width)}>
          <GraficoPesos ancho={ancho} datos={patas.map((p) => ({
            clave: p.pata, nombre: p.pata === 'CASH' ? 'Liquidez' : NOMBRE_PATA[p.pata], color: COLOR_PATA[p.pata], peso: p.peso, objetivo: p.objetivo,
            banda: banda.get(p.pata) ?? null,
            lineas: [eur(p.valor), `obj. ${pct(p.objetivo)}`, `${signo(p.desviacion, (p.desviacion * 100).toFixed(1).replace('.', ','))} pt`,
              `${p.ajuste >= 0 ? '+' : '−'}${milesEur(Math.abs(p.ajuste))}`],
          }))} />
        </View>
        <T tam={12} suave>Línea discontinua: peso objetivo. Franja: banda de ±{((banda.get('RV') ?? 0.05) * 100).toLocaleString('es-ES')} puntos; si la barra sale de ella, la pata está fuera de banda. Última cifra: lo que falta (+) o sobra (−) para el objetivo.</T>
        <T tam={13} suave>Mayor desviación: {(maxDesv * 100).toFixed(1)} puntos. Rebalanceo {d.config.rebalanceo?.regla ?? 'anual'}
          {d.config.rebalanceo?.mes ? ` (mes ${d.config.rebalanceo.mes})` : ''}.</T>
        {editando ? <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {PATAS.map((k) => <Campo key={k} etiqueta={`${k} (%)`} value={obj[k]} keyboardType="decimal-pad"
              onChangeText={(v) => setObj({ ...obj, [k]: v })} />)}
          </View>
          <T tam={13} color={Math.abs(sumaObj - 100) > 0.01 ? t.mal : t.suave}>Suma: {sumaObj.toFixed(1).replace('.', ',')} %</T>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}><Boton texto="Cancelar" secundario onPress={() => setEditando(false)} /></View>
            <View style={{ flex: 1 }}><Boton texto="Guardar objetivos" onPress={guardarObjetivos} /></View>
          </View>
        </> : <Boton texto="Cambiar pesos objetivo" secundario onPress={editar} />}
      </Tarjeta>

      <Rebalanceo />

      <Tarjeta titulo="Dónde hacer el DCA">
        <Campo etiqueta="Importe a aportar (€)" value={importeTxt} onChangeText={setImporteTxt} keyboardType="decimal-pad" />
        <T tam={13} suave>Se aporta primero a las patas más infraponderadas, en la cuenta {nombreTit.toLowerCase()}.</T>
        {patas.filter((p) => reparto[p.pata] >= 1).sort((a, b) => reparto[b.pata] - reparto[a.pata]).map((p) => {
          const ins = instrumento(d.instrumentos, p.pata, titularDCA);
          const act = ins ? d.mapaActivos.get(ins.activo_id) : undefined;
          const otraCuenta = ins && ins.titular_id !== titularDCA;
          return (
            <Fila key={p.pata} izq={<T peso="600" color={COLOR_PATA_TEXTO[p.pata]}>{NOMBRE_PATA[p.pata]}</T>}
              sub={act ? `${act.nombre}${otraCuenta ? ' (no hay instrumento en esta cuenta)' : ''}` : 'Sin instrumento asignado'}
              der={eur(reparto[p.pata])} />
          );
        })}
        {importe <= 0 ? <T suave>Indica un importe.</T> : null}
      </Tarjeta>

      <Divisas />

      <Tarjeta titulo="Instrumentos por pata">
        {d.instrumentos.map((i) => (
          <Fila key={`${i.pata}${i.titular_id}`} izq={`${NOMBRE_PATA[i.pata]} · ${d.titulares.find((x) => x.id === i.titular_id)?.nombre}`}
            sub={d.mapaActivos.get(i.activo_id)?.nombre} der="" />
        ))}
      </Tarjeta>
    </Pantalla>
  );
}
