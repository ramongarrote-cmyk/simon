import Ionicons from '@expo/vector-icons/Ionicons';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { useEffect, useState } from 'react';
import { Animated, Easing, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path, Text as SvgText } from 'react-native-svg';
import { useTema } from './ui';

// Los 4 botones de Simon, en el orden del icono recorrido en el sentido de las agujas del reloj:
// arriba-izquierda verde, arriba-derecha rojo, abajo-derecha azul, abajo-izquierda amarillo.
export const SIMON = { verde: '#16A34A', rojo: '#DC2626', azul: '#2563EB', amarillo: '#FACC15' };
// Colores de los botones de la barra (y orden en que bajan en la intro): igual que las patas RV, ORO, RF, CASH
const ORDEN = [SIMON.verde, SIMON.amarillo, SIMON.azul, SIMON.rojo];
const FONDO_BARRA = '#14171D';
const ALTO_BARRA = 60, MARGEN = 7, SEPARACION = 7;

type Icono = React.ComponentProps<typeof Ionicons>['name'];
const BOTONES: { ruta: string; titulo: string; icono: Icono }[] = [
  { ruta: 'index', titulo: 'Resumen', icono: 'stats-chart' },
  { ruta: 'sistema', titulo: 'Sistema', icono: 'pie-chart' },
  { ruta: 'posiciones', titulo: 'Posiciones', icono: 'list' },
];
// El cuarto boton abre este menu: Operar, Fiscal y las pantallas de "Mas" (todas son pestanas: la barra no desaparece)
const MENU: { titulo: string; icono: Icono; pestana: string }[] = [
  { titulo: 'Operar', icono: 'add-circle', pestana: 'operar' },
  { titulo: 'Fiscal', icono: 'document-text', pestana: 'fiscal' },
  { titulo: 'Patrimonio neto', icono: 'wallet', pestana: 'patrimonio' },
  { titulo: 'Rentabilidad', icono: 'trending-up', pestana: 'rentabilidad' },
  { titulo: 'Dividendos', icono: 'cash', pestana: 'dividendos' },
  { titulo: 'Proyección', icono: 'telescope', pestana: 'proyeccion' },
  { titulo: 'Comparar activos', icono: 'git-compare', pestana: 'comparar' },
  { titulo: 'Costes', icono: 'pricetag', pestana: 'costes' },
  { titulo: 'Diario de decisiones', icono: 'book', pestana: 'diario' },
  { titulo: 'Exportar datos', icono: 'download', pestana: 'exportar' },
  { titulo: 'Seguridad', icono: 'lock-closed', pestana: 'seguridad' },
];

/** Logo pequeno (los 4 cuartos y el euro) para la cabecera. */
export function LogoSimon({ tam = 28 }: { tam?: number }) {
  const R = 50, r = 22, g = 5;
  const cuarto = (rot: number, color: string) => (
    <Path key={rot} transform={`rotate(${rot} 50 50)`} fill={color}
      d={`M${50 + g},${50 - R} A${R},${R} 0 0 1 ${50 + R},${50 - g} L${50 + r + 4},${50 - g} A${r + 4 - g},${r + 4 - g} 0 0 0 ${50 + g},${50 - r - 4} Z`} />
  );
  return (
    <Svg width={tam} height={tam} viewBox="0 0 100 100">
      <Circle cx={50} cy={50} r={50} fill="#05070A" />
      {cuarto(-90, SIMON.verde)}{cuarto(0, SIMON.rojo)}{cuarto(90, SIMON.azul)}{cuarto(180, SIMON.amarillo)}
      <Circle cx={50} cy={50} r={r} fill="#1E2229" />
      <SvgText x={49} y={60} fontSize={30} fontWeight="800" fill="#F5B700" textAnchor="middle">€</SvgText>
    </Svg>
  );
}

const sobre = (c: string) => (c === SIMON.amarillo ? '#16181D' : '#FFFFFF');

function Boton({ color, encendido, titulo, icono, onPress }: { color: string; encendido: boolean; titulo: string; icono: Icono; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [estilos.boton, {
      backgroundColor: color, opacity: encendido ? 1 : pressed ? 0.7 : 0.45,
      ...(encendido ? Platform.select({
        web: { boxShadow: `0 0 14px ${color}` } as object,
        default: { shadowColor: color, shadowOpacity: 0.9, shadowRadius: 10, shadowOffset: { width: 0, height: 0 }, elevation: 6 },
      }) : {}),
    }]} accessibilityRole="button" accessibilityState={{ selected: encendido }} accessibilityLabel={titulo}>
      <Ionicons name={icono} size={19} color={encendido ? sobre(color) : '#FFFFFF'} />
      <Text numberOfLines={1} style={[estilos.texto, { color: encendido ? sobre(color) : '#FFFFFF' }]}>{titulo}</Text>
    </Pressable>
  );
}

/** Barra inferior con 4 botones de Simon: el de la pantalla actual se "enciende". */
export function BarraSimon({ state, navigateToTab, insets }: BottomTabBarProps) {
  const t = useTema();
  const [menu, setMenu] = useState(false);
  const actual = state.routes[state.index]?.name;
  const ir = (nombre: string) => { const r = state.routes.find((x) => x.name === nombre); if (r) navigateToTab(r.key); };
  const enMenu = MENU.find((m) => m.pestana === actual);
  return (
    <View style={[estilos.barra, { paddingBottom: MARGEN + insets.bottom }]}>
      {BOTONES.map((b, i) => (
        <Boton key={b.ruta} color={ORDEN[i]} encendido={actual === b.ruta} titulo={b.titulo} icono={b.icono} onPress={() => ir(b.ruta)} />
      ))}
      <Boton color={ORDEN[3]} encendido={!!enMenu || actual === 'mas'} titulo={enMenu?.titulo ?? 'Más'}
        icono={enMenu?.icono ?? 'apps'} onPress={() => setMenu(true)} />

      <Modal visible={menu} transparent animationType="fade" onRequestClose={() => setMenu(false)}>
        <Pressable style={estilos.velo} onPress={() => setMenu(false)}>
          <View style={[estilos.menu, { backgroundColor: t.tarjeta, borderColor: ORDEN[3], bottom: ALTO_BARRA + insets.bottom + 6 }]}>
            {MENU.map((m, k) => (
              <Pressable key={m.titulo} onPress={() => { setMenu(false); ir(m.pestana); }}
                style={({ pressed }) => [estilos.opcion, k > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.borde },
                  { backgroundColor: pressed || m.pestana === actual ? `${ORDEN[3]}33` : 'transparent' }]}>
                <Ionicons name={m.icono} size={18} color={t.suave} />
                <Text style={{ color: t.texto, fontSize: 15, flex: 1 }}>{m.titulo}</Text>
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

let introVista = false;
const TONOS = [
  require('../../assets/sonidos/verde.wav'), require('../../assets/sonidos/amarillo.wav'),
  require('../../assets/sonidos/azul.wav'), require('../../assets/sonidos/rojo.wav'),
];

/**
 * Animacion de entrada: el circulo de Simon aparece, sus 4 botones se encienden por turno y despues
 * cada cuarto se desplaza y se estira hasta su sitio en la barra inferior. Solo una vez por arranque.
 */
export function IntroSimon() {
  const insets = useSafeAreaInsets();
  const [caja, setCaja] = useState<{ w: number; h: number } | null>(null);
  const [fin, setFin] = useState(introVista);
  const [aparece] = useState(() => new Animated.Value(0));
  const [brillo] = useState(() => ORDEN.map(() => new Animated.Value(0)));
  const [morf] = useState(() => ORDEN.map(() => new Animated.Value(0)));
  const [velo] = useState(() => new Animated.Value(1));

  useEffect(() => {
    if (!caja || fin) return;
    const nd = false;
    // Ritmo: aparece el Simon; luego cada boton se ilumina con su tono y sale hacia la barra,
    // y el siguiente se enciende mientras el anterior aun viaja.
    const APARECE = 700, PAUSA = 350, PASO = 650, LUZ = 160, ESPERA = 260, VIAJE = 1300;
    const inicio = APARECE + PAUSA;
    const sonidos: AudioPlayer[] = [];
    try {
      setAudioModeAsync({ playsInSilentMode: false }).catch(() => {});
      for (const f of TONOS) { const pl = createAudioPlayer(f); pl.volume = 0.6; sonidos.push(pl); }
    } catch { /* sin sonido: la animacion sigue igual */ }
    const timers = ORDEN.map((_, i) => setTimeout(() => {
      try { sonidos[i]?.seekTo(0); sonidos[i]?.play(); } catch { /* el navegador puede bloquear el audio hasta tocar la pantalla */ }
    }, inicio + i * PASO));
    const paso = (i: number) => Animated.sequence([
      Animated.timing(brillo[i], { toValue: 1, duration: LUZ, useNativeDriver: nd }),
      Animated.delay(ESPERA),
      Animated.parallel([
        Animated.timing(morf[i], { toValue: 1, duration: VIAJE, easing: Easing.inOut(Easing.cubic), useNativeDriver: nd }),
        Animated.timing(brillo[i], { toValue: 0, duration: VIAJE, easing: Easing.in(Easing.quad), useNativeDriver: nd }),
      ]),
    ]);
    const total = inicio + 3 * PASO + LUZ + ESPERA + VIAJE;
    Animated.parallel([
      Animated.sequence([
        Animated.timing(aparece, { toValue: 1, duration: APARECE, easing: Easing.out(Easing.back(1.3)), useNativeDriver: nd }),
        Animated.delay(PAUSA),
        Animated.stagger(PASO, ORDEN.map((_, i) => paso(i))),
      ]),
      Animated.sequence([
        Animated.delay(inicio + 2 * PASO),
        Animated.timing(velo, { toValue: 0, duration: total - inicio - 2 * PASO, easing: Easing.in(Easing.quad), useNativeDriver: nd }),
      ]),
    ]).start(() => { introVista = true; setFin(true); });
    return () => {
      timers.forEach(clearTimeout);
      setTimeout(() => sonidos.forEach((pl) => { try { pl.remove(); } catch { /* nada */ } }), 1000);
    };
  }, [caja, fin, aparece, brillo, morf, velo]);

  if (fin) return null;
  const medir = (e: { nativeEvent: { layout: { width: number; height: number } } }) =>
    setCaja({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height });
  if (!caja) return <View style={StyleSheet.absoluteFill} onLayout={medir} pointerEvents="none" />;

  const { w, h } = caja;
  const R = Math.min(w, h) * 0.36, g = 6, cx = w / 2, cy = h * 0.42, lado = R - g / 2;
  const anchoB = (w - 2 * MARGEN - 3 * SEPARACION) / 4, altoB = ALTO_BARRA - 2 * MARGEN;
  const yB = h - insets.bottom - ALTO_BARRA + MARGEN;
  // Origen de cada cuarto en el circulo (como en el icono: verde arriba-izq, rojo arriba-der, azul abajo-der,
  // amarillo abajo-izq) y su esquina exterior redondeada, en el orden en que bajan: verde, amarillo, azul, rojo
  const origen = [
    { x: cx - R, y: cy - R, esquina: 'borderTopLeftRadius' }, { x: cx - R, y: cy + g / 2, esquina: 'borderBottomLeftRadius' },
    { x: cx + g / 2, y: cy + g / 2, esquina: 'borderBottomRightRadius' }, { x: cx + g / 2, y: cy - R, esquina: 'borderTopRightRadius' },
  ] as const;
  const esquinas = ['borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomRightRadius', 'borderBottomLeftRadius'] as const;
  const escala = aparece.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] });
  const giro = aparece.interpolate({ inputRange: [0, 1], outputRange: ['-90deg', '0deg'] });

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: FONDO_BARRA, opacity: velo }]} />
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: aparece, transform: [{ scale: escala }, { rotate: giro }] }]}>
        {origen.map((o, i) => {
          const sty: Record<string, Animated.AnimatedInterpolation<number> | number | string> = {
            position: 'absolute', backgroundColor: ORDEN[i],
            left: morf[i].interpolate({ inputRange: [0, 1], outputRange: [o.x, MARGEN + i * (anchoB + SEPARACION)] }),
            top: morf[i].interpolate({ inputRange: [0, 1], outputRange: [o.y, yB] }),
            width: morf[i].interpolate({ inputRange: [0, 1], outputRange: [lado, anchoB] }),
            height: morf[i].interpolate({ inputRange: [0, 1], outputRange: [lado, altoB] }),
          };
          for (const e of esquinas) sty[e] = morf[i].interpolate({ inputRange: [0, 1], outputRange: [e === o.esquina ? lado : 10, 12] });
          // Apagado (0,55) salvo el destello; al llegar a la barra, la misma luz que tendra: Resumen encendido, el resto apagado
          const op = Animated.add(Animated.multiply(brillo[i], 0.55), morf[i].interpolate({ inputRange: [0, 1], outputRange: [0.45, i === 0 ? 1 : 0.45] }));
          return <Animated.View key={i} style={[sty as object, { opacity: op }]} />;
        })}
        <Animated.View style={{
          position: 'absolute', left: cx - R * 0.42, top: cy - R * 0.42, width: R * 0.84, height: R * 0.84, borderRadius: R * 0.42,
          backgroundColor: '#1E2229', borderWidth: 3, borderColor: '#3A3F48', alignItems: 'center', justifyContent: 'center',
          opacity: morf[3].interpolate({ inputRange: [0, 0.35], outputRange: [1, 0], extrapolate: 'clamp' }),
          transform: [{ scale: morf[3].interpolate({ inputRange: [0, 0.35], outputRange: [1, 0.3], extrapolate: 'clamp' }) }],
        }}>
          {/* En SVG, centrado por geometria (mitad de la altura de mayusculas bajo el centro): igual en web y Android */}
          <Svg width={R * 0.84 - 6} height={R * 0.84 - 6} viewBox="0 0 100 100">
            <SvgText x={47} y={71} fontSize={58} fontWeight="800" fill="#F5B700" textAnchor="middle"
              fontFamily={Platform.OS === 'web' ? 'Roboto, Arial, sans-serif' : 'sans-serif'}>€</SvgText>
          </Svg>
        </Animated.View>
        <Animated.Text style={{
          position: 'absolute', top: cy + R + 24, width: w, textAlign: 'center', color: '#9AA1AC', fontSize: 22,
          fontWeight: '600', letterSpacing: 6, opacity: morf[0].interpolate({ inputRange: [0, 0.3], outputRange: [1, 0], extrapolate: 'clamp' }),
        }}>SIMon</Animated.Text>
      </Animated.View>
    </View>
  );
}

const estilos = StyleSheet.create({
  barra: { flexDirection: 'row', gap: SEPARACION, paddingHorizontal: MARGEN, paddingTop: MARGEN, backgroundColor: FONDO_BARRA },
  boton: { flex: 1, height: ALTO_BARRA - 2 * MARGEN, borderRadius: 12, alignItems: 'center', justifyContent: 'center', gap: 2, paddingHorizontal: 2 },
  texto: { fontSize: 11, fontWeight: '700' },
  velo: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  menu: { position: 'absolute', right: MARGEN, width: 250, borderRadius: 14, borderWidth: 2, overflow: 'hidden' },
  opcion: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, paddingHorizontal: 16 },
});
