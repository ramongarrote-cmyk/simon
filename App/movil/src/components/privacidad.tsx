import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, Text, View } from 'react-native';
import { useSeguridad } from '../lib/seguridad';
import { LogoSimon } from './simon';
import { useTema } from './ui';

/**
 * Logo SIMon de la cabecera. Con el modo privacidad activo, tocarlo muestra u oculta las cifras,
 * y a su lado aparece un ojo que dice como estan. Sin modo privacidad es solo el logo.
 */
export function LogoPrivacidad({ tam = 28, version }: { tam?: number; version?: string }) {
  const t = useTema();
  const s = useSeguridad();
  const contenido = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <LogoSimon tam={tam} />
      {version ? <Text style={{ color: t.suave, fontSize: 11, fontWeight: '600' }}>{version}</Text> : null}
      {s.privacidad ? <Ionicons name={s.oculto ? 'eye-off-outline' : 'eye-outline'} size={16} color={t.suave} /> : null}
    </View>
  );
  if (!s.privacidad) return contenido;
  return (
    <Pressable onPress={s.alternarOculto} hitSlop={8} accessibilityRole="button"
      accessibilityLabel={s.oculto ? 'Mostrar las cifras' : 'Ocultar las cifras'}>
      {contenido}
    </Pressable>
  );
}
