import { useRef, useState, type ReactNode } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ActivityIndicator, Modal, Platform, Pressable, RefreshControl, ScrollView, useWindowDimensions, StyleSheet, Text, TextInput, View, useColorScheme, type TextInputProps, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { cifrasOcultas, TAPA, tapar } from '../lib/formato';

export const PALETA = {
  claro: { fondo: '#F4F5F7', tarjeta: '#FFFFFF', texto: '#16181D', suave: '#6B7280', borde: '#E3E5E8', acento: '#2563EB', bien: '#15803D', mal: '#B91C1C', chip: '#EEF2FF' },
  oscuro: { fondo: '#0F1115', tarjeta: '#1A1D23', texto: '#ECEEF1', suave: '#9AA1AC', borde: '#2A2E36', acento: '#60A5FA', bien: '#4ADE80', mal: '#F87171', chip: '#1E2A44' },
};
// Colores de las 4 patas = los 4 botones del logo (Simon). Para texto, el amarillo se oscurece (sobre blanco no se lee).
// Mismos colores y orden que la barra de Simon (RV, ORO, RF, CASH): verde, amarillo, azul, rojo.
export const COLOR_PATA: Record<string, string> = { RV: '#16A34A', ORO: '#FACC15', RF: '#2563EB', CASH: '#DC2626' };
export const COLOR_PATA_TEXTO: Record<string, string> = { ...COLOR_PATA, ORO: '#A16207' };
/** Color legible para escribir texto con el color de una pata (o cualquier color). */
export const tinta = (c: string) => (c === COLOR_PATA.ORO ? COLOR_PATA_TEXTO.ORO : c);
/** Texto sobre una superficie de ese color: oscuro si el color es claro (amarillo), blanco si no. */
const sobre = (c: string) => { const n = parseInt(c.slice(1), 16); const l = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; return l > 0.6 ? '#16181D' : '#fff'; };

export function useTema() {
  return useColorScheme() === 'dark' ? PALETA.oscuro : PALETA.claro;
}

export function Pantalla({ children, cargando, onRefrescar }: { children: ReactNode; cargando?: boolean; onRefrescar?: () => void }) {
  const t = useTema();
  // Deslizar hacia abajo estando arriba del todo = refrescar. En Android/iOS lo hace RefreshControl; en la web
  // (iPhone) RefreshControl no existe, asi que se detecta el gesto a mano.
  const [tiron, setTiron] = useState(0);
  const gesto = useRef({ arriba: true, y0: -1 });
  const UMBRAL = 70;
  const web = Platform.OS === 'web' && onRefrescar;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.fondo }} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }}
      keyboardShouldPersistTaps="handled"
      refreshControl={onRefrescar && Platform.OS !== 'web' ? <RefreshControl refreshing={false} onRefresh={onRefrescar} colors={[t.acento]} tintColor={t.acento} /> : undefined}
      scrollEventThrottle={32}
      onScroll={web ? (e) => { gesto.current.arriba = e.nativeEvent.contentOffset.y <= 0; } : undefined}
      onTouchStart={web ? (e) => { gesto.current.y0 = gesto.current.arriba ? e.nativeEvent.pageY : -1; } : undefined}
      onTouchMove={web ? (e) => { if (gesto.current.y0 >= 0) setTiron(Math.max(0, Math.min(110, (e.nativeEvent.pageY - gesto.current.y0) * 0.6))); } : undefined}
      onTouchEnd={web ? () => { if (tiron >= UMBRAL) onRefrescar!(); gesto.current.y0 = -1; setTiron(0); } : undefined}>
      {tiron > 8 ? (
        <View style={{ height: tiron - 12, alignItems: 'center', justifyContent: 'flex-end' }}>
          <Text style={{ color: t.suave, fontSize: 12 }}>{tiron >= UMBRAL ? '↻ Suelta para actualizar' : '↓ Desliza para actualizar'}</Text>
        </View>
      ) : null}
      {cargando ? <ActivityIndicator color={t.acento} /> : null}
      {children}
      {onRefrescar ? <Boton texto="Recargar datos" secundario onPress={onRefrescar} /> : null}
    </ScrollView>
  );
}

export function Tarjeta({ titulo, children, estilo, ampliar }: {
  titulo?: string; children: ReactNode; estilo?: ViewStyle;
  /** Si se da, aparece un boton para ver el contenido a pantalla completa (recibe el ancho y alto disponibles). */
  ampliar?: (ancho: number, alto: number) => ReactNode;
}) {
  const t = useTema();
  const [grande, setGrande] = useState(false);
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const cab = titulo ? <Text style={{ color: t.suave, fontSize: 13, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5, flex: 1 }}>{titulo}</Text> : null;
  return (
    <View style={[{ backgroundColor: t.tarjeta, borderRadius: 14, padding: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: t.borde, gap: 8 }, estilo]}>
      {ampliar ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {cab ?? <View style={{ flex: 1 }} />}
          <Pressable onPress={() => setGrande(true)} hitSlop={10} accessibilityLabel="Ver a pantalla completa">
            <Ionicons name="expand" size={18} color={t.suave} />
          </Pressable>
        </View>
      ) : cab}
      {children}
      {ampliar && grande ? (
        <Modal visible animationType="fade" onRequestClose={() => setGrande(false)} supportedOrientations={['portrait', 'landscape']}>
          <View style={{ flex: 1, backgroundColor: t.tarjeta, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 8, paddingLeft: insets.left + 12, paddingRight: insets.right + 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
              {cab ?? <View style={{ flex: 1 }} />}
              <Pressable onPress={() => setGrande(false)} hitSlop={12} accessibilityLabel="Cerrar">
                <Ionicons name="close" size={26} color={t.texto} />
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 16 }}>
              {ampliar(width - insets.left - insets.right - 24, Math.max(220, height - insets.top - insets.bottom - 90))}
            </ScrollView>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

export function T({ children, tam = 15, peso, color, suave, alinear }: { children: ReactNode; tam?: number; peso?: '400' | '500' | '600' | '700'; color?: string; suave?: boolean; alinear?: 'left' | 'right' | 'center' }) {
  const t = useTema();
  return <Text style={{ fontSize: tam, fontWeight: peso, color: color ?? (suave ? t.suave : t.texto), textAlign: alinear, fontVariant: ['tabular-nums'] }}>{children}</Text>;
}

export function Fila({ izq, der, sub, colorDer }: { izq: ReactNode; der: ReactNode; sub?: ReactNode; colorDer?: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
      <View style={{ flex: 1 }}>
        {typeof izq === 'string' ? <T>{izq}</T> : izq}
        {sub ? (typeof sub === 'string' ? <T tam={12} suave>{sub}</T> : sub) : null}
      </View>
      {typeof der === 'string' ? <T peso="600" color={colorDer} alinear="right">{der}</T> : der}
    </View>
  );
}

export function Boton({ texto, onPress, secundario, peligro, deshabilitado }: { texto: string; onPress: () => void; secundario?: boolean; peligro?: boolean; deshabilitado?: boolean }) {
  const t = useTema();
  const fondo = secundario ? 'transparent' : peligro ? t.mal : t.acento;
  return (
    <Pressable onPress={onPress} disabled={deshabilitado}
      style={({ pressed }) => ({ backgroundColor: fondo, opacity: deshabilitado ? 0.4 : pressed ? 0.7 : 1, borderRadius: 10, paddingVertical: 12, alignItems: 'center', borderWidth: secundario ? 1 : 0, borderColor: t.borde })}>
      <Text style={{ color: secundario ? t.acento : '#fff', fontWeight: '600', fontSize: 15 }}>{texto}</Text>
    </Pressable>
  );
}

export function Chips<V extends string | number>({ opciones, valor, onCambio }: { opciones: { valor: V; texto: string }[]; valor: V | null; onCambio: (v: V) => void }) {
  const t = useTema();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {opciones.map((o) => {
        const sel = o.valor === valor;
        return (
          <Pressable key={String(o.valor)} onPress={() => onCambio(o.valor)}
            style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: sel ? t.acento : t.chip }}>
            <Text style={{ color: sel ? '#fff' : t.texto, fontSize: 14, fontWeight: sel ? '600' : '400' }}>{o.texto}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Chips de seleccion multiple. */
export function ChipsMulti<V extends string | number>({ opciones, valores, onCambio }: { opciones: { valor: V; texto: string }[]; valores: V[]; onCambio: (v: V[]) => void }) {
  const t = useTema();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {opciones.map((o) => {
        const sel = valores.includes(o.valor);
        return (
          <Pressable key={String(o.valor)} onPress={() => onCambio(sel ? valores.filter((x) => x !== o.valor) : [...valores, o.valor])}
            style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: sel ? t.acento : t.chip }}>
            <Text style={{ color: sel ? '#fff' : t.texto, fontSize: 14, fontWeight: sel ? '600' : '400' }}>{o.texto}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Leyenda pulsable: cada elemento oculta o muestra su serie. */
export function Leyenda({ items, ocultas, onCambio }: { items: { clave: string; texto: string; color: string }[]; ocultas: string[]; onCambio: (o: string[]) => void }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
      {items.map((it) => {
        const oculta = ocultas.includes(it.clave);
        return (
          <Pressable key={it.clave} hitSlop={6} onPress={() => onCambio(oculta ? ocultas.filter((x) => x !== it.clave) : [...ocultas, it.clave])}
            style={{ paddingHorizontal: 8, paddingVertical: 4, opacity: oculta ? 0.35 : 1 }}>
            <Text style={{ color: tinta(it.color), fontSize: 13, fontWeight: '600', textDecorationLine: oculta ? 'line-through' : 'none' }}>— {it.texto}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Campo({ etiqueta, ...props }: TextInputProps & { etiqueta: string }) {
  const t = useTema();
  return (
    <View style={{ gap: 4, flexGrow: 1, flexShrink: 1, flexBasis: 'auto', minWidth: 90 }}>
      <T tam={13} suave>{etiqueta}</T>
      <TextInput placeholderTextColor={t.suave} {...props}
        style={{ borderWidth: 1, borderColor: t.borde, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, color: t.texto, fontSize: 15, backgroundColor: t.fondo }} />
    </View>
  );
}

export function Barra({ partes }: { partes: { valor: number; color: string }[] }) {
  const tot = partes.reduce((s, p) => s + Math.max(0, p.valor), 0) || 1;
  return (
    <View style={{ flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden' }}>
      {partes.map((p, i) => <View key={i} style={{ flex: Math.max(0, p.valor) / tot, backgroundColor: p.color }} />)}
    </View>
  );
}

// ================================================================ Ejes y rejilla comunes
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** Marcas del eje de tiempo entre dos fechas (ms): años, meses o días según el tramo; x entre 0 y 1. */
export function marcasTiempo(t0: number, t1: number, maxMarcas = 6): { x: number; texto: string }[] {
  if (!(t1 > t0)) return [];
  const span = t1 - t0, dia = 864e5;
  const res: { ms: number; texto: string }[] = [];
  const d0 = new Date(t0);
  if (span > 2.5 * 365 * dia) {
    const n = Math.ceil(span / (365.25 * dia) / maxMarcas);
    for (let y = d0.getUTCFullYear() + 1; ; y++) {
      const ms = Date.UTC(y, 0, 1); if (ms > t1) break;
      if ((y - d0.getUTCFullYear() - 1) % n === 0) res.push({ ms, texto: String(y) });
    }
  } else if (span > 50 * dia) {
    const meses = span / (30.44 * dia);
    const paso = [1, 2, 3, 4, 6, 12].find((k) => meses / k <= maxMarcas) ?? 12;
    for (let m = d0.getUTCMonth() + 1, y = d0.getUTCFullYear(); ; m++) {
      if (m > 11) { m = 0; y++; }
      const ms = Date.UTC(y, m, 1); if (ms > t1) break;
      if (m % paso === 0) res.push({ ms, texto: m === 0 ? String(y) : `${MESES_CORTOS[m]}${paso >= 3 ? '' : ` ${String(y).slice(2)}`}` });
    }
  } else {
    const paso = Math.max(1, Math.ceil(span / dia / maxMarcas));
    for (let ms = t0 + paso * dia; ms < t1; ms += paso * dia) {
      const f = new Date(ms); res.push({ ms, texto: `${f.getUTCDate()} ${MESES_CORTOS[f.getUTCMonth()]}` });
    }
  }
  return res.map((r) => ({ x: (r.ms - t0) / span, texto: r.texto }));
}

/**
 * Marcas de tiempo para puntos con fecha: si se da xs (posicion 0-1 de cada punto) se interpola en ella;
 * si no, los puntos estan equiespaciados y la marca va al primer punto con esa fecha o posterior.
 */
export function marcasFechas(fechas: string[], xs?: number[]): { x: number; texto: string }[] {
  const n = fechas.length; if (n < 2) return [];
  const ms = fechas.map((f) => Date.parse(f)); const t0 = ms[0], t1 = ms[n - 1];
  return marcasTiempo(t0, t1).map((m) => {
    const tm = t0 + m.x * (t1 - t0);
    const j = ms.findIndex((v) => v >= tm); if (j < 0) return null;
    return { x: xs ? xs[j] : j / (n - 1), texto: m.texto };
  }).filter((m): m is { x: number; texto: string } => m != null);
}

/** Valores redondos para el eje Y (pasos de 1, 2, 2,5 o 5 × 10^k) que cubren [min, max]. */
function escalaY(min: number, max: number, n = 4) {
  if (!(max > min)) { max = min + (Math.abs(min) || 1); }
  const bruto = (max - min) / n, mag = Math.pow(10, Math.floor(Math.log10(bruto)));
  const paso = ([1, 2, 2.5, 5, 10].find((k) => k * mag >= bruto) ?? 10) * mag;
  const lo = Math.floor(min / paso + 1e-9) * paso, hi = Math.ceil(max / paso - 1e-9) * paso;
  const ticks: number[] = [];
  for (let v = lo; v <= hi + paso * 1e-6; v += paso) ticks.push(Math.abs(v) < paso * 1e-6 ? 0 : v);
  return { min: lo, max: hi, ticks };
}

const fmtEje = (v: number, unidad: '' | '€' | '%' = '') => {
  if (unidad === '%') return `${Math.round(v * 100)} %`;
  if (unidad === '€' && cifrasOcultas() && v !== 0) return `${TAPA} €`;
  const a = Math.abs(v);
  const txt = a >= 1e6 ? `${(v / 1e6).toLocaleString('es-ES', { maximumFractionDigits: 1 })} M` : a >= 1000 ? `${(v / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1 })}k`
    : a >= 10 ? `${Math.round(v)}` : v.toLocaleString('es-ES', { maximumFractionDigits: 2 });
  return unidad ? `${txt} ${unidad}` : txt;
};

/** Ejes de un grafico: margen izquierdo para las etiquetas Y, funciones de posicion y la rejilla dibujada. */
function useEjes({ ancho, alto, min, max, unidad = '', ticksX, arriba = 6, abajo = 18, sinEtiquetasY }: {
  ancho: number; alto: number; min: number; max: number; unidad?: '' | '€' | '%'; ticksX?: { x: number; texto: string }[];
  arriba?: number; abajo?: number; sinEtiquetasY?: boolean;
}) {
  const t = useTema();
  const esc = escalaY(min, max);
  const izq = sinEtiquetasY ? 0 : Math.max(...esc.ticks.map((v) => fmtEje(v, unidad).length)) * 5.8 + 6;
  const h = alto - arriba - abajo, anchoG = ancho - izq;
  const Y = (v: number) => arriba + h * (1 - (v - esc.min) / (esc.max - esc.min || 1));
  const X = (f: number) => izq + f * anchoG;
  const rejilla = (
    <G>
      {esc.ticks.map((v) => (
        <G key={`y${v}`}>
          <Line x1={izq} x2={ancho} y1={Y(v)} y2={Y(v)} stroke={v === 0 && esc.min < 0 ? t.suave : t.borde} strokeWidth={1}
            strokeDasharray={v === 0 && esc.min < 0 ? '3 3' : undefined} />
          {sinEtiquetasY ? null : <SvgText x={izq - 4} y={Y(v) + 3.5} fontSize={10} fill={t.suave} textAnchor="end">{fmtEje(v, unidad)}</SvgText>}
        </G>
      ))}
      {(ticksX ?? []).filter((m) => m.x > 0.02 && m.x < 0.98).map((m, k) => (
        <G key={`x${k}`}>
          <Line x1={X(m.x)} x2={X(m.x)} y1={arriba} y2={arriba + h} stroke={t.borde} strokeWidth={1} />
          <SvgText x={X(m.x)} y={alto - 4} fontSize={10} fill={t.suave} textAnchor="middle">{m.texto}</SvgText>
        </G>
      ))}
      <Line x1={izq} x2={izq} y1={arriba} y2={arriba + h} stroke={t.borde} strokeWidth={1} />
    </G>
  );
  return { X, Y, izq, anchoG, h, arriba, rejilla, min: esc.min, max: esc.max };
}

/** Etiquetas de inicio y fin del eje X cuando no hay marcas de tiempo. */
function Extremos({ etiquetas, izq, ancho, alto }: { etiquetas?: [string, string]; izq: number; ancho: number; alto: number }) {
  const t = useTema();
  if (!etiquetas) return null;
  return <>
    <SvgText x={izq} y={alto - 4} fontSize={10} fill={t.suave}>{etiquetas[0]}</SvgText>
    <SvgText x={ancho} y={alto - 4} fontSize={10} fill={t.suave} textAnchor="end">{etiquetas[1]}</SvgText>
  </>;
}

// ================================================================ Graficos
/**
 * Areas apiladas: base (dinero aportado) desde 0 y, encima, la diferencia hasta el valor
 * (verde si se gana, rojo si se pierde). Eje Y desde 0.
 */
/** Capa tactil sobre un grafico: tocar o deslizar el dedo elige el punto mas cercano en horizontal. */
function Tocable({ px, onToque, onSoltar, children }: { px: number[]; onToque?: (j: number) => void; onSoltar?: () => void; children: ReactNode }) {
  if (!onToque) return <>{children}</>;
  const elegir = (x: number) => {
    let mejor = -1, dist = Infinity;
    px.forEach((p, j) => { const d = Math.abs(p - x); if (d < dist) { dist = d; mejor = j; } });
    if (mejor >= 0) onToque(mejor);
  };
  return (
    <View onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true} onResponderTerminationRequest={() => true}
      onResponderGrant={(e) => elegir(e.nativeEvent.locationX)} onResponderMove={(e) => elegir(e.nativeEvent.locationX)}
      onResponderRelease={onSoltar} onResponderTerminate={onSoltar}>
      {children}
    </View>
  );
}

/** Linea vertical y punto del elemento elegido al tocar un grafico. */
function Seleccion({ x, y, arriba, h }: { x: number; y?: number; arriba: number; h: number }) {
  const t = useTema();
  return <G>
    <Line x1={x} x2={x} y1={arriba} y2={arriba + h} stroke={t.texto} strokeWidth={1} strokeDasharray="3 3" />
    {y != null ? <Circle cx={x} cy={y} r={4} fill={t.texto} stroke={t.tarjeta} strokeWidth={1.5} /> : null}
  </G>;
}

export function GraficoAportado({ base: base0, valor: valor0, fechas, alto = 200, ancho, colorBase, etiquetas, antes, seleccion, onToque }: {
  base: number[]; valor: number[]; fechas?: string[]; alto?: number; ancho: number; colorBase: string; etiquetas?: [string, string];
  /** Toque en el grafico: indice del punto original (de fechas/base/valor) mas cercano, y el que esta elegido. */
  seleccion?: number | null; onToque?: (j: number) => void;
  /** Estado justo antes del cambio en cada punto (si se conoce). Sin el, se supone que la ganancia no salta. */
  antes?: ({ base: number; valor: number } | undefined)[];
}) {
  const t = useTema();
  const n0 = Math.min(base0.length, valor0.length);
  const ok = n0 >= 2 && ancho > 0;
  // Eje X por fecha (si se da) y en escalon: cuando cambia lo aportado, salto vertical en esa fecha.
  // Justo antes del salto el valor es el nuevo menos lo aportado ese dia (la ganancia no salta).
  const t0 = fechas && ok ? Date.parse(fechas[0]) : 0; const tn = fechas && ok ? Date.parse(fechas[n0 - 1]) : n0 - 1;
  const pos = (j: number) => (fechas ? Date.parse(fechas[j]) - t0 : j) / Math.max(1, tn - t0);
  const xs: number[] = [], base: number[] = [], valor: number[] = [];
  for (let j = 0; j < n0; j++) {
    const dB = j ? base0[j] - base0[j - 1] : 0;
    if (Math.abs(dB) > 0.005) {
      const a = antes?.[j];
      xs.push(pos(j)); base.push(a ? a.base : base0[j - 1]); valor.push(a ? a.valor : valor0[j] - dB);
    }
    xs.push(pos(j)); base.push(base0[j]); valor.push(valor0[j]);
  }
  const ej = useEjes({ ancho, alto, min: 0, max: Math.max(...base, ...valor, 1), unidad: '€',
    ticksX: fechas && ok ? marcasTiempo(t0, tn) : undefined });
  if (!ok) return null;
  const n = xs.length;
  const x = (j: number) => ej.X(xs[j]);
  const y = (v: number) => ej.Y(Math.max(0, v));
  const areaBase = `M${ej.X(0)},${y(0)} ` + base.map((v, j) => `L${x(j)},${y(v)}`).join(' ') + ` L${x(n - 1)},${y(0)} Z`;
  // Tramos entre aportado y valor, partidos donde se cruzan para colorear bien
  const tramos: { d: string; gana: boolean }[] = [];
  for (let j = 0; j < n - 1; j++) {
    const g0 = valor[j] - base[j], g1 = valor[j + 1] - base[j + 1];
    const seg = (xa: number, xb: number, ba: number, bb: number, va: number, vb: number, gana: boolean) =>
      tramos.push({ d: `M${xa},${y(ba)} L${xb},${y(bb)} L${xb},${y(vb)} L${xa},${y(va)} Z`, gana });
    if (g0 * g1 < 0) {
      const f = g0 / (g0 - g1); const xc = x(j) + f * (x(j + 1) - x(j)); const bc = base[j] + f * (base[j + 1] - base[j]);
      seg(x(j), xc, base[j], bc, valor[j], bc, g0 > 0);
      seg(xc, x(j + 1), bc, base[j + 1], bc, valor[j + 1], g1 > 0);
    } else seg(x(j), x(j + 1), base[j], base[j + 1], valor[j], valor[j + 1], g0 + g1 >= 0);
  }
  const linea = valor.map((v, j) => `${j ? 'L' : 'M'}${x(j)},${y(v)}`).join(' ');
  const pxOrig = Array.from({ length: n0 }, (_, j) => ej.X(pos(j)));
  return (
    <Tocable px={pxOrig} onToque={onToque}>
      <Svg width={ancho} height={alto}>
        <Path d={areaBase} fill={colorBase} fillOpacity={0.55} />
        {tramos.map((s, i) => <Path key={i} d={s.d} fill={s.gana ? t.bien : t.mal} fillOpacity={0.55} />)}
        {ej.rejilla}
        <Path d={linea} stroke={t.texto} strokeWidth={1.5} fill="none" />
        {seleccion != null && seleccion < n0 ? <Seleccion x={pxOrig[seleccion]} y={y(valor0[seleccion])} arriba={ej.arriba} h={ej.h} /> : null}
        {fechas ? null : <Extremos etiquetas={etiquetas} izq={ej.izq} ancho={ancho} alto={alto} />}
      </Svg>
    </Tocable>
  );
}

/**
 * Barras de valores positivos (verde) y negativos (rojo) alrededor de 0.
 * fechas: marcas de tiempo en el eje X; categorias: un texto bajo cada barra (si caben).
 */
export function GraficoBarras({ valores, alto = 140, ancho, etiquetas, seleccion, fechas, categorias, onToque, bocadillo, onSoltar, unidad = '€' }: {
  valores: number[]; alto?: number; ancho: number; etiquetas?: [string, string]; seleccion?: number; fechas?: string[]; categorias?: string[];
  /** Unidad del eje Y: '€' (por defecto) o '%' (valores en tanto por uno: 0,25 = 25 %). */
  unidad?: '€' | '%';
  /** Toque en una barra (indice) y texto del bocadillo que se dibuja sobre la barra elegida (una o dos lineas). */
  onToque?: (i: number) => void; bocadillo?: string[];
  /** Al levantar el dedo (p. ej. para quitar el bocadillo). */
  onSoltar?: () => void;
}) {
  const t = useTema();
  const vals = valores.map((v) => (Number.isFinite(v) ? v : 0));
  const n = vals.length;
  // Escala robusta: si unos pocos valores son muy extremos, se escala a los normales y esos se recortan
  const abs = vals.map((v) => Math.abs(v)).sort((a, b) => a - b);
  const maxReal = abs[n - 1] ?? 0, p95 = abs[Math.floor((n - 1) * 0.95)] ?? 0;
  const recorta = n >= 20 && p95 > 0 && maxReal > p95 * 4;
  const tope = Math.max(recorta ? p95 * 1.5 : maxReal, unidad === '%' ? 0.01 : 1);
  const hayNeg = vals.some((v) => v < 0), hayPos = vals.some((v) => v > 0) || !hayNeg;
  const centro = (j: number) => (j + 0.5) / Math.max(1, n);
  const ej = useEjes({ ancho, alto, min: hayNeg ? -tope : 0, max: hayPos ? tope : 0, unidad,
    ticksX: fechas && fechas.length === n ? marcasFechas(fechas, vals.map((_, j) => centro(j))) : undefined });
  if (!n || ancho <= 0) return null;
  const paso = ej.anchoG / n; const w = Math.max(1, paso * 0.75);
  const cabe = categorias && categorias.length === n && paso >= Math.max(...categorias.map((c) => c.length)) * 6;
  const pxs = vals.map((_, i) => ej.X(centro(i)));
  let globo: ReactNode = null;
  if (bocadillo?.length && seleccion != null && seleccion >= 0 && seleccion < n) {
    const v = Math.max(ej.min, Math.min(ej.max, vals[seleccion]));
    const top = ej.Y(Math.max(0, v)), bottom = ej.Y(Math.min(0, v));
    const wb = Math.max(...bocadillo.map((l) => l.length)) * 6.3 + 14, hb = bocadillo.length * 14 + 8;
    const xb = Math.max(ej.izq, Math.min(ancho - wb, pxs[seleccion] - wb / 2));
    const yb = top - hb - 6 >= 0 ? top - hb - 6 : Math.min(alto - hb, bottom + 6);
    globo = <G>
      <Rect x={xb} y={yb} width={wb} height={hb} rx={6} fill={t.texto} opacity={0.92} />
      {bocadillo.map((l, k) => <SvgText key={k} x={xb + wb / 2} y={yb + 15 + k * 14} fontSize={11} fontWeight={k ? '700' : '400'} fill={t.tarjeta} textAnchor="middle">{l}</SvgText>)}
    </G>;
  }
  return (
    <Tocable px={pxs} onToque={onToque} onSoltar={onSoltar}>
    <Svg width={ancho} height={alto}>
      {ej.rejilla}
      {vals.map((v, i) => {
        const fuera = v > ej.max || v < ej.min;
        const vv = Math.max(ej.min, Math.min(ej.max, v));
        const x0 = ej.X(centro(i)) - w / 2;
        const y0 = ej.Y(Math.max(0, vv)), y1 = ej.Y(Math.min(0, vv));
        return <G key={i}>
          <Path d={`M${x0},${y0} h${w} v${Math.max(y1 - y0, 0.5)} h${-w} Z`}
            fill={v >= 0 ? t.bien : t.mal} fillOpacity={seleccion === undefined || seleccion === i ? 0.9 : 0.35} />
          {fuera ? <Circle cx={x0 + w / 2} cy={v >= 0 ? ej.arriba + 3 : ej.arriba + ej.h - 3} r={2.5} fill={t.texto} /> : null}
          {cabe ? <SvgText x={x0 + w / 2} y={alto - 4} fontSize={10} fill={t.suave} textAnchor="middle">{categorias![i]}</SvgText> : null}
        </G>;
      })}
      {fechas || cabe ? null : <Extremos etiquetas={etiquetas} izq={ej.izq} ancho={ancho} alto={alto} />}
      {globo}
    </Svg>
    </Tocable>
  );
}

/** Numero en notacion romana (1-3999). */
export function romano(n: number) {
  const V: [number, string][] = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let r = '';
  for (const [v, s] of V) while (n >= v) { r += s; n -= v; }
  return r;
}

/**
 * Ganancia diaria de dos semanas en cascada (una fila, L-V de cada semana): cada dia arranca donde acabo el
 * anterior, asi se ve la semana subir o bajar. Las dos semanas van seguidas: la segunda arranca donde acabo la primera.
 * Una linea horizontal marca el nivel de partida y otra el de llegada. Altura fija: todo se escala.
 * Provisional = barra clara con borde discontinuo e importe con "≈"; bajo el dia, en numeros romanos, cuantos valores faltan.
 * Sirve tambien para semanas: un solo grupo con una barra por semana.
 */
export function GraficoCascada({ semanas, ancho, alto = 200, hoy, seleccion, onToque }: {
  /** Grupos en orden cronologico (p. ej. [semana pasada, semana actual], cada una de L a V; o un solo grupo de semanas).
   * Bajo cada barra: `etiqueta` y `sub` (por defecto, letra del dia L-V y dia del mes). */
  semanas: { titulo: string; dias: { fecha: string; futuro: boolean; valor: number | null; provisional: boolean; faltan?: number; etiqueta?: string; sub?: string }[] }[];
  ancho: number; alto?: number; hoy: string;
  /** Barra elegida (su fecha) y toque en una barra (las futuras no se pueden elegir). */
  seleccion?: string | null; onToque?: (fecha: string) => void;
}) {
  const t = useTema();
  if (ancho <= 0) return null;
  const HUECO = 14, ARRIBA = 30, ABAJO = 66, IZQ = 34;
  const inicio = semanas.map((_, k) => semanas.slice(0, k).reduce((a, g) => a + g.dias.length, 0));
  const nBarras = semanas.reduce((a, g) => a + g.dias.length, 0);
  const col = (ancho - IZQ - HUECO * (semanas.length - 1)) / Math.max(1, nBarras);
  const wb = Math.max(4, col * 0.62);
  // Tramos acumulados seguidos: la semana siguiente parte del nivel en que acabo la anterior
  const planos = semanas.flatMap((s) => s.dias);
  const previo = (n: number) => planos.slice(0, n).reduce((a, d) => a + (d.valor ?? 0), 0);
  const tramos = semanas.map((s, k) => s.dias.map((d, i) => {
    const ini = previo(inicio[k] + i);
    return { ...d, ini, fin: ini + (d.valor ?? 0) };
  }));
  const final = previo(planos.length);
  // Centro de cada barra con dato, en orden, para unir cada una con la siguiente (salta festivos y el cambio de semana)
  const conDato = tramos.flatMap((dias, k) => dias.flatMap((d, i) => (d.valor == null ? [] : [{ k, i }])));
  const niveles = tramos.flat().flatMap((d) => [d.ini, d.fin]).concat(0);
  let min = Math.min(...niveles), max = Math.max(...niveles);
  if (max - min < 1) { max += 1; min -= 1; }
  const h = alto - ARRIBA - ABAJO;
  const Y = (v: number) => ARRIBA + h * (1 - (v - min) / (max - min));
  const X0 = (k: number) => IZQ + inicio[k] * col + k * HUECO;
  // Rejilla de niveles que pasa por cero, con un paso "redondo" (1, 2, 2,5 o 5 x 10^n) que deje unas 4-6 lineas
  const bruto = (max - min) / 5, mag = 10 ** Math.floor(Math.log10(bruto));
  const paso = Math.max(1, ([1, 2, 2.5, 5, 10].find((m) => m * mag >= bruto) ?? 10) * mag);
  const rejilla: number[] = [];
  for (let v = Math.ceil(min / paso) * paso; v <= max + 1e-6; v += paso) rejilla.push(Math.round(v));
  const corto = (v: number) => (Math.abs(v) >= 1000 ? `${(v / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1 })}k` : `${v}`);
  // Con barras estrechas los importes de miles van abreviados (+9,5k)
  const estrecho = col < 40;
  const num = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${tapar(estrecho && Math.abs(v) >= 1000 ? corto(Math.abs(v)) : Math.abs(Math.round(v)).toLocaleString('es-ES'))}`;
  const total$ = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${tapar(Math.abs(Math.round(v)).toLocaleString('es-ES'))}`;
  const LETRA = ['L', 'M', 'X', 'J', 'V'];
  // Zona de toque: el centro de cada barra que no sea futura
  const elegibles = tramos.flatMap((dias, k) => dias.flatMap((d, i) => (d.futuro ? [] : [{ fecha: d.fecha, x: X0(k) + col * (i + 0.5) }])));
  const iSel = seleccion ? tramos.flatMap((dias, k) => dias.map((d, i) => ({ d, k, i }))).find((x) => x.d.fecha === seleccion) : undefined;
  return (
    <Tocable px={elegibles.map((e) => e.x)} onToque={onToque ? (j) => onToque(elegibles[j].fecha) : undefined}>
    <Svg width={ancho} height={alto}>
      {iSel ? <Rect x={X0(iSel.k) + col * iSel.i + 1} y={16} width={Math.max(2, col - 2)} height={alto - 18} rx={4} fill={t.texto} opacity={0.08} /> : null}
      {rejilla.map((v, n) => (
        <G key={`r${n}`}>
          {v !== 0 ? <Line x1={IZQ} x2={ancho} y1={Y(v)} y2={Y(v)} stroke={t.borde} strokeWidth={1} opacity={0.7} /> : null}
          <SvgText x={IZQ - 4} y={Y(v) + 3} fontSize={9} fill={t.suave} textAnchor="end">{v > 0 ? `+${tapar(corto(v))}` : v < 0 ? `−${tapar(corto(-v))}` : '0'}</SvgText>
        </G>
      ))}
      <Line x1={IZQ} x2={ancho} y1={Y(0)} y2={Y(0)} stroke={t.suave} strokeWidth={1} strokeDasharray="3 3" opacity={0.7} />
      {conDato.length ? <Line x1={IZQ} x2={ancho} y1={Y(final)} y2={Y(final)} stroke={final >= 0 ? t.bien : t.mal} strokeWidth={1} strokeDasharray="5 3" opacity={0.8} /> : null}
      {semanas.map((s, k) => {
        const total = tramos[k].reduce((a, d) => a + (d.valor ?? 0), 0);
        const x0 = X0(k);
        return (
          <G key={k}>
            <SvgText x={x0 + 2} y={12} fontSize={11} fill={t.suave}>{s.titulo}</SvgText>
            <SvgText x={x0 + s.dias.length * col - 2} y={12} fontSize={11} fontWeight="700" textAnchor="end" fill={total >= 0 ? t.bien : t.mal}>{`${total$(total)} €`}</SvgText>
            {tramos[k].map((d, i) => {
              const cx = x0 + col * (i + 0.5);
              const f = new Date(`${d.fecha}T12:00:00Z`);
              const esHoy = d.fecha === hoy;
              const pie = (
                <G>
                  <SvgText x={cx} y={alto - 34} fontSize={11} fontWeight={esHoy ? '700' : '400'} fill={esHoy ? t.texto : t.suave} textAnchor="middle">{d.etiqueta ?? LETRA[i]}</SvgText>
                  <SvgText x={cx} y={alto - 20} fontSize={10} fontWeight={esHoy ? '700' : '400'} fill={esHoy ? t.texto : t.suave} textAnchor="middle">{d.sub ?? f.getUTCDate()}</SvgText>
                  {d.faltan ? <SvgText x={cx} y={alto - 5} fontSize={10} fontWeight="700" fill={t.suave} textAnchor="middle" fontFamily="serif">{romano(d.faltan)}</SvgText> : null}
                </G>
              );
              if (d.valor == null) return <G key={i}>{pie}{d.futuro ? null : <SvgText x={cx} y={Y(d.ini) - 4} fontSize={10} fill={t.suave} textAnchor="middle">—</SvgText>}</G>;
              const sube = d.valor >= 0; const color = sube ? t.bien : t.mal;
              const yTop = Y(Math.max(d.ini, d.fin)), yBot = Y(Math.min(d.ini, d.fin));
              const n = conDato.findIndex((c) => c.k === k && c.i === i);
              const sig = conDato[n + 1];
              const cxSig = sig ? X0(sig.k) + col * (sig.i + 0.5) : 0;
              return (
                <G key={i}>
                  <Rect x={cx - wb / 2} y={yTop} width={wb} height={Math.max(1.5, yBot - yTop)} rx={2}
                    fill={color} fillOpacity={d.provisional ? 0.25 : 0.85}
                    stroke={d.provisional ? color : 'none'} strokeWidth={1} strokeDasharray={d.provisional ? '3 2' : undefined} />
                  {sig ? <Line x1={cx + wb / 2} x2={cxSig - wb / 2} y1={Y(d.fin)} y2={Y(d.fin)} stroke={t.suave} strokeWidth={1} /> : null}
                  <SvgText x={cx} y={sube ? yTop - 4 : yBot + 11} fontSize={9} fontWeight="600" fill={color} textAnchor="middle">
                    {`${d.provisional ? '≈' : ''}${num(d.valor)}`}
                  </SvgText>
                  {pie}
                </G>
              );
            })}
          </G>
        );
      })}
      {semanas.length > 1 ? <Line x1={X0(1) - HUECO / 2} x2={X0(1) - HUECO / 2} y1={4} y2={alto - 4} stroke={t.borde} strokeWidth={1} /> : null}
    </Svg>
    </Tocable>
  );
}

/**
 * Ganancia diaria en cuadricula: una fila por semana (la primera, la actual) y una columna por dia de L a V.
 * Cada celda lleva el dia del mes en la esquina. Provisional = fondo claro, borde discontinuo e importe con "≈".
 */
export function CuadriculaDias({ semanas, ancho, hoy }: {
  semanas: { fecha: string; futuro: boolean; valor: number | null; rent: number | null; provisional: boolean }[][];
  ancho: number; hoy: string;
}) {
  const t = useTema();
  if (ancho <= 0) return null;
  const G = 6, wc = (ancho - 4 * G) / 5;
  const num = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${tapar(Math.abs(Math.round(v)).toLocaleString('es-ES'))}`;
  return (
    <View style={{ gap: G }}>
      <View style={{ flexDirection: 'row', gap: G }}>
        {['L', 'M', 'X', 'J', 'V'].map((d) => <Text key={d} style={{ width: wc, textAlign: 'center', color: t.suave, fontSize: 11, fontWeight: '600' }}>{d}</Text>)}
      </View>
      {semanas.map((fila, k) => (
        <View key={k} style={{ flexDirection: 'row', gap: G }}>
          {fila.map((c) => {
            const color = c.valor == null ? t.suave : c.valor >= 0 ? t.bien : t.mal;
            const esHoy = c.fecha === hoy;
            return (
              <View key={c.fecha} style={{
                width: wc, height: 54, borderRadius: 8, padding: 4, justifyContent: 'center', alignItems: 'center',
                backgroundColor: c.valor == null ? 'transparent' : color + (c.provisional ? '14' : '2E'),
                borderWidth: esHoy ? 1.5 : 1, borderStyle: c.provisional || c.futuro ? 'dashed' : 'solid',
                borderColor: esHoy ? t.texto : c.valor == null ? t.borde : color + (c.provisional ? '88' : '55'),
              }}>
                <Text style={{ position: 'absolute', top: 3, left: 5, fontSize: 10, color: t.suave, fontWeight: esHoy ? '700' : '400' }}>
                  {Number(c.fecha.slice(8, 10))}
                </Text>
                {c.valor != null ? <>
                  <Text style={{ color, fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'], marginTop: 6 }} numberOfLines={1} adjustsFontSizeToFit>
                    {`${c.provisional ? '≈' : ''}${num(c.valor)}`}
                  </Text>
                  {c.rent != null ? <Text style={{ color: t.suave, fontSize: 10, fontVariant: ['tabular-nums'] }}>
                    {`${(c.rent * 100).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`}
                  </Text> : null}
                </> : <Text style={{ color: t.borde, fontSize: 12, marginTop: 6 }}>{c.futuro ? '' : '—'}</Text>}
              </View>
            );
          })}
        </View>
      ))}
      <View style={{ flexDirection: 'row', gap: 14, justifyContent: 'center' }}>
        <Text style={{ color: t.suave, fontSize: 11 }}>■ definitivo</Text>
        <Text style={{ color: t.suave, fontSize: 11 }}>⬚ ≈ provisional</Text>
        <Text style={{ color: t.suave, fontSize: 11 }}>importes en €</Text>
      </View>
    </View>
  );
}

/**
 * Ganancia de unos pocos dias: una barra por dia con su importe encima y el dia debajo.
 * Definitiva = barra rellena; provisional = barra clara con borde discontinuo e importe con "≈".
 */
export function GraficoDias({ dias, ancho, alto = 170 }: {
  dias: { fecha: string; etiqueta: string; sub: string; valor: number; provisional: boolean }[]; ancho: number; alto?: number;
}) {
  const t = useTema();
  const n = dias.length;
  const tope = Math.max(1, ...dias.map((x) => Math.abs(x.valor)));
  const hayNeg = dias.some((x) => x.valor < 0), hayPos = dias.some((x) => x.valor > 0) || !hayNeg;
  const ej = useEjes({ ancho, alto, min: hayNeg ? -tope * 1.15 : 0, max: hayPos ? tope * 1.15 : 0, unidad: '€', arriba: 16, abajo: 30 });
  if (!n || ancho <= 0) return null;
  const paso = ej.anchoG / n; const w = Math.min(48, paso * 0.6);
  const corto = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${tapar(Math.abs(v) >= 1000 ? `${(Math.abs(v) / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1 })}k` : `${Math.round(Math.abs(v))}`)} €`;
  return (
    <View>
      <Svg width={ancho} height={alto}>
        {ej.rejilla}
        {dias.map((x, i) => {
          const c = x.valor >= 0 ? t.bien : t.mal;
          const cx = ej.X((i + 0.5) / n);
          const y0 = ej.Y(Math.max(0, x.valor)), y1 = ej.Y(Math.min(0, x.valor));
          const yTxt = x.valor >= 0 ? y0 - 4 : y1 + 11;
          return <G key={x.fecha}>
            <Rect x={cx - w / 2} y={y0} width={w} height={Math.max(y1 - y0, 1)} rx={3}
              fill={c} fillOpacity={x.provisional ? 0.18 : 0.9}
              stroke={x.provisional ? c : 'none'} strokeWidth={1.5} strokeDasharray={x.provisional ? '4 3' : undefined} />
            <SvgText x={cx} y={yTxt} fontSize={10.5} fontWeight="600" fill={c} textAnchor="middle">{`${x.provisional ? '≈' : ''}${corto(x.valor)}`}</SvgText>
            <SvgText x={cx} y={alto - 17} fontSize={10.5} fill={t.texto} textAnchor="middle">{x.etiqueta}</SvgText>
            <SvgText x={cx} y={alto - 4} fontSize={9.5} fill={t.suave} textAnchor="middle">{x.sub}</SvgText>
          </G>;
        })}
      </Svg>
      <View style={{ flexDirection: 'row', gap: 16, justifyContent: 'center', marginTop: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ width: 14, height: 10, borderRadius: 2, backgroundColor: t.bien }} /><Text style={{ fontSize: 12, color: t.suave }}>definitiva</Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ width: 14, height: 10, borderRadius: 2, borderWidth: 1.5, borderStyle: 'dashed', borderColor: t.bien, backgroundColor: `${t.bien}2E` }} />
          <Text style={{ fontSize: 12, color: t.suave }}>provisional</Text>
        </View>
      </View>
    </View>
  );
}

/**
 * Grafico de lineas con rejilla. Eje Y desde 0 salvo que se indique lo contrario.
 * fechas: fecha de cada punto de la primera serie (para las marcas de tiempo); ticksX las fija a mano.
 */
export function Grafico({ series, alto = 180, ancho, desdeCero = true, etiquetas, marcas, vertical, ticksX, fechas, unidad = '€', seleccion, onToque }: {
  /** Toque en el grafico: indice del punto de la primera serie mas cercano, y el que esta elegido. */
  seleccion?: number | null; onToque?: (j: number) => void;
  /** xs (opcional): posicion horizontal de cada punto entre 0 y 1; si no, puntos equiespaciados. */
  /** base (opcional): curva inferior; se rellena el area entre base y puntos (graficos de area apilada). */
  series: { puntos: number[]; color: string; discontinua?: boolean; xs?: number[]; base?: number[] }[]; alto?: number; ancho: number; desdeCero?: boolean;
  etiquetas?: [string, string];
  /** Puntos destacados sobre la primera serie (indice del punto y color). */
  marcas?: { i: number; color: string }[];
  /** Linea vertical de referencia (posicion 0-1 y texto), p. ej. "hoy". */
  vertical?: { x: number; texto: string };
  ticksX?: { x: number; texto: string }[]; fechas?: string[]; unidad?: '' | '€' | '%';
}) {
  const t = useTema();
  const todos = series.flatMap((s) => s.puntos).filter((v) => Number.isFinite(v));
  const max0 = todos.length ? Math.max(...todos) : 1; const min0 = todos.length ? (desdeCero ? Math.min(0, ...todos) : Math.min(...todos)) : 0;
  const tx = ticksX ?? (fechas && series[0] && fechas.length === series[0].puntos.length ? marcasFechas(fechas, series[0].xs) : undefined);
  const ej = useEjes({ ancho, alto, min: min0, max: max0, unidad, ticksX: tx });
  if (!todos.length || ancho <= 0) return null;
  const n0 = series[0]?.puntos.length ?? 0;
  const px0 = (j: number) => ej.X(series[0].xs ? series[0].xs[j] : j / Math.max(1, n0 - 1));
  const pxs = Array.from({ length: n0 }, (_, j) => px0(j));
  return (
    <Tocable px={pxs} onToque={onToque}>
    <Svg width={ancho} height={alto}>
      {ej.rejilla}
      {series.map((s, i) => {
        const n = s.puntos.length;
        const px = (j: number) => ej.X(s.xs ? s.xs[j] : j / Math.max(1, n - 1));
        const d = s.puntos.map((v, j) => `${j ? 'L' : 'M'}${px(j)},${ej.Y(v)}`).join(' ');
        const linea = <Path d={d} stroke={s.color} strokeWidth={s.discontinua ? 1.5 : 2} strokeDasharray={s.discontinua ? '5 4' : undefined} fill="none" />;
        if (!s.base || n < 2) return <G key={i}>{linea}</G>;
        const b = s.base;
        const area = `${d} ${b.map((_, j) => `L${px(n - 1 - j)},${ej.Y(b[n - 1 - j] ?? 0)}`).join(' ')} Z`;
        return <G key={i}><Path d={area} fill={s.color} opacity={0.35} stroke="none" />{linea}</G>;
      })}
      {vertical ? <>
        <Line x1={ej.X(vertical.x)} x2={ej.X(vertical.x)} y1={ej.arriba} y2={ej.arriba + ej.h} stroke={t.suave} strokeWidth={1.5} strokeDasharray="3 3" />
        <SvgText x={ej.X(vertical.x) + 3} y={ej.arriba + 10} fontSize={10} fill={t.suave}>{vertical.texto}</SvgText>
      </> : null}
      {(marcas ?? []).filter((m) => m.i >= 0 && m.i < n0 && Number.isFinite(series[0].puntos[m.i])).map((m, k) => (
        <Circle key={k} cx={ej.X(series[0].xs ? series[0].xs[m.i] : m.i / Math.max(1, n0 - 1))} cy={ej.Y(series[0].puntos[m.i])} r={3.5} fill={m.color} stroke={t.tarjeta} strokeWidth={1} />
      ))}
      {seleccion != null && seleccion < n0 ? <Seleccion x={pxs[seleccion]} y={Number.isFinite(series[0].puntos[seleccion]) ? ej.Y(series[0].puntos[seleccion]) : undefined} arriba={ej.arriba} h={ej.h} /> : null}
      {tx?.length ? null : <Extremos etiquetas={etiquetas} izq={ej.izq} ancho={ancho} alto={alto} />}
    </Svg>
    </Tocable>
  );
}

/**
 * Una barra vertical por pata (altura = peso actual) con la linea del peso objetivo y la franja de la banda,
 * sobre una rejilla de porcentajes. Los datos de cada pata van dentro de la barra, abajo.
 */
export function GraficoPesos({ datos, ancho, alto = 250 }: {
  datos: { clave: string; nombre: string; color: string; peso: number; objetivo: number; banda: number | null; lineas: string[] }[];
  ancho: number; alto?: number;
}) {
  const t = useTema();
  const tope = Math.max(0.05, ...datos.map((x) => Math.max(x.peso, x.objetivo + (x.banda ?? 0)))) * 1.05;
  const ej = useEjes({ ancho, alto, min: 0, max: tope, unidad: '%', abajo: 20 });
  if (!datos.length || ancho <= 0) return null;
  const hueco = ej.anchoG / datos.length, anchoBarra = Math.min(hueco * 0.8, 96), anchoLinea = Math.min(hueco * 0.96, anchoBarra + 16);
  const pct = (v: number) => `${(v * 100).toLocaleString('es-ES', { maximumFractionDigits: 1 })} %`;
  return (
    <Svg width={ancho} height={alto}>
      {ej.rejilla}
      {datos.map((x, i) => {
        const cx = ej.X((i + 0.5) / datos.length), x0 = cx - anchoBarra / 2;
        const yTop = ej.Y(x.peso), base = ej.Y(0), altoBarra = base - yTop;
        const textos = [pct(x.peso), ...x.lineas];
        const dentro = altoBarra >= 10 + 13 * textos.length;
        const fuera = x.banda != null && Math.abs(x.peso - x.objetivo) > x.banda;
        return (
          <G key={x.clave}>
            {x.banda != null ? <Rect x={cx - anchoLinea / 2} width={anchoLinea} y={ej.Y(x.objetivo + x.banda)}
              height={Math.max(0, ej.Y(Math.max(0, x.objetivo - x.banda)) - ej.Y(x.objetivo + x.banda))} fill={x.color} opacity={0.12} /> : null}
            <Rect x={x0} y={yTop} width={anchoBarra} height={Math.max(0, altoBarra)} rx={5} fill={x.color} opacity={0.9} />
            <Line x1={cx - anchoLinea / 2} x2={cx + anchoLinea / 2} y1={ej.Y(x.objetivo)} y2={ej.Y(x.objetivo)} stroke={t.texto} strokeWidth={2} strokeDasharray="5 3" />
            {textos.map((l, k) => (
              <SvgText key={k} x={cx} textAnchor="middle" fontSize={k ? 10 : 13} fontWeight={k ? '400' : '700'}
                fill={dentro ? sobre(x.color) : tinta(x.color)}
                y={dentro ? base - 6 - (textos.length - 1 - k) * 13 : yTop - 4 - (textos.length - 1 - k) * 12}>{l}</SvgText>
            ))}
            <SvgText x={cx} y={alto - 5} textAnchor="middle" fontSize={11} fontWeight="600" fill={tinta(x.color)}>{fuera ? `⚠ ${x.nombre}` : x.nombre}</SvgText>
          </G>
        );
      })}
    </Svg>
  );
}
