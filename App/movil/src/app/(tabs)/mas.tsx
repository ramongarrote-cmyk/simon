import { router, type Href } from 'expo-router';
import { Pressable, View } from 'react-native';
import { Pantalla, T, Tarjeta, useTema } from '../../components/ui';
import { useDatos } from '../../lib/datos';

const ENTRADAS: { ruta: Href; titulo: string; texto: string }[] = [
  { ruta: '/patrimonio', titulo: 'Patrimonio neto', texto: 'Cuentas, efectivo, lo que te deben, vivienda y préstamos: evolución mes a mes' },
  { ruta: '/rentabilidad', titulo: 'Rentabilidad', texto: 'TIR, rentabilidad, ganancia por día o mes, peor caída y comparación con una referencia' },
  { ruta: '/dividendos', titulo: 'Dividendos', texto: 'Cobros por confirmar, histórico por año y previsión a 12 meses' },
  { ruta: '/proyeccion', titulo: 'Proyección', texto: 'Dónde puedes estar en 5, 10 o 20 años con tus aportaciones' },
  { ruta: '/comparar', titulo: 'Comparar activos', texto: 'Dos activos frente a frente: rentabilidad, volatilidad, caídas y correlación' },
  { ruta: '/costes', titulo: 'Costes', texto: 'Comisiones pagadas y coste anual de los fondos' },
  { ruta: '/diario', titulo: 'Diario de decisiones', texto: 'Por qué hiciste cada operación y cuánto te ciñes al sistema' },
  { ruta: '/exportar', titulo: 'Exportar datos', texto: 'Operaciones, dividendos, posiciones y ventas en CSV' },
  { ruta: '/seguridad', titulo: 'Seguridad', texto: 'PIN al abrir la app y modo privacidad (cifras ocultas)' },
];

export default function Mas() {
  const t = useTema();
  const d = useDatos();
  return (
    <Pantalla cargando={d.cargando} onRefrescar={d.refrescar}>
      {ENTRADAS.map((e) => (
        <Pressable key={String(e.ruta)} onPress={() => router.push(e.ruta)}>
          <Tarjeta>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ flex: 1, gap: 2 }}>
                <T peso="600">{e.titulo}{e.ruta === '/dividendos' && d.pendientes.length ? `  ·  ${d.pendientes.length} por confirmar` : ''}</T>
                <T tam={13} suave>{e.texto}</T>
              </View>
              <T tam={20} color={t.suave}>›</T>
            </View>
          </Tarjeta>
        </Pressable>
      ))}
    </Pantalla>
  );
}
