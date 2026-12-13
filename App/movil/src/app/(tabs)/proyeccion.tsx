import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Alert } from '../../lib/aviso';
import { Boton, Campo, Chips, COLOR_PATA_TEXTO, Fila, Grafico, marcasTiempo, Pantalla, T, Tarjeta, useTema } from '../../components/ui';
import { carteraEsperada, HIPOTESIS_DEFECTO, proyectar, type Hipotesis } from '../../lib/analisis';
import { HISTORICO_MENSUAL } from '../../lib/historico';
import { useDatos } from '../../lib/datos';
import { eur, leerNumero, pct } from '../../lib/formato';
import { supabase } from '../../lib/supabase';
import { NOMBRE_PATA, PATAS, type Pata } from '../../lib/tipos';

/** Aportacion unica: importe y fecha 'mm/aaaa'; null si falta algo o la fecha no es valida. */
function leerUnica(importeTxt: string, fechaTxt: string) {
  const importe = leerNumero(importeTxt), m = fechaTxt.trim().match(/^(\d{1,2})\s*[/.-]\s*(\d{4})$/);
  if (!importe || !m) return null;
  const mes = Number(m[1]), anio = Number(m[2]);
  return mes >= 1 && mes <= 12 ? { anio, mes, importe } : null;
}
const txt = (v: number) => String(Math.round(v * 1000) / 10).replace('.', ',');

export default function Proyeccion() {
  const t = useTema();
  const d = useDatos();
  const [ancho, setAncho] = useState(0);
  const [toque, setToque] = useState<number | null>(null);
  const [ambito, setAmbito] = useState<'sistema' | 'cartera'>('cartera');
  const [historia, setHistoria] = useState<{ fecha: string; valor: number; aportado: number }[]>([]);
  const [hoyMs] = useState(() => Date.now());
  const [mensualTxt, setMensualTxt] = useState(String(d.config.aportacion?.importe_mensual ?? 0));
  const [anios, setAnios] = useState(20);
  const [inflTxt, setInflTxt] = useState('2,5');
  const [real, setReal] = useState(true);
  // Modelo de rentabilidades: curva normal con las hipotesis, o la historia real remuestreada por bloques de 12 meses
  const [modelo, setModelo] = useState<'normal' | 'historico'>('normal');
  // Fin de las aportaciones y gasto mensual posterior (clave proyeccion_vida en configuracion)
  const vida = d.config.proyeccion_vida ?? {};
  const [paradaTxt, setParadaTxt] = useState('anio_parada' in vida ? String(vida.anio_parada ?? '') : String(new Date(hoyMs).getFullYear() + 6));
  const [gastoTxt, setGastoTxt] = useState(String(vida.gasto_mensual ?? 1000));
  const [unicaTxt, setUnicaTxt] = useState(vida.unica_importe ? String(vida.unica_importe) : '');
  const [unicaFechaTxt, setUnicaFechaTxt] = useState(vida.unica_fecha ?? '');   // mm/aaaa
  // Hipotesis guardadas en configuracion (clave hipotesis_proyeccion); si no hay, el historico 2001-2026
  const aTexto = (h: Hipotesis) => ({
    rent: Object.fromEntries(PATAS.map((k) => [k, txt(h.rent[k])])) as Record<Pata, string>,
    vol: Object.fromEntries(PATAS.map((k) => [k, txt(h.vol[k])])) as Record<Pata, string>,
  });
  const guardadas: Hipotesis | null = d.config.hipotesis_proyeccion?.rent ? d.config.hipotesis_proyeccion : null;
  const [hip, setHip] = useState<Record<'rent' | 'vol', Record<Pata, string>>>(() => aTexto(guardadas ?? HIPOTESIS_DEFECTO));
  const [guardando, setGuardando] = useState(false);

  const inicial = ambito === 'sistema' ? d.calc.total : d.calc.posiciones.reduce((s, p) => s + p.valor, 0);
  const patas = d.calc.patas;
  const { pesos, mu, sigma, res, resNormal, resHist, anualHist } = useMemo(() => {
    const pesos = Object.fromEntries(patas.map((p) => [p.pata, p.objetivo])) as Record<Pata, number>;
    const h: Hipotesis = {
      rent: Object.fromEntries(PATAS.map((k) => [k, (leerNumero(hip.rent[k]) || 0) / 100])) as Record<Pata, number>,
      vol: Object.fromEntries(PATAS.map((k) => [k, (leerNumero(hip.vol[k]) || 0) / 100])) as Record<Pata, number>,
    };
    const { mu, sigma } = carteraEsperada(pesos, h);
    const hoy = new Date(hoyMs);
    const parada = Math.round(leerNumero(paradaTxt));
    const unica = leerUnica(unicaTxt, unicaFechaTxt);
    // Rentabilidad mensual de la cartera en la historia, con los pesos objetivo y rebalanceando cada mes
    const serieHist = HISTORICO_MENSUAL.RV.map((_, m) => PATAS.reduce((s, k) => s + (pesos[k] ?? 0) * HISTORICO_MENSUAL[k][m], 0));
    const base = {
      inicial, mensual: leerNumero(mensualTxt) || 0, anios, mu, sigma, inflacion: (leerNumero(inflTxt) || 0) / 100, deflactar: real,
      anioInicio: hoy.getFullYear(), mesInicio: hoy.getMonth() + 1, anioParada: parada > 0 ? parada : null, gasto: leerNumero(gastoTxt) || 0, unica,
    };
    const resNormal = proyectar(base);
    const resHist = proyectar({ ...base, historico: serieHist });
    const n = serieHist.length;
    const anualHist = n ? Math.pow(serieHist.reduce((p, x) => p * (1 + x), 1), 12 / n) - 1 : 0;
    return { pesos, mu, sigma, res: modelo === 'historico' ? resHist : resNormal, resNormal, resHist, anualHist };
  }, [patas, hip, real, inflTxt, inicial, mensualTxt, anios, hoyMs, paradaTxt, gastoTxt, unicaTxt, unicaFechaTxt, modelo]);
  const hitos = [5, 10, 15, 20, 25, 30, 35, 40].filter((y) => y <= anios);
  const leerHip = (): Hipotesis => ({
    rent: Object.fromEntries(PATAS.map((k) => [k, (leerNumero(hip.rent[k]) || 0) / 100])) as Record<Pata, number>,
    vol: Object.fromEntries(PATAS.map((k) => [k, (leerNumero(hip.vol[k]) || 0) / 100])) as Record<Pata, number>,
  });
  async function guardarHip() {
    setGuardando(true);
    const parada = Math.round(leerNumero(paradaTxt));
    const { error } = await supabase.from('configuracion').upsert([
      { clave: 'hipotesis_proyeccion', valor: leerHip() },
      { clave: 'proyeccion_vida', valor: { anio_parada: parada > 0 ? parada : null, gasto_mensual: leerNumero(gastoTxt) || 0,
        unica_importe: leerNumero(unicaTxt) || 0, unica_fecha: unicaFechaTxt.trim() } },
    ]);
    setGuardando(false);
    if (error) return Alert.alert('No se ha guardado', error.message);
    await d.recargar();
  }

  // Historia real de toda la cartera desde la primera inversion (a fin de cada mes), para enlazar con la proyeccion
  useEffect(() => {
    supabase.rpc('patrimonio').then(({ data }) =>
      setHistoria(((data ?? []) as any[]).map((r) => ({ fecha: r.fecha, valor: Number(r.valor), aportado: Number(r.aportado) }))));
  }, [d.operaciones]);
  const hist = ambito === 'cartera' ? historia : [];
  const MS_ANIO = 365.25 * 864e5;
  const t0 = hist.length ? Date.parse(hist[0].fecha) : hoyMs;
  const tFin = hoyMs + anios * MS_ANIO;
  const xr = (ms: number) => (ms - t0) / Math.max(1, tFin - t0);
  const aportadoHoy = hist.length ? hist.at(-1)!.aportado : inicial;
  const aportadoFut = res.map((r) => aportadoHoy + (r.aportado - inicial));
  const xsFut = res.map((r) => xr(hoyMs + r.anio * MS_ANIO));
  const xsHist = hist.map((h) => xr(Date.parse(h.fecha)));
  // Primera serie invisible = historia + mediana: sirve para elegir el punto al tocar (pasado mensual, futuro anual)
  const series = [
    { puntos: [...hist.map((h) => h.valor), ...res.map((r) => r.p50)], xs: [...xsHist, ...xsFut], color: 'transparent' },
    ...(hist.length ? [
      { puntos: hist.map((h) => h.valor), xs: xsHist, color: t.texto },
      { puntos: hist.map((h) => h.aportado), xs: xsHist, color: t.suave, discontinua: true },
    ] : []),
    { puntos: res.map((r) => r.p90), xs: xsFut, color: t.bien },
    { puntos: res.map((r) => r.p50), xs: xsFut, color: t.acento },
    { puntos: res.map((r) => r.p10), xs: xsFut, color: t.mal },
    { puntos: aportadoFut, xs: xsFut, color: t.suave, discontinua: true },
  ];
  const nTotal = hist.length + res.length;
  const sel = toque != null && toque < nTotal ? toque : null;
  const anioHoy = new Date(hoyMs).getFullYear();
  const detalle = sel == null ? null : sel < hist.length
    ? { titulo: `${hist[sel].fecha.slice(8, 10)}/${hist[sel].fecha.slice(5, 7)}/${hist[sel].fecha.slice(0, 4)} · real`,
        filas: [['Valor', hist[sel].valor], ['Aportado', hist[sel].aportado]] as [string, number][], extra: '' }
    : (() => {
        const y = sel - hist.length, r = res[y];
        return { titulo: y === 0 ? 'Hoy' : `Diciembre ${anioHoy + y} · dentro de ${y} año${y === 1 ? '' : 's'}`,
          filas: [['Bueno', r.p90], ['Mediano', r.p50], ['Malo', r.p10], ['Aportado neto', aportadoFut[y]]] as [string, number][],
          extra: r.sinDinero > 0 ? `Sin dinero en ${Math.round(r.sinDinero * 100)} % de los escenarios` : '' };
      })();

  return (
    <Pantalla cargando={d.cargando}>
      <Tarjeta titulo="Hipótesis">
        <Chips opciones={[{ valor: 'sistema', texto: 'Sistema' }, { valor: 'cartera', texto: 'Toda la cartera' }]} valor={ambito} onCambio={setAmbito} />
        <Fila izq="Punto de partida" der={eur(inicial)} />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Campo etiqueta="Aportación mensual (€)" value={mensualTxt} onChangeText={setMensualTxt} keyboardType="decimal-pad" />
          <Campo etiqueta="Inflación (%)" value={inflTxt} onChangeText={setInflTxt} keyboardType="decimal-pad" />
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Campo etiqueta="Dejo de aportar en (año)" value={paradaTxt} onChangeText={setParadaTxt} keyboardType="number-pad" />
          <Campo etiqueta="Gasto después (€/mes de hoy)" value={gastoTxt} onChangeText={setGastoTxt} keyboardType="decimal-pad" />
        </View>
        <T tam={12} suave>{Math.round(leerNumero(paradaTxt)) > 0
          ? `La aportación sube con la inflación cada enero. Desde enero de ${Math.round(leerNumero(paradaTxt))} ya no aportas y retiras el gasto, que también sube con la inflación. Deja el año vacío para aportar siempre.`
          : 'Sin año de parada: aportas todos los meses (subiendo con la inflación cada enero) y no retiras nada.'}</T>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Campo etiqueta="Aportación única (€ de hoy)" value={unicaTxt} onChangeText={setUnicaTxt} keyboardType="decimal-pad" placeholder="p. ej. venta de la vivienda" />
          <Campo etiqueta="Fecha (mm/aaaa)" value={unicaFechaTxt} onChangeText={setUnicaFechaTxt} placeholder="06/2030" />
        </View>
        {unicaTxt.trim() && !leerUnica(unicaTxt, unicaFechaTxt)
          ? <T tam={12} color={t.mal}>Pon la fecha como mes/año (por ejemplo 06/2030) para incluir la aportación única.</T>
          : leerUnica(unicaTxt, unicaFechaTxt)
            ? <T tam={12} suave>{`Se suman ${eur(leerNumero(unicaTxt))} de hoy en ${unicaFechaTxt.trim()}, actualizados con la inflación hasta esa fecha.`}</T>
            : null}
        <Chips opciones={[10, 15, 20, 25, 30, 40].map((y) => ({ valor: y, texto: `${y} años` }))} valor={anios} onCambio={setAnios} />
        <Chips opciones={[{ valor: 1, texto: 'En euros de hoy' }, { valor: 0, texto: 'Nominal' }]} valor={real ? 1 : 0} onCambio={(v) => setReal(v === 1)} />
        <Chips opciones={[{ valor: 'normal', texto: 'Con las hipótesis' }, { valor: 'historico', texto: `Repitiendo ${HISTORICO_MENSUAL.desde.slice(0, 4)}-${HISTORICO_MENSUAL.hasta.slice(0, 4)}` }]}
          valor={modelo} onCambio={setModelo} />
        <T tam={12} suave>{modelo === 'historico'
          ? `Cada escenario encadena trozos reales de 12 meses seguidos de ${HISTORICO_MENSUAL.desde.slice(0, 4)}-${HISTORICO_MENSUAL.hasta.slice(0, 4)} (con tus pesos objetivo: ${pct(anualHist)} al año de media), así que repite rachas como 2008 o 2022 tal como fueron. Solo puede repetir lo que ya pasó; las hipótesis de abajo no se usan.`
          : 'Rentabilidades al azar según las hipótesis de abajo (curva normal): las caídas fuertes y seguidas salen menos que en la realidad.'}</T>
        <T tam={13} peso="600">Por pata (%): rentabilidad anualizada esperada · volatilidad anual</T>
        {PATAS.map((k) => (
          <View key={k} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
            <View style={{ width: 90 }}><T color={COLOR_PATA_TEXTO[k]} peso="600" tam={13}>{NOMBRE_PATA[k]} {pct(pesos[k] ?? 0)}</T></View>
            <Campo etiqueta="Rent." value={hip.rent[k]} onChangeText={(v) => setHip({ ...hip, rent: { ...hip.rent, [k]: v } })} keyboardType="decimal-pad" />
            <Campo etiqueta="Volat." value={hip.vol[k]} onChangeText={(v) => setHip({ ...hip, vol: { ...hip.vol, [k]: v } })} keyboardType="decimal-pad" />
          </View>
        ))}
        <Fila izq="Cartera con tus pesos objetivo" der={`${pct(mu)} ± ${pct(sigma)}`}
          sub={`Rentabilidad anualizada esperada (nominal) y volatilidad, rebalanceando: ≈ ${pct(mu - ((leerNumero(inflTxt) || 0) / 100))} por encima de la inflación`} />
        <T tam={12} suave>Por defecto, el histórico 2001-2026 en euros con rentas reinvertidas: MSCI World 6,7 %, oro 10 %, bono a 20 años 4,3 %, monetario 1,4 % (inflación 2,1 %). El oro de esos años fue excepcional y hoy el monetario y los bonos rinden ~2 % y ~3,5 %: puedes probar cifras más prudentes y guardarlas.</T>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}><Boton texto={guardando ? 'Guardando…' : 'Guardar hipótesis'} onPress={guardarHip} deshabilitado={guardando} /></View>
          <View style={{ flex: 1 }}><Boton texto="Histórico 2001-2026" secundario onPress={() => setHip(aTexto(HIPOTESIS_DEFECTO))} /></View>
        </View>
      </Tarjeta>

      <Tarjeta titulo={`Dentro de ${anios} años`} ampliar={(w, h) => <><Grafico ancho={w} alto={Math.min(h, w)} series={series} seleccion={sel} onToque={setToque} ticksX={marcasTiempo(t0, tFin)}
            vertical={hist.length ? { x: xr(hoyMs), texto: 'hoy' } : undefined} /></>}>
        <View onLayout={(e) => setAncho(e.nativeEvent.layout.width)}>
          <Grafico ancho={ancho} alto={220} series={series} seleccion={sel} onToque={setToque} ticksX={marcasTiempo(t0, tFin)}
            vertical={hist.length ? { x: xr(hoyMs), texto: 'hoy' } : undefined} />
        </View>
        {detalle ? (
          <View style={{ borderWidth: 1, borderColor: t.borde, borderRadius: 8, padding: 8, gap: 2 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <T tam={13} peso="600">{detalle.titulo}</T>
              <Pressable onPress={() => setToque(null)} hitSlop={8}><T tam={12} color={t.acento}>Cerrar</T></Pressable>
            </View>
            {detalle.filas.map(([k, v]) => (
              <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <T tam={13} color={k === 'Bueno' ? t.bien : k === 'Malo' ? t.mal : k === 'Mediano' ? t.acento : k === 'Valor' ? t.texto : t.suave}>{k}</T>
                <T tam={13} peso="600">{eur(v)}</T>
              </View>
            ))}
            {detalle.extra ? <T tam={12} color={t.mal}>{detalle.extra}</T> : null}
          </View>
        ) : <T tam={12} suave>Toca o desliza sobre la gráfica para ver los valores de cada momento.</T>}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {hist.length ? <T tam={12}>— Tu cartera hasta hoy</T> : null}
          <T tam={12} color={t.bien}>— Escenario bueno (9 de cada 10 peor)</T>
          <T tam={12} color={t.acento}>— Mediano</T>
          <T tam={12} color={t.mal}>— Escenario malo (1 de cada 10 peor)</T>
          <T tam={12} suave>- - Aportado neto (aportaciones − gastos)</T>
        </View>
        {hitos.map((y) => {
          const r = res[y];
          const sin = r.sinDinero > 0 ? ` · sin dinero en ${Math.round(r.sinDinero * 100)} % de los escenarios` : '';
          return <Fila key={y} izq={`${y} años`} sub={`Malo ${eur(r.p10)} · bueno ${eur(r.p90)} · aportado neto ${eur(aportadoFut[y])}${sin}`} der={eur(r.p50)} />;
        })}
        <T tam={13} peso="600">Los dos modelos dentro de {anios} años</T>
        {([['Con las hipótesis', resNormal[anios]], ['Repitiendo la historia', resHist[anios]]] as const).map(([k, r]) => (
          <Fila key={k} izq={k} der={eur(r.p50)}
            sub={`Malo ${eur(r.p10)} · bueno ${eur(r.p90)}${r.sinDinero > 0 ? ` · sin dinero en ${Math.round(r.sinDinero * 100)} %` : ''}`} />
        ))}
        <T tam={12} suave>1.000 simulaciones mensuales{modelo === 'historico' ? ' con trozos de la historia real' : ' con rentabilidades aleatorias según las hipótesis'}{real ? ', descontando la inflación' : ''}. Es una horquilla orientativa, no una previsión: cambia las hipótesis para ver su efecto.{hist.length ? ' La parte de la izquierda es tu historia real desde la primera inversión (valor y dinero aportado a fin de cada mes).' : ''}</T>
      </Tarjeta>
    </Pantalla>
  );
}
