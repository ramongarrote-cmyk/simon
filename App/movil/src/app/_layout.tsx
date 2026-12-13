import type { Session } from '@supabase/supabase-js';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import Login from '../components/Login';
import { LogoPrivacidad } from '../components/privacidad';
import { useTema } from '../components/ui';
import { ProveedorDatos } from '../lib/datos';
import { ProveedorSeguridad, useSeguridad } from '../lib/seguridad';
import { escucharSesion, sesionGuardada } from '../lib/supabase';

export default function RootLayout() {
  const t = useTema();
  const [sesion, setSesion] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    sesionGuardada().then(setSesion);
    return escucharSesion(setSesion);
  }, []);

  if (sesion === undefined)
    return <View style={{ flex: 1, justifyContent: 'center', backgroundColor: t.fondo }}><ActivityIndicator color={t.acento} /></View>;
  if (!sesion) return <><StatusBar style="auto" /><Login /></>;

  // Seguridad (PIN y modo privacidad) por usuario: se vuelve a montar si cambia el usuario
  return (
    <ProveedorSeguridad key={sesion.user.id} usuario={sesion.user.id}>
      <ProveedorDatos>
        <StatusBar style="auto" />
        <Pila />
      </ProveedorDatos>
    </ProveedorSeguridad>
  );
}

function Pila() {
  const t = useTema();
  const { privacidad } = useSeguridad();
  return (
      <Stack screenOptions={{
        headerStyle: { backgroundColor: t.tarjeta }, headerTintColor: t.texto, contentStyle: { backgroundColor: t.fondo },
        // Con el modo privacidad, el logo tambien en las pantallas interiores para mostrar u ocultar las cifras
        headerRight: privacidad ? () => <View style={{ marginRight: 6 }}><LogoPrivacidad tam={26} /></View> : undefined,
      }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="posicion/[clave]" options={{ title: 'Posición' }} />
      </Stack>
  );
}
