import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Line, Polyline } from 'react-native-svg';
import { T, Tarjeta, useTema } from './ui';
import { supabase } from '../lib/supabase';

interface Mercado {
  simbolo: string; nombre: string; detalle: string | null; orden: number; decimales: number;
  precio: number | null; anterior: number | null; hora: string | null; moneda: string | null;
  serie: number[] | null; actualizado: string | null; apertura?: string | null; cierre?: string | null;
}

/** Para que el gesto de refrescar de Resumen tambien actualice los mercados. */
const oyentes = new Set<() => void>();
export const avisarMercados = () => oyentes.forEach((f) => f());

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
const num = (v: number, dec: number) => v.toLocaleString('es-ES', { minimumFractionDigits: dec, maximumFractionDigits: dec });

/** Hora de la cotización: solo la hora si es de hoy; si no, el día.
 *  Abierto = estamos dentro de la sesión oficial (Yahoo) y la cotización es de esa sesión (descarta festivos).
 *  Yahoo da algunos índices con retraso (IBEX ~25 min), así que la antigüedad de la cotización no sirve. */
function cuando(m: Mercado, ahora: number) {
  if (!m.hora) return { texto: '—', vivo: false };
  const d = new Date(m.hora);
  const hoy = new Date(ahora).toDateString() === d.toDateString();
  const hh = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  const ini = m.apertura ? Date.parse(m.apertura) : NaN, fin = m.cierre ? Date.parse(m.cierre) : NaN;
  const vivo = Number.isFinite(ini) && Number.isFinite(fin)
    ? ahora >= ini && ahora < fin && d.getTime() >= ini
    : ahora - d.getTime() < 20 * 60 * 1000;
  return { texto: hoy ? hh : `${d.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' })} ${hh}`, vivo };
}

function Minigrafico({ serie, anterior, color, ancho = 70, alto = 30 }: { serie: number[]; anterior: number | null; color: string; ancho?: number; alto?: number }) {
  const t = useTema();
  if (serie.length < 2) return <View style={{ width: ancho, height: alto }} />;
  const vals = anterior != null ? [...serie, anterior] : serie;
  const min = Math.min(...vals), max = Math.max(...vals), rango = max - min || 1;
  const y = (v: number) => 2 + (alto - 4) * (1 - (v - min) / rango);
  const pts = serie.map((v, i) => `${(i / (serie.length - 1)) * ancho},${y(v)}`).join(' ');
  return (
    <Svg width={ancho} height={alto}>
      {anterior != null ? <Line x1={0} x2={ancho} y1={y(anterior)} y2={y(anterior)} stroke={t.suave} strokeWidth={1} strokeDasharray="2 3" opacity={0.6} /> : null}
      <Polyline points={pts} fill="none" stroke={color} strokeWidth={1.6} strokeLinejoin="round" />
    </Svg>
  );
}

/** Termómetro de mercados (estilo "más vistos"): se refresca cada minuto mientras la pantalla está a la vista. */
export function PanelMercados() {
  const t = useTema();
  const [filas, setFilas] = useState<Mercado[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [ahora, setAhora] = useState(() => Date.now());

  const leer = useCallback(async () => {
    const { data, error: e } = await supabase.from('mercados').select('*').order('orden');
    if (e) setError(e.message);
    else { setError(null); setFilas((data ?? []) as Mercado[]); }
    setAhora(Date.now());
  }, []);

  /** Pide cotizaciones nuevas al servidor (Yahoo vía pg_net) y las recoge en cuanto llegan. */
  const actualizar = useCallback(async () => {
    const { data: n } = await supabase.rpc('pedir_mercados');
    if (n) {
      for (let i = 0; i < 5; i++) {
        await espera(i === 0 ? 2500 : 2000);
        const { data: pend } = await supabase.rpc('guardar_mercados');
        if (!pend) break;
      }
    } else {
      await supabase.rpc('guardar_mercados');
    }
    await leer();
  }, [leer]);

  useEffect(() => {
    supabase.from('mercados').select('*').order('orden').then(({ data, error: e }) => {
      if (e) setError(e.message); else setFilas((data ?? []) as Mercado[]);
    });
  }, []);

  useEffect(() => { oyentes.add(actualizar); return () => { oyentes.delete(actualizar); }; }, [actualizar]);

  // Mientras la pantalla está abierta: refresco cada minuto.
  useFocusEffect(useCallback(() => {
    actualizar();
    const id = setInterval(actualizar, 60_000);
    return () => clearInterval(id);
  }, [actualizar]));

  return (
      <Tarjeta titulo="Mercados">
        {error ? <T color={t.mal}>{error}</T> : null}
        {filas.map((m, k) => {
          const dif = m.precio != null && m.anterior != null ? m.precio - m.anterior : null;
          const pc = dif != null && m.anterior ? dif / m.anterior : null;
          const color = dif == null || dif === 0 ? t.suave : dif > 0 ? t.bien : t.mal;
          const h = cuando(m, ahora);
          return (
            <View key={m.simbolo} style={[est.fila, k > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.borde }]}>
              <View style={{ flex: 1, gap: 2 }}>
                <T peso="600">{m.nombre}</T>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                  <View style={[est.punto, { backgroundColor: h.vivo ? t.bien : t.suave, opacity: h.vivo ? 1 : 0.5 }]} />
                  <T tam={12} suave>{h.vivo ? h.texto : `Cerrado · ${h.texto}`}{m.detalle ? ` · ${m.detalle}` : ''}</T>
                </View>
              </View>
              <Minigrafico serie={m.serie ?? []} anterior={m.anterior} color={color} />
              <View style={{ minWidth: 104, alignItems: 'flex-end', gap: 2 }}>
                <T peso="700">{m.precio == null ? '—' : num(m.precio, m.decimales)}</T>
                {dif == null ? <T tam={12} suave>—</T> : (
                  <View style={[est.cambio, { backgroundColor: color + '22' }]}>
                    <T tam={12} peso="600" color={color}>{`${dif > 0 ? '+' : ''}${num(dif, m.decimales)} (${pc! > 0 ? '+' : ''}${num(pc! * 100, 2)}%)`}</T>
                  </View>
                )}
              </View>
            </View>
          );
        })}
        <T tam={12} suave>Cambio respecto al cierre anterior. Precios de Yahoo Finance (pueden ir con algo de retraso); se actualizan cada minuto mientras estás en Resumen. Los futuros cotizan casi 24 h, así que de noche anticipan la apertura.</T>
      </Tarjeta>
  );
}

const est = StyleSheet.create({
  fila: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  punto: { width: 6, height: 6, borderRadius: 3 },
  cambio: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
});
