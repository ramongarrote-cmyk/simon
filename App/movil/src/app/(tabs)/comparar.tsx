import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Campo, Chips, Fila, Grafico, Pantalla, T, Tarjeta, useTema } from '../../components/ui';
import { comparar, type Punto } from '../../lib/comparar';
import { useDatos } from '../../lib/datos';
import { fechaCorta, pct } from '../../lib/formato';
import { supabase, todas } from '../../lib/supabase';

/** 'a:<id>' = activo de la app; 'y:<SIMBOLO>' = serie de Yahoo. */
type Fuente = string;
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
const PERIODOS = [{ valor: 12, texto: '1 año' }, { valor: 36, texto: '3 años' }, { valor: 60, texto: '5 años' }, { valor: 120, texto: '10 años' }, { valor: 0, texto: 'Todo' }];
const num1 = (v: number) => v.toLocaleString('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

async function cargarSerie(f: Fuente): Promise<{ puntos: Punto[]; nombre?: string }> {
  if (f.startsWith('a:')) {
    const id = Number(f.slice(2));
    const filas = await todas<{ fecha: string; precio: number }>((a, b) => supabase.from('precios_eur').select('fecha,precio').eq('activo_id', id).order('fecha').range(a, b));
    return { puntos: filas.map((x) => ({ fecha: x.fecha, precio: Number(x.precio) })) };
  }
  const sim = f.slice(2);
  const { error: e } = await supabase.rpc('pedir_serie', { sim });
  if (e) throw new Error(e.message);
  for (let i = 0; i < 10; i++) {
    const { data: st, error: e2 } = await supabase.rpc('guardar_serie', { sim });
    if (e2) throw new Error(e2.message);
    if (st === 'ok' || st === 'sin_peticion') break;
    if (st === 'error') throw new Error(`Yahoo no tiene datos de «${sim}».`);
    await espera(2000);
  }
  const { data, error: e3 } = await supabase.from('series_externas').select('nombre,datos').eq('simbolo', sim).maybeSingle();
  if (e3) throw new Error(e3.message);
  return { puntos: ((data?.datos ?? []) as [string, number][]).map(([fecha, precio]) => ({ fecha, precio: Number(precio) })), nombre: data?.nombre ?? sim };
}

function Selector({ titulo, valor, onCambio, color }: { titulo: string; valor: Fuente | null; onCambio: (f: Fuente, nombre: string) => void; color: string }) {
  const t = useTema();
  const d = useDatos();
  const [txt, setTxt] = useState('');
  const [mercados, setMercados] = useState<{ simbolo: string; nombre: string }[]>([]);
  useEffect(() => { supabase.from('mercados').select('simbolo,nombre').order('orden').then(({ data }) => setMercados((data ?? []) as any[])); }, []);
  const tenidos = new Set(d.calc.posiciones.map((p) => p.activo.id));
  const q = txt.trim().toLowerCase();
  const opciones = q.length < 2 ? [] : [
    ...d.activos.filter((a) => a.nombre.toLowerCase().includes(q) || (a.isin ?? '').toLowerCase().includes(q) || (a.simbolo_precio ?? '').toLowerCase().includes(q))
      .sort((a, b) => Number(tenidos.has(b.id)) - Number(tenidos.has(a.id)) || a.nombre.localeCompare(b.nombre))
      .slice(0, 8).map((a) => ({ f: `a:${a.id}`, nombre: a.nombre, sub: tenidos.has(a.id) ? 'en cartera' : 'activo de la app' })),
    ...(/^[A-Za-z0-9.^=_-]{1,24}$/.test(txt.trim()) ? [{ f: `y:${txt.trim().toUpperCase()}`, nombre: `Símbolo de Yahoo «${txt.trim().toUpperCase()}»`, sub: 'se descarga y se pasa a euros' }] : []),
  ];
  return (
    <View style={{ gap: 6 }}>
      <T tam={13} peso="600" color={color}>{titulo}</T>
      <Chips opciones={mercados.map((m) => ({ valor: `y:${m.simbolo}`, texto: m.nombre }))} valor={valor}
        onCambio={(v) => onCambio(v, mercados.find((m) => `y:${m.simbolo}` === v)?.nombre ?? v.slice(2))} />
      <Campo etiqueta="O busca un activo o un símbolo de Yahoo" value={txt} onChangeText={setTxt} placeholder="p. ej. Groupama, AXA, SI=F" autoCapitalize="none" />
      {opciones.map((o) => (
        <Pressable key={o.f} onPress={() => { onCambio(o.f, o.nombre); setTxt(''); }}>
          <Fila izq={<T tam={14} color={o.f === valor ? t.acento : t.texto}>{o.nombre}</T>} der={<T tam={12} suave>{o.sub}</T>} />
        </Pressable>
      ))}
    </View>
  );
}

export default function Comparar() {
  const t = useTema();
  const colorA = t.acento, colorB = '#d98c2b';
  const [fa, setFa] = useState<{ f: Fuente; nombre: string } | null>(null);
  const [fb, setFb] = useState<{ f: Fuente; nombre: string } | null>(null);
  const [sa, setSa] = useState<Punto[] | null>(null);
  const [sb, setSb] = useState<Punto[] | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [meses, setMeses] = useState(36);
  const [ancho, setAncho] = useState(0);
  const [toque, setToque] = useState<number | null>(null);

  useEffect(() => {
    let vivo = true;
    async function ir(sel: { f: Fuente; nombre: string } | null, set: (p: Punto[] | null) => void, setN: (x: { f: Fuente; nombre: string }) => void) {
      if (!sel) { set(null); return; }
      const r = await cargarSerie(sel.f);
      if (!vivo) return;
      set(r.puntos);
      if (r.nombre && sel.f.startsWith('y:') && sel.nombre === sel.f.slice(2)) setN({ ...sel, nombre: r.nombre });
    }
    Promise.all([ir(fa, setSa, setFa), ir(fb, setSb, setFb)])
      .catch((e) => vivo && setError(e.message))
      .finally(() => vivo && setCargando(false));
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fa?.f, fb?.f]);

  function iniciar() { setError(null); setCargando(true); setToque(null); }
  const r = useMemo(() => (sa && sb ? comparar(sa, sb, meses) : null), [sa, sb, meses]);
  const sel = r && toque != null && toque < r.fechas.length ? toque : null;
  const nA = fa?.nombre ?? 'A', nB = fb?.nombre ?? 'B';

  return (
    <Pantalla>
      <Tarjeta titulo="Qué comparas">
        <Selector titulo={`A: ${fa?.nombre ?? 'elige uno'}`} valor={fa?.f ?? null} onCambio={(f, nombre) => { iniciar(); setFa({ f, nombre }); }} color={colorA} />
        <Selector titulo={`B: ${fb?.nombre ?? 'elige otro'}`} valor={fb?.f ?? null} onCambio={(f, nombre) => { iniciar(); setFb({ f, nombre }); }} color={colorB} />
        <T tam={12} suave>Todo en euros (lo que cotiza en dólares se convierte con el cambio de cada día; esas series empiezan en 2016). Se comparan solo los días en que hay precio de los dos.</T>
      </Tarjeta>

      {cargando ? <Tarjeta><T suave>Cargando precios…</T></Tarjeta> : null}
      {error ? <Tarjeta><T color={t.mal}>{error}</T></Tarjeta> : null}
      {!cargando && sa && sb && !r ? <Tarjeta><T suave>No hay suficientes fechas en común entre los dos.</T></Tarjeta> : null}

      {r ? <>
        <Tarjeta titulo={`Evolución (base 100) · desde ${fechaCorta(r.fechas[0])}`}>
          <Chips opciones={PERIODOS} valor={meses} onCambio={(v) => { setMeses(v); setToque(null); }} />
          <View onLayout={(e) => setAncho(e.nativeEvent.layout.width)}>
            <Grafico ancho={ancho} alto={200} unidad="" desdeCero={false} fechas={r.fechas} seleccion={sel} onToque={setToque}
              series={[{ puntos: r.baseA, color: colorA }, { puntos: r.baseB, color: colorB }]} />
          </View>
          {sel != null ? (
            <T tam={13}>{fechaCorta(r.fechas[sel])}: <T tam={13} color={colorA}>A {num1(r.baseA[sel])}</T> · <T tam={13} color={colorB}>B {num1(r.baseB[sel])}</T> · A/B {num1(r.ratio[sel])}</T>
          ) : <T tam={12} suave>Toca la gráfica para ver un día concreto.</T>}
          <T tam={13} peso="600">A frente a B (A/B, base 100)</T>
          <Grafico ancho={ancho} alto={120} unidad="" desdeCero={false} fechas={r.fechas} seleccion={sel} onToque={setToque}
            series={[{ puntos: r.ratio, color: t.texto }]} />
          <T tam={12} suave>Si la línea sube, A lo está haciendo mejor que B en ese tramo; si baja, peor.</T>
        </Tarjeta>

        <Tarjeta titulo="Números del periodo">
          <View style={{ flexDirection: 'row' }}>
            <View style={{ flex: 1.4 }} />
            <View style={{ flex: 1, alignItems: 'flex-end' }}><T tam={12} peso="600" color={colorA}>A</T></View>
            <View style={{ flex: 1, alignItems: 'flex-end' }}><T tam={12} peso="600" color={colorB}>B</T></View>
          </View>
          {([
            ['Rentabilidad total', r.a.total, r.b.total],
            ['Rentabilidad anual', r.a.anual, r.b.anual],
            ['Volatilidad anual', r.a.volatilidad, r.b.volatilidad],
            ['Peor caída', r.a.caida, r.b.caida],
          ] as [string, number, number][]).map(([k, x, y]) => (
            <View key={k} style={{ flexDirection: 'row', paddingVertical: 3 }}>
              <View style={{ flex: 1.4 }}><T tam={13}>{k}</T></View>
              <View style={{ flex: 1, alignItems: 'flex-end' }}><T tam={13}>{pct(x)}</T></View>
              <View style={{ flex: 1, alignItems: 'flex-end' }}><T tam={13}>{pct(y)}</T></View>
            </View>
          ))}
          <Fila izq="Diferencia anual (A − B)" der={`${Math.round((r.a.anual - r.b.anual) * 10000)} pb`}
            colorDer={r.a.anual >= r.b.anual ? t.bien : t.mal} sub="Puntos básicos al año: 100 pb = 1 %. Útil para comparar monetarios o fondos parecidos." />
          {r.correlacion != null ? <Fila izq="Correlación" der={r.correlacion.toLocaleString('es-ES', { maximumFractionDigits: 2 })}
            sub="1: se mueven igual · 0: no tienen que ver · −1: van al revés" /> : null}
          <T tam={12} suave>{`${nA} frente a ${nB}. Son precios, no incluyen dividendos repartidos: un ETF o acción que reparte parece peor de lo que ha sido frente a uno que acumula.`}</T>
        </Tarjeta>
      </> : null}
    </Pantalla>
  );
}
