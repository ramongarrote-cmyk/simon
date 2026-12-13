import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { LogoSimon } from './simon';
import { T, useTema } from './ui';

/** Intentos fallidos seguidos antes de cerrar la sesion. */
export const MAX_FALLOS = 5;
/** Resultado de un intento de PIN. */
export type Intento = 'ok' | 'mal' | 'fuera' | 'error';

const TECLAS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'borrar', '0', 'ok'] as const;
const MIN = 4, MAX = 6;

/**
 * Pantalla de bloqueo: teclado numerico propio (igual en la web del iPhone y en Android).
 * Si se sabe cuantas cifras tiene el PIN (`longitud`), se comprueba solo al teclear la ultima, sin pulsar OK.
 */
export function PantallaPin({ intentar, olvidado, longitud }: {
  intentar: (pin: string) => Promise<Intento>; olvidado: () => void; longitud?: number | null;
}) {
  const t = useTema();
  const [pin, setPin] = useState('');
  const [aviso, setAviso] = useState<string | null>(null);
  const [comprobando, setComprobando] = useState(false);
  const [fallos, setFallos] = useState(0);

  async function enviar(p = pin) {
    if (p.length < MIN || comprobando) return;
    setComprobando(true); setAviso(null);
    const r = await intentar(p);
    setComprobando(false);
    if (r === 'ok') { setPin(''); setFallos(0); return; }
    setPin('');
    if (r === 'error') setAviso('No se ha podido comprobar el PIN. Revisa la conexión.');
    else if (r === 'mal') {
      const n = fallos + 1; setFallos(n);
      setAviso(`PIN incorrecto.${n >= 2 ? ' Si fallas varias veces seguidas se cerrará la sesión.' : ''}`);
    }
  }

  function tecla(k: (typeof TECLAS)[number]) {
    if (comprobando) return;
    setAviso(null);
    if (k === 'borrar') setPin((p) => p.slice(0, -1));
    else if (k === 'ok') enviar();
    else if (pin.length < MAX) {
      const nuevo = pin + k;
      setPin(nuevo);
      if (longitud && nuevo.length === longitud) enviar(nuevo);
    }
  }

  // En la web (ordenador) tambien con el teclado
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const f = (e: KeyboardEvent) => {
      if (/^[0-9]$/.test(e.key)) tecla(e.key as (typeof TECLAS)[number]);
      else if (e.key === 'Backspace') tecla('borrar');
      else if (e.key === 'Enter') tecla('ok');
    };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  });

  return (
    <View style={[estilos.fondo, { backgroundColor: t.fondo }]}>
      <View style={{ alignItems: 'center', gap: 10 }}>
        <LogoSimon tam={72} />
        <T tam={18} peso="600">Introduce tu PIN</T>
        <View style={{ flexDirection: 'row', gap: 14, height: 18, alignItems: 'center' }}>
          {Array.from({ length: longitud && longitud >= MIN && longitud <= MAX ? longitud : Math.max(MIN, pin.length) }, (_, i) => (
            <View key={i} style={[estilos.punto, { borderColor: t.suave, backgroundColor: i < pin.length ? t.texto : 'transparent' }]} />
          ))}
        </View>
        <View style={{ minHeight: 36, justifyContent: 'center', paddingHorizontal: 24 }}>
          {comprobando ? <ActivityIndicator color={t.acento} />
            : aviso ? <T tam={13} color={t.mal} alinear="center">{aviso}</T> : null}
        </View>
      </View>
      <View style={estilos.teclado}>
        {TECLAS.map((k) => (
          <Pressable key={k} onPress={() => tecla(k)} accessibilityLabel={k === 'borrar' ? 'Borrar' : k === 'ok' ? 'Aceptar' : k}
            disabled={k === 'ok' && pin.length < MIN}
            style={({ pressed }) => [estilos.tecla, {
              backgroundColor: k === 'ok' ? (pin.length >= MIN ? t.acento : 'transparent') : k === 'borrar' ? 'transparent' : t.tarjeta,
              borderColor: t.borde, opacity: pressed ? 0.6 : 1,
            }]}>
            {k === 'borrar' ? <Ionicons name="backspace-outline" size={24} color={t.texto} />
              : k === 'ok' ? <Ionicons name="checkmark" size={26} color={pin.length >= MIN ? '#fff' : t.borde} />
                : <Text style={{ color: t.texto, fontSize: 26, fontWeight: '500' }}>{k}</Text>}
          </Pressable>
        ))}
      </View>
      <Pressable onPress={olvidado} hitSlop={10}>
        <T tam={13} color={t.acento} alinear="center">¿Has olvidado el PIN? Entra con tu contraseña</T>
      </Pressable>
      <T tam={11} suave alinear="center">{`Tras ${MAX_FALLOS} intentos fallidos se cierra la sesión.`}</T>
    </View>
  );
}

const estilos = StyleSheet.create({
  fondo: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 22, padding: 24 },
  punto: { width: 14, height: 14, borderRadius: 7, borderWidth: 1.5 },
  teclado: { flexDirection: 'row', flexWrap: 'wrap', width: 3 * 76 + 2 * 18, gap: 18, justifyContent: 'center' },
  tecla: { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth },
});
