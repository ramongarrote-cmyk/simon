import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { hoy } from '../lib/formato';
import { T, useTema } from './ui';

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];
const SEMANA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const dos = (n: number) => String(n).padStart(2, '0');
const iso = (a: number, m: number, d: number) => `${a}-${dos(m + 1)}-${dos(d)}`;

/** Campo de fecha (AAAA-MM-DD): al pulsarlo abre un calendario mensual. No deja elegir dias posteriores a `max`. */
export function CampoFecha({ etiqueta, valor, onCambio, max = hoy() }: { etiqueta: string; valor: string; onCambio: (f: string) => void; max?: string }) {
  const t = useTema();
  const ok = /^\d{4}-\d{2}-\d{2}$/.test(valor);
  const base = ok ? valor : max;
  const [abierto, setAbierto] = useState(false);
  const [mes, setMes] = useState({ a: Number(base.slice(0, 4)), m: Number(base.slice(5, 7)) - 1 });
  const abrir = () => { setMes({ a: Number(base.slice(0, 4)), m: Number(base.slice(5, 7)) - 1 }); setAbierto(true); };
  const mover = (k: number) => setMes(({ a, m }) => { const x = a * 12 + m + k; return { a: Math.floor(x / 12), m: x % 12 }; });

  const d0 = new Date(Date.UTC(mes.a, mes.m, 1));
  const hueco = (d0.getUTCDay() + 6) % 7; // lunes primero
  const nDias = new Date(Date.UTC(mes.a, mes.m + 1, 0)).getUTCDate();
  const celdas: (number | null)[] = [...Array(hueco).fill(null), ...Array.from({ length: nDias }, (_, i) => i + 1)];
  while (celdas.length % 7) celdas.push(null);
  const texto = ok ? (() => { const f = new Date(`${valor}T12:00:00Z`); return `${SEMANA[f.getUTCDay()]}, ${f.getUTCDate()} de ${MESES[f.getUTCMonth()]} de ${f.getUTCFullYear()}`; })() : 'Elegir fecha';
  const ultimoMes = mes.a * 12 + mes.m >= Number(max.slice(0, 4)) * 12 + Number(max.slice(5, 7)) - 1;

  return (
    <View style={{ gap: 4 }}>
      <T tam={13} suave>{etiqueta}</T>
      <Pressable onPress={abrir} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: t.borde, borderRadius: 8,
        paddingHorizontal: 10, paddingVertical: 9, backgroundColor: t.fondo }} accessibilityRole="button" accessibilityLabel={`${etiqueta}: ${texto}`}>
        <Ionicons name="calendar" size={18} color={t.acento} />
        <Text style={{ color: t.texto, fontSize: 15, flex: 1 }}>{texto}</Text>
        {ok && valor === max ? <Text style={{ color: t.suave, fontSize: 12 }}>hoy</Text> : null}
      </Pressable>

      <Modal visible={abierto} transparent animationType="fade" onRequestClose={() => setAbierto(false)}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', padding: 20 }} onPress={() => setAbierto(false)}>
          <Pressable onPress={() => undefined} style={{ backgroundColor: t.tarjeta, borderRadius: 16, padding: 14, gap: 10, maxWidth: 380, width: '100%', alignSelf: 'center' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Pressable onPress={() => mover(-1)} hitSlop={10} style={{ padding: 6 }}><Ionicons name="chevron-back" size={22} color={t.texto} /></Pressable>
              <Text style={{ flex: 1, textAlign: 'center', color: t.texto, fontSize: 17, fontWeight: '700' }}>{MESES[mes.m]} {mes.a}</Text>
              <Pressable onPress={() => !ultimoMes && mover(1)} hitSlop={10} style={{ padding: 6, opacity: ultimoMes ? 0.25 : 1 }}>
                <Ionicons name="chevron-forward" size={22} color={t.texto} />
              </Pressable>
            </View>
            <View style={{ flexDirection: 'row' }}>
              {DIAS.map((d) => <Text key={d} style={{ flex: 1, textAlign: 'center', color: t.suave, fontSize: 12 }}>{d}</Text>)}
            </View>
            {Array.from({ length: celdas.length / 7 }, (_, s) => (
              <View key={s} style={{ flexDirection: 'row' }}>
                {celdas.slice(s * 7, s * 7 + 7).map((dia, k) => {
                  if (!dia) return <View key={k} style={{ flex: 1, height: 40 }} />;
                  const f = iso(mes.a, mes.m, dia);
                  const sel = f === valor, esHoy = f === max, fuera = f > max, finde = k >= 5;
                  return (
                    <Pressable key={k} disabled={fuera} onPress={() => { onCambio(f); setAbierto(false); }}
                      style={{ flex: 1, height: 40, alignItems: 'center', justifyContent: 'center' }}>
                      <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center',
                        backgroundColor: sel ? t.acento : 'transparent', borderWidth: esHoy && !sel ? 1.5 : 0, borderColor: t.acento }}>
                        <Text style={{ color: sel ? '#fff' : fuera ? t.borde : finde ? t.suave : t.texto, fontSize: 15, fontWeight: sel ? '700' : '400' }}>{dia}</Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ))}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Pressable onPress={() => { onCambio(max); setAbierto(false); }} style={{ padding: 8 }}><Text style={{ color: t.acento, fontWeight: '600' }}>Hoy</Text></Pressable>
              <Pressable onPress={() => setAbierto(false)} style={{ padding: 8 }}><Text style={{ color: t.suave }}>Cancelar</Text></Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}
