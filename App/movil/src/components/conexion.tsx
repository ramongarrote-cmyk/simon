import { Pressable, View } from 'react-native';
import { useDatos } from '../lib/datos';
import { fechaCorta } from '../lib/formato';
import { T, useTema } from './ui';

const hora = (ms: number) => new Date(ms).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
/** 'hh:mm' si es de hoy; 'dd/mm/aa hh:mm' si no. */
const cuando = (ms: number) => {
  const f = new Date(ms), hoy = new Date();
  return f.toDateString() === hoy.toDateString() ? hora(ms) : `${fechaCorta(new Date(ms - f.getTimezoneOffset() * 6e4).toISOString().slice(0, 10))} ${hora(ms)}`;
};

/**
 * Indicador de la cabecera: si hay conexion con la base y de cuando son los datos que se ven.
 * Verde: conectado y datos de la base. Ambar: datos de la copia del dispositivo mientras llegan los de la base.
 * Rojo: sin conexion (se ven los ultimos datos que llegaron). Tocarlo recarga.
 */
export function EstadoConexion() {
  const t = useTema();
  const d = useDatos();
  const sin = d.conexion === 'sin';
  const color = sin ? t.mal : d.desdeCopia || d.conexion === 'conectando' ? '#D97706' : t.bien;
  const texto = sin
    ? (d.actualizado ? `Sin conexión · datos de ${cuando(d.actualizado)}` : 'Sin conexión')
    : d.desdeCopia
      ? `Copia de ${d.actualizado ? cuando(d.actualizado) : '—'} · conectando…`
      : d.actualizado ? `Al día · ${cuando(d.actualizado)}` : 'Conectando…';
  return (
    <Pressable onPress={d.refrescar} hitSlop={8} accessibilityLabel={texto}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginRight: 12, maxWidth: 190 }}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
        <T tam={11} color={sin ? t.mal : t.suave}>{texto}</T>
      </View>
    </Pressable>
  );
}
