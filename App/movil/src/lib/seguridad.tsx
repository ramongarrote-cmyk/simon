import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, AppState, StyleSheet, View } from 'react-native';
import { MAX_FALLOS, PantallaPin, type Intento } from '../components/pin';
import { Boton, T, useTema } from '../components/ui';
import { fijarCifrasOcultas } from './formato';
import { entradaConContrasena, salir, supabase } from './supabase';

// Seguridad de cada usuario (tabla seguridad de SU base, migracion 040): PIN al abrir la app y modo privacidad.
// El PIN lo comprueba el servidor (hash bcrypt); aqui solo se lleva el estado de la pantalla.

/** Tiempo en segundo plano a partir del cual se vuelve a pedir el PIN (y se vuelven a ocultar las cifras). */
const MAX_FUERA_MS = 60_000;
const CLAVE_FALLOS = 'simon.pin.fallos';
// Cifras del PIN de cada usuario en este dispositivo: para comprobarlo al teclear la ultima sin pulsar OK.
// Se aprende al acertarlo o al crearlo/cambiarlo; hasta entonces hace falta pulsar OK.
const claveLongitud = (usuario: string) => `simon.pin.longitud.${usuario}`;

interface Seguridad {
  tienePin: boolean;
  /** Preferencia del usuario: cifras ocultas al abrir. */
  privacidad: boolean;
  /** Cifras ocultas ahora mismo. */
  oculto: boolean;
  /** Muestra u oculta las cifras (lo hace el logo SIMon). Solo con el modo privacidad activo. */
  alternarOculto: () => void;
  /** Vuelve a leer el estado del servidor (tras cambiar el PIN o la privacidad). */
  recargar: () => Promise<void>;
  /** Guarda en este dispositivo cuantas cifras tiene el PIN (null al quitarlo). */
  recordarLongitud: (n: number | null) => void;
}

const Ctx = createContext<Seguridad>({
  tienePin: false, privacidad: false, oculto: false, alternarOculto: () => {}, recargar: async () => {}, recordarLongitud: () => {},
});

export const useSeguridad = () => useContext(Ctx);

export function ProveedorSeguridad({ usuario, children }: { usuario: string; children: ReactNode }) {
  const t = useTema();
  const [longitud, setLongitud] = useState<number | null>(null);
  useEffect(() => {
    AsyncStorage.getItem(claveLongitud(usuario)).then((v) => setLongitud(v ? Number(v) || null : null)).catch(() => {});
  }, [usuario]);
  const recordarLongitud = useCallback((n: number | null) => {
    setLongitud(n);
    (n ? AsyncStorage.setItem(claveLongitud(usuario), String(n)) : AsyncStorage.removeItem(claveLongitud(usuario))).catch(() => {});
  }, [usuario]);
  const [estado, setEstado] = useState<{ tienePin: boolean; privacidad: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [bloqueado, setBloqueado] = useState(false);
  // Si ya se ha desbloqueado alguna vez: hasta entonces no se monta la app (ni se cargan los datos)
  const [abierta, setAbierta] = useState(false);
  const [oculto, setOculto] = useState(false);
  const estadoRef = useRef(estado);
  useEffect(() => { estadoRef.current = estado; }, [estado]);

  const leer = useCallback(async () => {
    const { data, error } = await supabase.rpc('seguridad_estado');
    if (error || !data) throw new Error(error?.message ?? 'Sin respuesta');
    return { tienePin: !!(data as any).tiene_pin, privacidad: !!(data as any).privacidad };
  }, []);

  // Al abrir: PIN si lo tiene (salvo recien entrado con la contrasena: ya se ha identificado) y cifras segun su preferencia
  const aplicar = useCallback((e: { tienePin: boolean; privacidad: boolean }) => {
    const pedir = e.tienePin && !entradaConContrasena();
    setEstado(e);
    setBloqueado(pedir);
    setAbierta(!pedir);
    setOculto(e.privacidad);
  }, []);
  const fallo = useCallback((err: any) => setError(String(err?.message ?? err)), []);
  const arrancar = useCallback(() => { leer().then(aplicar, fallo); }, [leer, aplicar, fallo]);

  useEffect(() => { leer().then(aplicar, fallo); }, [leer, aplicar, fallo]);

  // Al volver tras mas de un minuto fuera: PIN otra vez y cifras ocultas otra vez
  useEffect(() => {
    let fuera = 0;
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background' || s === 'inactive') { if (!fuera) fuera = Date.now(); return; }
      if (s !== 'active') return;
      const lejos = fuera && Date.now() - fuera > MAX_FUERA_MS;
      fuera = 0;
      const e = estadoRef.current;
      if (!lejos || !e) return;
      if (e.tienePin) setBloqueado(true);
      if (e.privacidad) setOculto(true);
    });
    return () => sub.remove();
  }, []);

  const recargar = useCallback(async () => {
    try {
      const antes = estadoRef.current;
      const e = await leer();
      setEstado(e);
      // Al activar o desactivar el modo privacidad, las cifras pasan a ocultas o visibles al momento
      if (e.privacidad !== antes?.privacidad) setOculto(e.privacidad);
    } catch { /* se queda el estado anterior */ }
  }, [leer]);

  const alternarOculto = useCallback(() => {
    if (estadoRef.current?.privacidad) setOculto((o) => !o);
  }, []);

  const intentar = useCallback(async (pin: string): Promise<Intento> => {
    const { data, error } = await supabase.rpc('comprobar_pin', { pin });
    if (error) return 'error';
    if (data === true) {
      await AsyncStorage.removeItem(CLAVE_FALLOS);
      recordarLongitud(pin.length);
      setBloqueado(false); setAbierta(true);
      return 'ok';
    }
    const fallos = Number(await AsyncStorage.getItem(CLAVE_FALLOS) ?? 0) + 1;
    if (fallos >= MAX_FALLOS) {
      await AsyncStorage.removeItem(CLAVE_FALLOS);
      await salir();
      return 'fuera';
    }
    await AsyncStorage.setItem(CLAVE_FALLOS, String(fallos));
    return 'mal';
  }, [recordarLongitud]);

  const olvidado = useCallback(async () => {
    await AsyncStorage.removeItem(CLAVE_FALLOS);
    await salir();
  }, []);

  // Las funciones de formato leen esto al dibujar: se fija antes de dibujar los hijos
  fijarCifrasOcultas(oculto);

  if (!estado) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12, padding: 24, backgroundColor: t.fondo }}>
        {error ? <>
          <T alinear="center">No se ha podido comprobar la seguridad de la cuenta.</T>
          <T tam={13} suave alinear="center">{error}</T>
          <Boton texto="Reintentar" onPress={() => { setError(null); arrancar(); }} />
          <Boton texto="Cerrar sesión" secundario onPress={salir} />
        </> : <ActivityIndicator color={t.acento} />}
      </View>
    );
  }

  const pin = <PantallaPin intentar={intentar} olvidado={olvidado} longitud={longitud} />;
  if (!abierta) return pin;
  return (
    <Ctx.Provider value={{ ...estado, oculto, alternarOculto, recargar, recordarLongitud }}>
      <View style={{ flex: 1 }}>
        {children}
        {bloqueado ? <View style={[StyleSheet.absoluteFill, { zIndex: 100 }]}>{pin}</View> : null}
      </View>
    </Ctx.Provider>
  );
}
