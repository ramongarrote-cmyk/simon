import { useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, View } from 'react-native';
import { entrar as entrarEn } from '../lib/supabase';
import { Boton, Campo, T, Tarjeta, useTema } from './ui';

export default function Login() {
  const t = useTema();
  const [email, setEmail] = useState('');
  const [clave, setClave] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function entrar() {
    setEnviando(true); setError(null);
    const { error } = await entrarEn(email.trim(), clave);
    if (error) setError('No se ha podido entrar: revisa el correo y la contraseña.');
    setEnviando(false);
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: t.fondo, justifyContent: 'center', padding: 24 }}>
      <View style={{ maxWidth: 420, width: '100%', alignSelf: 'center', gap: 16 }}>
        <View style={{ alignItems: 'center', gap: 4 }}>
          <Image source={require('../../assets/icon.png')} style={{ width: 120, height: 120, borderRadius: 28 }} />
          <T tam={26} peso="700">SIMon</T>
          <T suave>Sistema de inversión</T>
        </View>
        <Tarjeta>
          <Campo etiqueta="Correo" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
          <Campo etiqueta="Contraseña" value={clave} onChangeText={setClave} secureTextEntry autoComplete="password" />
          {error ? <T color={t.mal} tam={13}>{error}</T> : null}
          <Boton texto={enviando ? 'Entrando…' : 'Entrar'} onPress={entrar} deshabilitado={enviando || !email || !clave} />
        </Tarjeta>
      </View>
    </KeyboardAvoidingView>
  );
}
