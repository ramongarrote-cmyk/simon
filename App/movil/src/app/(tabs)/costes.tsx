import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable } from 'react-native';
import { Fila, Pantalla, T, Tarjeta, useTema } from '../../components/ui';
import { costes } from '../../lib/analisis';
import { useDatos } from '../../lib/datos';
import { eur, pct } from '../../lib/formato';

export default function Costes() {
  const t = useTema();
  const d = useDatos();
  const c = useMemo(() => costes(d.operaciones, d.dividendos, d.calc.posiciones), [d.operaciones, d.dividendos, d.calc.posiciones]);
  const totalCom = c.porAnio.reduce((s, [, v]) => s + v.comisiones + v.gastosDiv, 0);

  return (
    <Pantalla cargando={d.cargando} onRefrescar={d.refrescar}>
      <Tarjeta titulo="Coste anual de lo que tienes">
        <T tam={28} peso="700">{eur(c.terAnual)}</T>
        <T tam={13} suave>{pct(c.terMedio)} de media sobre la cartera. Es el TER (gastos corrientes) de cada fondo; se descuenta de su valor liquidativo cada día.</T>
        {c.fondos.filter((f) => f.pos.activo.tipo !== 'accion').sort((a, b) => (b.coste ?? 0) - (a.coste ?? 0)).map((f) => (
          <Pressable key={`${f.pos.activo.id}-${f.pos.titular_id}`} onPress={() => router.push(`/posicion/${f.pos.activo.id}-${f.pos.titular_id}`)}>
            <Fila izq={f.pos.activo.nombre} sub={`${f.ter == null ? 'TER sin dato' : `TER ${pct(f.ter)}`}${f.pos.activo.ter_estimado ? ' (aproximado, revísalo)' : ''} · valor ${eur(f.pos.valor)}`}
              der={f.coste == null ? '—' : eur(f.coste, true)} colorDer={f.coste == null ? t.mal : t.texto} />
          </Pressable>
        ))}
        <T tam={12} suave>Toca un fondo para corregir su TER en su ficha.</T>
      </Tarjeta>

      <Tarjeta titulo="Comisiones pagadas">
        <Fila izq={<T peso="600">Total histórico</T>} der={eur(totalCom, true)} />
        {c.porAnio.map(([y, v]) => (
          <Fila key={y} izq={String(y)} sub={v.gastosDiv ? `Órdenes ${eur(v.comisiones, true)} · cobro de dividendos ${eur(v.gastosDiv, true)}` : undefined}
            der={eur(v.comisiones + v.gastosDiv, true)} />
        ))}
        <T tam={12} suave>Gastos anotados en cada orden (comisión del broker, cánones) y en los cobros de dividendos.</T>
      </Tarjeta>
    </Pantalla>
  );
}
