import { useEffect, useMemo, useState } from 'react';
import { Alert } from '../lib/aviso';
import { entregarPdf } from '../lib/compartir';
import { useDatos } from '../lib/datos';
import { eur, fechaCorta, hoy, signo } from '../lib/formato';
import { activosEn, cierresDudosos, fechaInforme, informePosiciones, pdfInforme } from '../lib/informe';
import { supabase, todas } from '../lib/supabase';
import { Boton, Chips, Fila, T, Tarjeta, useTema } from './ui';

type Cierres = Map<number, { fecha: string; precio: number }>;
interface FilaPrecio { activo_id: number; fecha: string; precio: number | null }

/** Ultimo precio en euros de cada activo hasta la fecha (incluida). Los que no tienen ninguno no salen. */
async function leerCierres(ids: number[], fecha: string): Promise<Cierres> {
  const res: Cierres = new Map();
  if (!ids.length) return res;
  const desde = new Date(Date.parse(fecha) - 15 * 864e5).toISOString().slice(0, 10);
  const recientes = await todas<FilaPrecio>((a, b) => supabase.from('precios_eur').select('activo_id,fecha,precio').in('activo_id', ids)
    .gte('fecha', desde).lte('fecha', fecha).order('fecha').order('activo_id').range(a, b));
  for (const p of recientes) if (p.precio != null) res.set(p.activo_id, { fecha: p.fecha, precio: Number(p.precio) });
  // Los que no cotizaron en esos dias: su ultimo precio anterior, si lo hay
  await Promise.all(ids.filter((id) => !res.has(id)).map(async (id) => {
    const { data, error } = await supabase.from('precios_eur').select('activo_id,fecha,precio').eq('activo_id', id)
      .lt('fecha', desde).order('fecha', { ascending: false }).limit(1);
    if (error) throw new Error(error.message);
    const p = (data as FilaPrecio[] | null)?.[0];
    if (p?.precio != null) res.set(id, { fecha: p.fecha, precio: Number(p.precio) });
  }));
  return res;
}

/** Tarjeta de Fiscal: informe en PDF con las posiciones a 31 de diciembre del año que se elija. */
export function InformeAnual() {
  const t = useTema();
  const d = useDatos();
  const dia = hoy();
  const esteAnio = Number(dia.slice(0, 4));
  const primero = d.operaciones.reduce((m, o) => Math.min(m, Number(o.fecha.slice(0, 4))), esteAnio);
  const anios = Array.from({ length: esteAnio - primero + 1 }, (_, i) => esteAnio - i);
  const [elegido, setElegido] = useState<number | null>(null);
  // Por defecto, el ultimo año cerrado
  const anio = elegido ?? Math.max(primero, esteAnio - 1);
  const fecha = fechaInforme(anio, dia);
  const ids = useMemo(() => activosEn(d.operaciones, fecha), [d.operaciones, fecha]);
  const [intento, setIntento] = useState(0);
  const pedido = `${fecha}|${ids.join(',')}|${d.actualizado}|${intento}`;
  const [leido, setLeido] = useState<{ pedido: string; cierres?: Cierres; error?: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);

  // Los precios se leen al elegir el año, no al pulsar: asi el PDF sale al momento (Safari lo exige para compartir)
  useEffect(() => {
    let vivo = true;
    leerCierres(ids, fecha).then((cierres) => { if (vivo) setLeido({ pedido, cierres }); })
      .catch((e: any) => { if (vivo) setLeido({ pedido, error: String(e?.message ?? e) }); });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `pedido` resume ids, fecha y la version de los datos
  }, [pedido]);

  const actual = leido?.pedido === pedido ? leido : null;
  const inf = useMemo(() => (actual?.cierres ? informePosiciones({
    anio, hoy: dia, ops: d.operaciones, activos: d.mapaActivos, titulares: d.titulares, cierres: actual.cierres,
  }) : null), [actual, anio, dia, d.operaciones, d.mapaActivos, d.titulares]);
  const n = inf?.grupos.reduce((s, g) => s + g.posiciones.length, 0) ?? 0;
  const dudosos = inf ? cierresDudosos(inf) : null;

  async function generar() {
    if (!inf) return;
    setOcupado(true);
    try {
      const bytes = pdfInforme(inf, dia, (id) => d.decimales.get(id) ?? { tit: 4, precio: 2 });
      await entregarPdf(bytes, `posiciones-${inf.provisional ? inf.fecha : anio}.pdf`, `Posiciones ${anio}`);
    } catch (e: any) {
      Alert.alert('No se ha podido generar el informe', String(e?.message ?? e));
    } finally { setOcupado(false); }
  }

  return (
    <Tarjeta titulo="Informe de posiciones a fin de año (PDF)">
      <Chips opciones={anios.map((y) => ({ valor: y, texto: String(y) }))} valor={anio} onCambio={setElegido} />
      {actual?.error ? <>
        <T tam={13} color={t.mal}>No se han podido leer los precios de cierre: {actual.error}</T>
        <Boton texto="Reintentar" secundario onPress={() => setIntento((x) => x + 1)} />
      </> : !inf ? <T tam={13} suave>Leyendo los precios de cierre…</T> : <>
        <Fila izq={inf.provisional ? `Hoy, ${fechaCorta(inf.fecha)} (año en curso)` : `A 31 de diciembre de ${anio}`}
          sub={n ? `${n} ${n === 1 ? 'posición' : 'posiciones'} · plusvalía fiscal ${signo(inf.totales.ganancia, eur(inf.totales.ganancia))}` : 'Sin posiciones abiertas'}
          der={eur(inf.totales.valor)} />
        {dudosos?.sinCierre.length ? <T tam={12} color={t.mal}>Sin precio de cierre guardado (se usa el de la última orden y el informe lo señala): {dudosos.sinCierre.map((p) => p.activo.nombre).join(', ')}.</T> : null}
        {dudosos?.atrasados.length ? <T tam={12} color={t.mal}>Con un cierre atrasado (el informe lo señala): {dudosos.atrasados.map((p) => p.activo.nombre).join(', ')}.</T> : null}
        <Boton texto={`Generar PDF de ${anio}`} onPress={generar} deshabilitado={ocupado || !n} />
      </>}
      <T tam={12} suave>Lo que tenías ese día, reconstruido desde las órdenes y valorado al último cierre hasta esa fecha, con el coste de entrada y el fiscal. El PDF lleva las cifras visibles aunque en pantalla estén ocultas.</T>
    </Tarjeta>
  );
}
