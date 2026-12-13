import { Tabs } from 'expo-router';
import { View } from 'react-native';
import { EstadoConexion } from '../../components/conexion';
import { LogoPrivacidad } from '../../components/privacidad';
import { BarraSimon, IntroSimon } from '../../components/simon';
import { useTema } from '../../components/ui';
import { VERSION } from '../../version';

// La barra inferior la dibuja BarraSimon: Resumen, Sistema y Posiciones, y un cuarto boton con el resto
// (Operar, Fiscal y las pantallas de "Mas"), que tambien son pestanas.
const PESTANAS: { name: string; title: string }[] = [
  { name: 'index', title: 'Resumen' },
  { name: 'sistema', title: 'Sistema' },
  { name: 'posiciones', title: 'Posiciones' },
  { name: 'operar', title: 'Operar' },
  { name: 'fiscal', title: 'Fiscal' },
  { name: 'mas', title: 'Más' },
  // Pantallas de "Mas": dentro de las pestañas para que la barra inferior siga a la vista
  { name: 'patrimonio', title: 'Patrimonio neto' },
  { name: 'rentabilidad', title: 'Rentabilidad' },
  { name: 'dividendos', title: 'Dividendos' },
  { name: 'proyeccion', title: 'Proyección' },
  { name: 'comparar', title: 'Comparar activos' },
  { name: 'costes', title: 'Costes' },
  { name: 'diario', title: 'Diario de decisiones' },
  { name: 'exportar', title: 'Exportar datos' },
  { name: 'seguridad', title: 'Seguridad' },
  // Se abre desde Fiscal
  { name: 'renta', title: 'Borrador para Renta Web' },
];

export default function TabsLayout() {
  const t = useTema();
  return (
    <View style={{ flex: 1 }}>
      <Tabs backBehavior="history" tabBar={(p) => <BarraSimon {...p} />} screenOptions={{
        headerStyle: { backgroundColor: t.tarjeta }, headerTintColor: t.texto,
        headerRight: () => <EstadoConexion />,
        headerLeft: () => (
          <View style={{ marginLeft: 14, marginRight: 2 }}>
            <LogoPrivacidad tam={28} version={VERSION} />
          </View>
        ),
      }}>
        {PESTANAS.map((p) => <Tabs.Screen key={p.name} name={p.name} options={{ title: p.title }} />)}
      </Tabs>
      <IntroSimon />
    </View>
  );
}
