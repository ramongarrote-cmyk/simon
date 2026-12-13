import { router, type Href } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Linking, Platform, Pressable, View } from 'react-native';
import { bienesExtranjero, fueraDeBanda, preciosViejos } from '../lib/analisis';
import { useDatos } from '../lib/datos';
import { fechaCorta, hoy, pct } from '../lib/formato';
import { supabase } from '../lib/supabase';
import { NOMBRE_PATA } from '../lib/tipos';
import { VERSION } from '../version';
import { T, Tarjeta, useTema } from './ui';

interface Aviso { texto: string; ruta?: Href; grave?: boolean; accion?: () => void }

const numero = (v: string) => Number(/v(\d+)/.exec(v)?.[1] ?? 0);

/** APK mas reciente del bucket "apk" (simon-vNN.apk) si es mas nueva que la instalada. Solo en Android. */
function useApkNueva() {
  const [apk, setApk] = useState<{ nombre: string; version: number } | null>(null);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    supabase.storage.from('apk').list('', { limit: 100 }).then(({ data }) => {
      const ult = (data ?? []).map((f) => ({ nombre: f.name, version: numero(f.name) }))
        .filter((f) => f.nombre.endsWith('.apk')).sort((a, b) => b.version - a.version)[0];
      if (ult && ult.version > numero(VERSION)) setApk(ult);
    });
  }, []);
  return apk;
}

/** Abre la descarga de la APK con una URL firmada (10 min); Android la baja y ofrece instalarla. */
async function descargarApk(nombre: string) {
  const { data, error } = await supabase.storage.from('apk').createSignedUrl(nombre, 600, { download: nombre });
  if (!error && data) Linking.openURL(data.signedUrl);
}

const MESES_NOMBRE = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/**
 * Patrimonio neto: desde el dia 3 de cada mes, si se usan los saldos (hay alguno anotado) y falta la foto del mes
 * anterior, devuelve ese mes ('aaaa-mm-01'). Sin ella, sus flujos se juntan con el mes siguiente y se pierde el detalle.
 */
function useSaldosPendientes(hoyStr: string) {
  const [mes, setMes] = useState<string | null>(null);
  useEffect(() => {
    const [y, m, dia] = hoyStr.split('-').map(Number);
    if (dia < 3) return;
    const anterior = m === 1 ? `${y - 1}-12-01` : `${y}-${String(m - 1).padStart(2, '0')}-01`;
    Promise.all([
      supabase.from('pat_saldos').select('mes').limit(1),
      supabase.from('pat_saldos').select('mes').eq('mes', anterior).limit(1),
    ]).then(([alguno, ese]) => {
      if (alguno.error || ese.error) return;   // base sin patrimonio neto: no se avisa
      if ((alguno.data ?? []).length && !(ese.data ?? []).length) setMes(anterior);
    });
  }, [hoyStr]);
  return mes;
}

/** Avisos que piden hacer algo: cobros por confirmar, bandas, precios viejos, rebalanceo y 720. */
export function Avisos() {
  const t = useTema();
  const d = useDatos();
  const [hoyStr] = useState(() => hoy());
  const apk = useApkNueva();
  const saldosMes = useSaldosPendientes(hoyStr);
  const avisos = useMemo(() => {
    const a: Aviso[] = [];
    if (apk) a.push({ texto: `Hay una versión nueva de la app (v${apk.version}; tienes ${VERSION}). Toca para descargarla e instalarla.`, grave: true, accion: () => descargarApk(apk.nombre) });
    if (saldosMes) a.push({ texto: `Faltan los saldos de ${MESES_NOMBRE[Number(saldosMes.slice(5, 7)) - 1]} en Patrimonio neto. Toca para anotarlos.`, ruta: '/patrimonio' });
    if (d.pendientes.length) a.push({ texto: `${d.pendientes.length} dividendo${d.pendientes.length > 1 ? 's' : ''} por confirmar: indica lo que te llegó a la cuenta.`, ruta: '/dividendos', grave: true });
    for (const p of fueraDeBanda(d.calc.patas, d.objetivos))
      a.push({ texto: `${NOMBRE_PATA[p.pata]} fuera de banda: ${pct(p.peso)} frente a ${pct(p.objetivo)}. Toca rebalancear.`, ruta: '/sistema', grave: true });
    const mes = Number(d.config.rebalanceo?.mes ?? 0), mesHoy = Number(hoyStr.slice(5, 7));
    if (mes && mesHoy === mes) a.push({ texto: 'Este mes toca el rebalanceo anual.', ruta: '/sistema' });
    else if (mes && (mesHoy % 12) + 1 === mes) a.push({ texto: 'El mes que viene toca el rebalanceo anual.', ruta: '/sistema' });
    const { viejos } = preciosViejos(d.calc.posiciones.filter((p) => p.activo.simbolo_precio), hoyStr);
    if (viejos.length) a.push({ texto: `Precio sin actualizar: ${viejos.slice(0, 3).map((v) => `${v.pos.activo.nombre} (${fechaCorta(v.pos.fecha_precio!)})`).join(', ')}${viejos.length > 3 ? ` y ${viejos.length - 3} más` : ''}.`, ruta: '/posiciones' });
    const ext = bienesExtranjero(d.operaciones, d.cuentas, d.plataformas, d.mapaActivos, d.precios, d.titulares);
    for (const x of ext) if (x.valores > 50000 || x.cripto > 50000) a.push({ texto: `${x.persona} supera 50.000 € en el extranjero: revisa el Modelo 720/721.`, ruta: '/fiscal', grave: true });
    return a;
  }, [d, hoyStr, apk, saldosMes]);

  if (!avisos.length) return null;
  return (
    <Tarjeta titulo="Avisos">
      {avisos.map((x, i) => (
        <Pressable key={i} onPress={() => (x.accion ? x.accion() : x.ruta && router.push(x.ruta))}>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
            <T color={x.grave ? t.mal : t.acento}>●</T>
            <View style={{ flex: 1 }}><T tam={14}>{x.texto}</T></View>
            {x.accion ? <T color={t.suave}>⤓</T> : x.ruta ? <T color={t.suave}>›</T> : null}
          </View>
        </Pressable>
      ))}
    </Tarjeta>
  );
}
