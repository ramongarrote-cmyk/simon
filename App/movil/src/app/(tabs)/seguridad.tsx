import { useEffect, useState } from 'react';
import { Switch, View } from 'react-native';
import { LogoSimon } from '../../components/simon';
import { Boton, Campo, Pantalla, T, Tarjeta, useTema } from '../../components/ui';
import { useSeguridad } from '../../lib/seguridad';
import { supabase } from '../../lib/supabase';

type Modo = null | 'crear' | 'cambiar' | 'quitar';
const valido = (p: string) => /^[0-9]{4,6}$/.test(p);

export default function SeguridadPantalla() {
  const t = useTema();
  const s = useSeguridad();
  const [modo, setModo] = useState<Modo>(null);
  const [actual, setActual] = useState('');
  const [nuevo, setNuevo] = useState('');
  const [repite, setRepite] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [hecho, setHecho] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  // Sesion abierta con la contrasena hace poco: se puede cambiar o quitar el PIN sin el actual (PIN olvidado)
  const [reciente, setReciente] = useState(false);

  useEffect(() => {
    supabase.rpc('sesion_reciente').then(({ data }) => setReciente(data === true), () => setReciente(false));
  }, [modo]);

  function abrir(m: Modo) { setModo(m); setActual(''); setNuevo(''); setRepite(''); setError(null); setHecho(null); }

  const pideActual = s.tienePin && !reciente && modo !== 'crear';
  const pideNuevo = modo === 'crear' || modo === 'cambiar';
  const listo = (!pideActual || valido(actual)) && (!pideNuevo || (valido(nuevo) && nuevo === repite));

  async function guardar() {
    if (pideNuevo && !valido(nuevo)) return setError('El PIN debe tener de 4 a 6 cifras.');
    if (pideNuevo && nuevo !== repite) return setError('Los dos PIN nuevos no coinciden.');
    setEnviando(true); setError(null);
    const { error } = await supabase.rpc('cambiar_pin', { nuevo: modo === 'quitar' ? null : nuevo, actual: pideActual ? actual : null });
    setEnviando(false);
    if (error) return setError(error.message.includes('actual') ? 'El PIN actual no es correcto.' : `No se ha podido guardar: ${error.message}`);
    const msg = modo === 'quitar' ? 'PIN quitado: la app ya no lo pedirá.' : modo === 'crear' ? 'PIN creado: se pedirá al abrir la app.' : 'PIN cambiado.';
    s.recordarLongitud(modo === 'quitar' ? null : nuevo.length);
    setModo(null); setHecho(msg);
    await s.recargar();
  }

  async function cambiarPrivacidad(v: boolean) {
    setError(null);
    try { await s.fijarPrivacidad(v); } catch { setError('No se ha podido guardar en este dispositivo.'); }
  }

  return (
    <Pantalla>
      <T tam={13} suave>El PIN se guarda en tu cuenta y vale en todos tus dispositivos. El modo privacidad se elige en cada dispositivo o navegador por separado.</T>

      <Tarjeta titulo="PIN al abrir la app">
        <T tam={14}>{s.tienePin ? 'Activado: se pide al abrir la app y al volver a ella tras más de un minuto fuera.' : 'Sin PIN: la app se abre directamente.'}</T>
        <T tam={12} suave>De 4 a 6 cifras: se comprueba al teclear la última, sin pulsar OK (la primera vez en cada dispositivo sí hay que pulsarlo). Solo se guarda cifrado (hash). Si lo olvidas, cierra la sesión desde la pantalla del PIN y entra con tu contraseña: durante unos minutos podrás cambiarlo o quitarlo sin el actual. Tras 5 intentos fallidos la sesión se cierra.</T>
        {modo == null ? (
          <View style={{ gap: 8 }}>
            {s.tienePin ? <>
              <Boton texto="Cambiar PIN" onPress={() => abrir('cambiar')} />
              <Boton texto="Quitar PIN" secundario onPress={() => abrir('quitar')} />
            </> : <Boton texto="Crear PIN" onPress={() => abrir('crear')} />}
          </View>
        ) : (
          <View style={{ gap: 8 }}>
            {pideActual ? <Campo etiqueta="PIN actual" value={actual} onChangeText={(x) => setActual(x.replace(/\D/g, ''))}
              secureTextEntry keyboardType="number-pad" maxLength={6} /> : null}
            {pideNuevo ? <>
              <Campo etiqueta="PIN nuevo" value={nuevo} onChangeText={(x) => setNuevo(x.replace(/\D/g, ''))} secureTextEntry keyboardType="number-pad" maxLength={6} />
              <Campo etiqueta="Repite el PIN nuevo" value={repite} onChangeText={(x) => setRepite(x.replace(/\D/g, ''))} secureTextEntry keyboardType="number-pad" maxLength={6} />
            </> : null}
            <Boton texto={enviando ? 'Guardando…' : modo === 'quitar' ? 'Quitar el PIN' : 'Guardar PIN'} peligro={modo === 'quitar'}
              onPress={guardar} deshabilitado={enviando || !listo} />
            <Boton texto="Cancelar" secundario onPress={() => abrir(null)} />
          </View>
        )}
      </Tarjeta>

      <Tarjeta titulo="Modo privacidad">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <T tam={14}>{s.privacidad ? 'Activado en este dispositivo' : 'Desactivado en este dispositivo'}</T>
          <View style={{ flex: 1 }} />
          <Switch value={s.privacidad} onValueChange={cambiarPrivacidad} trackColor={{ true: t.acento, false: t.borde }} />
        </View>
        <T tam={12} suave>Al abrir la app, los importes en euros (patrimonio, invertido, ganancias, dividendos, saldos y títulos) salen ocultos. Los porcentajes y los precios de mercado se ven siempre. Viene activado; si lo desactivas aquí, en tus demás dispositivos no cambia nada.</T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <LogoSimon tam={28} />
          <T tam={12} suave>Toca el logo SIMon de la cabecera para mostrar u ocultar las cifras. Se vuelven a ocultar cada vez que abres la app.</T>
        </View>
      </Tarjeta>

      {hecho ? <T tam={13} color={t.bien}>{hecho}</T> : null}
      {error ? <T tam={13} color={t.mal}>{error}</T> : null}
    </Pantalla>
  );
}
