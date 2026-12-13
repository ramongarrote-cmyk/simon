import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useDatos } from '../lib/datos';
import { eur, fechaCorta, tapar } from '../lib/formato';
import { supabase } from '../lib/supabase';
import { COLOR_PATA, useTema } from './ui';

interface Fila { activo_id: number; titular_id: number | null; cantidad: number | null; valor: number; en_transito: boolean }
const cache = new Map<string, Fila[]>();

/** Tarjeta flotante y compacta (dos columnas) con las posiciones abiertas en una fecha. alto: espacio disponible. */
export function PosicionesEn({ fecha, onCerrar, alto }: { fecha: string; onCerrar: () => void; alto: number }) {
  const t = useTema();
  const d = useDatos();
  const [res, setRes] = useState<{ fecha: string; filas: Fila[] | null; error?: string }>({ fecha, filas: cache.get(fecha) ?? null });

  useEffect(() => {
    if (cache.has(fecha)) return;
    let vivo = true;
    // Al deslizar el dedo la fecha cambia muy rapido: solo se consulta cuando se para un momento
    const id = setTimeout(() => supabase.rpc('posiciones_en', { dia: fecha }).then(({ data, error }) => {
      if (!vivo) return;
      if (error) { setRes({ fecha, filas: [], error: error.message }); return; }
      const filas = ((data ?? []) as Fila[]).map((f) => ({ ...f, valor: Number(f.valor) })).sort((a, b) => b.valor - a.valor);
      cache.set(fecha, filas);
      setRes({ fecha, filas });
    }), 250);
    return () => { vivo = false; clearTimeout(id); };
  }, [fecha]);

  const filas = res.fecha === fecha ? res.filas : cache.get(fecha) ?? null;
  const total = (filas ?? []).reduce((s, f) => s + f.valor, 0);
  // Cabe lo que quepa en el alto disponible, en dos columnas; el resto se resume en una linea
  const FILA = 16;
  const caben = Math.max(2, Math.floor((alto - 44) / FILA) * 2);
  const vistas = filas && filas.length > caben ? filas.slice(0, caben - 2) : filas ?? [];
  const resto = filas ? filas.slice(vistas.length) : [];
  const k = (v: number) => tapar(Math.abs(v) >= 1000 ? `${(v / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1 })}k` : Math.round(v).toLocaleString('es-ES'));

  return (
    <View style={[est.caja, { borderColor: t.borde, backgroundColor: t.tarjeta, maxHeight: alto }]}>
      <View style={est.cabecera}>
        <Text style={{ color: t.texto, fontSize: 12, fontWeight: '700', flex: 1 }} numberOfLines={1}>
          {`${fechaCorta(fecha)} · ${filas ? `${filas.length} pos. · ${eur(total)}` : '…'}`}
        </Text>
        <Pressable onPress={onCerrar} hitSlop={12}><Text style={{ color: t.suave, fontSize: 15 }}>✕</Text></Pressable>
      </View>
      {filas == null ? <ActivityIndicator color={t.acento} size="small" /> : null}
      {res.error && res.fecha === fecha ? <Text style={{ color: t.mal, fontSize: 11 }}>{res.error}</Text> : null}
      <View style={est.rejilla}>
        {vistas.map((f, i) => {
          const a = d.mapaActivos.get(f.activo_id);
          const color = a?.en_sistema && a.pata ? COLOR_PATA[a.pata] : t.suave;
          return (
            <Pressable key={i} disabled={f.en_transito || f.titular_id == null} style={est.celda}
              onPress={() => router.push(`/posicion/${f.activo_id}-${f.titular_id}`)}>
              <View style={[est.punto, { backgroundColor: color }]} />
              <Text style={{ color: t.texto, fontSize: 11, flex: 1 }} numberOfLines={1}>{f.en_transito ? `→ ${a?.nombre ?? '?'}` : a?.nombre ?? `#${f.activo_id}`}</Text>
              <Text style={{ color: t.suave, fontSize: 11, fontVariant: ['tabular-nums'] }}>{k(f.valor)}</Text>
            </Pressable>
          );
        })}
      </View>
      {resto.length ? <Text style={{ color: t.suave, fontSize: 11 }}>{`+ ${resto.length} más · ${eur(resto.reduce((s, f) => s + f.valor, 0))}`}</Text> : null}
      {filas && !filas.length ? <Text style={{ color: t.suave, fontSize: 11 }}>Sin posiciones abiertas.</Text> : null}
    </View>
  );
}

const est = StyleSheet.create({
  caja: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 6, gap: 3, overflow: 'hidden',
    shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 6 },
  cabecera: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rejilla: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 10 },
  celda: { width: '47%', flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: 4, height: 16 },
  punto: { width: 6, height: 6, borderRadius: 3 },
});
