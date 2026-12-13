import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';
import { posiciones as calcPosiciones, pesos as calcPesos } from './calculos';
import { tapar } from './formato';
import { useSeguridad } from './seguridad';
import { claveCopia, supabase, todas } from './supabase';
import type { Activo, Cuenta, Dividendo, DividendoPendiente, InstrumentoPata, Objetivo, Operacion, Plataforma, Titular } from './tipos';

interface Datos {
  cargando: boolean; error: string | null; recargar: () => Promise<void>;
  /** Pide la cotizacion actual de ETF/acciones (y divisas) y despues recarga: es lo que hace el boton "Recargar datos". */
  refrescar: () => Promise<void>;
  activos: Activo[]; mapaActivos: Map<number, Activo>; titulares: Titular[]; plataformas: Plataforma[]; cuentas: Cuenta[];
  operaciones: Operacion[]; dividendos: Dividendo[]; pendientes: DividendoPendiente[]; objetivos: Objetivo[]; instrumentos: InstrumentoPata[];
  precios: Map<number, { fecha: string; precio: number }>;
  config: Record<string, any>;
  calc: ReturnType<typeof calcPosiciones> & ReturnType<typeof calcPesos>;
  /** Decimales de cada activo (titulos y precio): deducidos de las operaciones (sin precios calculados) o fijados a mano. */
  decimales: Map<number, { tit: number; precio: number; manual: boolean }>;
  /** Formatean titulos / precio con los decimales de ese activo. */
  fTit: (activoId: number, v: number) => string;
  fPrecio: (activoId: number, v: number) => string;
  /** Cifras ocultas (modo privacidad): solo para que las pantallas se redibujen al cambiar. */
  oculto: boolean;
  /** Conexion con la base: 'conectando' (aun sin respuesta), 'ok' o 'sin' (la ultima consulta fallo). */
  conexion: 'conectando' | 'ok' | 'sin';
  /** Momento (ms) en que se leyeron de la base los datos que se ven; null si aun no hay datos. */
  actualizado: number | null;
  /** Lo que se ve es la copia guardada en el dispositivo (todavia no han llegado los datos de la base). */
  desdeCopia: boolean;
}

type Estado = Omit<Datos, 'recargar' | 'refrescar' | 'calc' | 'mapaActivos' | 'decimales' | 'fTit' | 'fPrecio' | 'oculto' | 'conexion'>;
/** Copia local: el estado con los precios como lista (un Map no se guarda en JSON). */
type Copia = Omit<Estado, 'precios' | 'cargando' | 'error' | 'desdeCopia'> & { precios: [number, { fecha: string; precio: number }][] };
/** Pasados estos minutos sin actualizar, al volver a la app se recargan los datos solos. */
const MIN_RECARGA = 10;
/** Cada cuanto se comprueba la conexion con la base mientras la app esta a la vista. */
const SEG_LATIDO = 60;

/** Decimales significativos de un numero (tope 6). */
const decimalesDe = (v: number) => {
  const t = Math.abs(v).toFixed(6).replace(/0+$/, '');
  const i = t.indexOf('.');
  return i < 0 ? 0 : t.length - i - 1;
};
const fijo = (v: number, d: number) => v.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d });

const Ctx = createContext<Datos | null>(null);
const num = <T extends object>(f: T, campos: (keyof T)[]) => { for (const c of campos) (f as any)[c] = Number((f as any)[c]); return f; };

export function ProveedorDatos({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState<Estado>({
    cargando: true, error: null, activos: [], titulares: [], plataformas: [], cuentas: [], operaciones: [], dividendos: [], pendientes: [],
    objetivos: [], instrumentos: [], precios: new Map(), config: {}, actualizado: null, desdeCopia: false,
  });
  const [conexion, setConexion] = useState<Datos['conexion']>('conectando');
  const hayDatos = useRef(false);   // ya se ve algo (de la base o de la copia)
  const deBase = useRef(false);     // ya han llegado datos de la base en esta sesion

  // Al abrir: la copia guardada se muestra al momento, hasta que llegan los datos de la base
  useEffect(() => {
    AsyncStorage.getItem(claveCopia()).then((txt) => {
      if (!txt || deBase.current) return;
      const c = JSON.parse(txt) as Copia;
      hayDatos.current = true;
      setEstado((e) => (deBase.current ? e : { ...e, ...c, precios: new Map(c.precios), desdeCopia: true, cargando: true, error: null }));
    }).catch(() => { /* sin copia: se espera a la base */ });
  }, []);

  const recargar = useCallback(async (silencioso = false) => {
    if (!silencioso) setEstado((e) => ({ ...e, cargando: true, error: null }));
    try {
      const [activos, titulares, plataformas, operaciones, dividendos, objetivos, instrumentos, ultimos, config, cuentas, pendientes] = await Promise.all([
        todas<Activo>((a, b) => supabase.from('activos').select('*').order('nombre').range(a, b)),
        todas<Titular>((a, b) => supabase.from('titulares').select('*').order('id').range(a, b)),
        todas<Plataforma>((a, b) => supabase.from('plataformas').select('*').order('nombre').range(a, b)),
        todas<Operacion>((a, b) => supabase.from('operaciones').select('*').order('id').range(a, b)),
        todas<Dividendo>((a, b) => supabase.from('dividendos_eur').select('*').order('fecha').range(a, b)),
        todas<Objetivo>((a, b) => supabase.from('objetivos').select('*').range(a, b)),
        todas<InstrumentoPata>((a, b) => supabase.from('instrumento_pata').select('*').range(a, b)),
        todas<{ activo_id: number; fecha: string; precio: number }>((a, b) => supabase.from('ultimo_precio').select('*').range(a, b)),
        todas<{ clave: string; valor: any }>((a, b) => supabase.from('configuracion').select('*').range(a, b)),
        todas<Cuenta>((a, b) => supabase.from('cuentas').select('*').order('nombre').range(a, b)),
        todas<DividendoPendiente>((a, b) => supabase.from('dividendos_pendientes_eur').select('*').eq('estado', 'pendiente').order('fecha').range(a, b)),
      ]);
      operaciones.forEach((o) => num(o, ['cantidad', 'precio', 'tipo_cambio', 'importe_eur', 'gastos_eur', 'retencion_eur']));
      dividendos.forEach((d) => { num(d, ['bruto', 'retencion', 'gastos', 'liquido']); d.fx_eur = d.fx_eur == null ? null : Number(d.fx_eur); });
      pendientes.forEach((d) => { num(d, ['por_accion', 'cantidad']); d.fx_eur = d.fx_eur == null ? null : Number(d.fx_eur); });
      activos.forEach((a) => { a.ter = a.ter == null ? null : Number(a.ter); });
      const nuevo: Copia = {
        activos, titulares, plataformas, cuentas, operaciones, dividendos, pendientes,
        objetivos: objetivos.map((o) => num(o, ['peso'])), instrumentos,
        precios: ultimos.map((u) => [u.activo_id, { fecha: u.fecha, precio: Number(u.precio) }]),
        config: Object.fromEntries(config.map((c) => [c.clave, c.valor])), actualizado: Date.now(),
      };
      deBase.current = true; hayDatos.current = true;
      setConexion('ok');
      setEstado({ ...nuevo, precios: new Map(nuevo.precios), cargando: false, error: null, desdeCopia: false });
      AsyncStorage.setItem(claveCopia(), JSON.stringify(nuevo)).catch(() => { /* sin espacio: se sigue sin copia */ });
    } catch (e: any) {
      setConexion('sin');
      // Con datos a la vista (copia o carga anterior) se siguen mostrando; el indicador avisa de que no son actuales
      setEstado((s) => ({ ...s, cargando: false, error: hayDatos.current ? null : String(e?.message ?? e) }));
    }
  }, []);

  // Cotizacion al momento: el servidor pide los precios a Yahoo y los guarda como precio de hoy (el cierre de la noche
  // los sustituye). Se espera a que lleguen como mucho unos 10 s. Devuelve si se ha pedido algo.
  const cotizar = useCallback(async () => {
    try {
      const { data: pedidas } = await supabase.rpc('pedir_cotizaciones');
      if (!(Number(pedidas) > 0)) return false;
      for (let i = 0; i < 4; i++) {
        await new Promise((r) => setTimeout(r, i ? 2500 : 3000));
        const { data: pend, error } = await supabase.rpc('guardar_cotizaciones');
        if (error || !Number(pend)) break;
      }
      return true;
    } catch { return false; /* sin cotizacion al momento: se usa lo guardado */ }
  }, []);

  // Al abrir: primero los datos guardados (rapido) y despues, en segundo plano, la cotizacion al momento.
  useEffect(() => { recargar().then(cotizar).then((hubo) => { if (hubo) recargar(true); }); }, [recargar, cotizar]);

  const refrescar = useCallback(async () => {
    setEstado((e) => ({ ...e, cargando: true, error: null }));
    await cotizar();
    await recargar();
  }, [recargar, cotizar]);

  // Latido: mientras la app esta a la vista se comprueba la conexion cada minuto. Si vuelve tras un corte, o al
  // volver a la app con datos de hace mas de MIN_RECARGA minutos, se recargan solos.
  const ref = useRef({ conexion, actualizado: estado.actualizado, desdeCopia: estado.desdeCopia });
  ref.current = { conexion, actualizado: estado.actualizado, desdeCopia: estado.desdeCopia };
  useEffect(() => {
    const visible = () => (Platform.OS === 'web' ? typeof document === 'undefined' || document.visibilityState === 'visible' : AppState.currentState === 'active');
    const latido = async () => {
      if (!visible()) return;
      const { error } = await supabase.from('configuracion').select('clave').limit(1);
      const r = ref.current;
      if (error) { setConexion('sin'); return; }
      setConexion('ok');
      if (r.conexion === 'sin' || r.desdeCopia) recargar(true);
    };
    const alVolver = () => {
      if (!visible()) return;
      const r = ref.current;
      if (r.actualizado && Date.now() - r.actualizado > MIN_RECARGA * 60e3) cotizar().then(() => recargar(true));
      else latido();
    };
    const id = setInterval(latido, SEG_LATIDO * 1e3);
    const web = Platform.OS === 'web' && typeof document !== 'undefined' && typeof window !== 'undefined';
    const sinRed = () => setConexion('sin');
    if (web) {
      document.addEventListener('visibilitychange', alVolver);
      window.addEventListener('online', latido);
      window.addEventListener('offline', sinRed);
      return () => {
        clearInterval(id);
        document.removeEventListener('visibilitychange', alVolver);
        window.removeEventListener('online', latido); window.removeEventListener('offline', sinRed);
      };
    }
    const sub = AppState.addEventListener('change', alVolver);
    return () => { clearInterval(id); sub.remove(); };
  }, [recargar, cotizar]);

  // Con el modo privacidad, al mostrar u ocultar las cifras cambia el valor del contexto y se redibujan las pantallas
  const { oculto } = useSeguridad();
  const base = useMemo<Omit<Datos, 'oculto' | 'conexion'>>(() => {
    const mapaActivos = new Map(estado.activos.map((a) => [a.id, a]));
    const p = calcPosiciones(estado.operaciones, mapaActivos, estado.precios);
    const w = calcPesos(p.posiciones, estado.objetivos);
    const decimales = new Map<number, { tit: number; precio: number; manual: boolean }>();
    for (const o of estado.operaciones) {
      const x = decimales.get(o.activo_id) ?? { tit: 0, precio: 2, manual: false };
      if (o.cantidad) x.tit = Math.max(x.tit, decimalesDe(o.cantidad));
      if (o.precio && !o.precio_calculado && o.motivo !== 'split' && o.motivo !== 'contrasplit') x.precio = Math.max(x.precio, decimalesDe(o.precio));
      decimales.set(o.activo_id, x);
    }
    for (const a of estado.activos) {
      if (a.decimales_precio == null) continue;
      const x = decimales.get(a.id) ?? { tit: 4, precio: 2, manual: true };
      x.precio = a.decimales_precio; x.manual = true;
      decimales.set(a.id, x);
    }
    const fTit = (id: number, v: number) => tapar(fijo(v, decimales.get(id)?.tit ?? 4));
    const fPrecio = (id: number, v: number) => fijo(v, decimales.get(id)?.precio ?? 4);
    return { ...estado, recargar, refrescar, mapaActivos, calc: { ...p, ...w }, decimales, fTit, fPrecio };
  }, [estado, recargar, refrescar]);
  const valor = useMemo<Datos>(() => ({ ...base, oculto, conexion }), [base, oculto, conexion]);

  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

export function useDatos() {
  const d = useContext(Ctx);
  if (!d) throw new Error('useDatos fuera de ProveedorDatos');
  return d;
}
