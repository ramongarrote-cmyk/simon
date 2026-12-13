import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

// Instancias: la principal (EXPO_PUBLIC_SUPABASE_URL/KEY) y, opcionalmente, otras en EXPO_PUBLIC_SUPABASE_EXTRA
// con el formato "url|clave;url|clave" (solo claves PUBLICABLES). Cada una es una base de datos independiente,
// con sus usuarios y su RLS: al entrar se prueba el correo en cada base, por orden, y la sesion queda en la que acepta.
const pares: [string, string][] = [
  [process.env.EXPO_PUBLIC_SUPABASE_URL as string, process.env.EXPO_PUBLIC_SUPABASE_KEY as string],
  ...((process.env.EXPO_PUBLIC_SUPABASE_EXTRA ?? '') as string).split(';').map((s) => s.trim()).filter(Boolean)
    .map((s) => s.split('|').map((x) => x.trim()) as [string, string]),
];

// Cada cliente guarda su sesion con su propia clave (sb-<proyecto>-auth-token), asi que no se pisan.
const clientes: SupabaseClient[] = pares.map(([url, key]) => createClient(url, key, {
  auth: {
    storage: Platform.OS === 'web' ? undefined : AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
}));

let activo: SupabaseClient = clientes[0];

/** Cliente de la base en la que se ha entrado. Todo el codigo usa este objeto; reenvia a la instancia activa. */
export const supabase = new Proxy({} as SupabaseClient, {
  get(_, prop) {
    const v = (activo as any)[prop];
    return typeof v === 'function' ? v.bind(activo) : v;
  },
});

/** Sesion guardada en alguna instancia (la primera que tenga), y la deja activa. */
export async function sesionGuardada(): Promise<Session | null> {
  for (const c of clientes) {
    const { data } = await c.auth.getSession();
    if (data.session) { activo = c; return data.session; }
  }
  activo = clientes[0];
  return null;
}

/** Avisa de los cambios de sesion de la instancia activa (o de la que acaba de abrir sesion). */
export function escucharSesion(cb: (s: Session | null) => void): () => void {
  const subs = clientes.map((c) => c.auth.onAuthStateChange((_e, s) => {
    if (s) { activo = c; cb(s); } else if (c === activo) cb(null);
  }).data.subscription);
  return () => subs.forEach((s) => s.unsubscribe());
}

// Momento en que se ha entrado con contrasena en esta ejecucion: entonces no se pide el PIN (ya se ha identificado).
let entradaConClave = 0;
/** Si se acaba de entrar con correo y contrasena (en esta ejecucion de la app). */
export const entradaConContrasena = () => entradaConClave > 0;

/** Clave de la copia local de los datos (una por base: la de Ramon y la del amigo no se mezclan). */
export const claveCopia = () => `simon.copia.${pares[Math.max(0, clientes.indexOf(activo))]?.[0] ?? ''}`;

/** Cierra la sesion de la instancia activa y borra la copia local de sus datos. */
export async function salir() {
  await AsyncStorage.removeItem(claveCopia()).catch(() => {});
  await activo.auth.signOut();
}

/** Entra con correo y contrasena: prueba cada instancia por orden. */
export async function entrar(email: string, password: string): Promise<{ error: string | null }> {
  let ultimo: string | null = 'Sin instancias configuradas';
  for (const c of clientes) {
    const { data, error } = await c.auth.signInWithPassword({ email, password });
    if (!error && data.session) { activo = c; entradaConClave = Date.now(); return { error: null }; }
    ultimo = error?.message ?? 'Sin sesion';
  }
  return { error: ultimo };
}

// Renueva la sesion solo con la app en primer plano.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (estado) => {
    if (estado === 'active') activo.auth.startAutoRefresh();
    else clientes.forEach((c) => c.auth.stopAutoRefresh());
  });
}

/** Lee todas las filas de una consulta, en paginas de 1000 (limite de la API). */
export async function todas<T>(consulta: (desde: number, hasta: number) => PromiseLike<{ data: T[] | null; error: any }>): Promise<T[]> {
  const res: T[] = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await consulta(i, i + 999);
    if (error) throw new Error(error.message);
    res.push(...(data ?? []));
    if (!data || data.length < 1000) return res;
  }
}
