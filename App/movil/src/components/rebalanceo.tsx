import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { exposicionDivisa, fueraDeBanda, planRebalanceo } from '../lib/analisis';
import { instrumento } from '../lib/calculos';
import { useDatos } from '../lib/datos';
import { simularVenta } from '../lib/fiscal';
import { eur, hoy, pct, signo } from '../lib/formato';
import { GANANCIAL, NOMBRE_PATA } from '../lib/tipos';
import { Barra, Chips, COLOR_PATA_TEXTO, Fila, T, Tarjeta, useTema } from './ui';

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

export function Rebalanceo() {
  const t = useTema();
  const d = useDatos();
  const { patas, total, posiciones } = d.calc;
  const [modo, setModo] = useState<'aportar' | 'vender'>('aportar');
  const fuera = fueraDeBanda(patas, d.objetivos);
  const bandas = useMemo(() => new Map(d.objetivos.map((o) => [o.pata, o.banda == null ? null : Number(o.banda)])), [d.objetivos]);
  const plan = useMemo(() => planRebalanceo(patas, total, posiciones, bandas), [patas, total, posiciones, bandas]);
  const dicta = plan.aportando.dicta;
  const mes = Number(d.config.rebalanceo?.mes ?? 1);
  const banda = d.objetivos.find((o) => o.banda != null)?.banda;
  const titularDCA = Number(d.config.aportacion?.titular_id ?? GANANCIAL);

  // Impuesto estimado de cada venta propuesta
  const ventas = useMemo(() => plan.pasos.flatMap((p) => p.ventas.map((v) => {
    const precio = v.pos.precio ?? 0;
    const sim = precio > 0 ? simularVenta({
      ops: d.operaciones, activos: d.mapaActivos, titulares: d.titulares, dividendos: d.dividendos,
      activo: v.pos.activo.id, titular: v.pos.titular_id, cantidad: v.importe / precio, precio, fecha: hoy(),
    }) : null;
    return { pata: p.pata, ...v, sim };
  })), [plan, d.operaciones, d.mapaActivos, d.titulares, d.dividendos]);
  const impuestoTotal = ventas.reduce((s, v) => s + (v.traspasable ? 0 : v.sim?.impuesto ?? 0), 0);
  const destinoFondo = plan.pasos.filter((p) => p.ajuste > 1).some((p) => {
    const ins = instrumento(d.instrumentos, p.pata, titularDCA);
    return ins ? d.mapaActivos.get(ins.activo_id)?.traspasable : false;
  });

  return (
    <Tarjeta titulo="Rebalanceo">
      {fuera.length ? fuera.map((p) => (
        <T key={p.pata} tam={13} color={t.mal}>{NOMBRE_PATA[p.pata]} fuera de banda: {pct(p.peso)} frente a {pct(p.objetivo)} (±{pct(p.banda)}).</T>
      )) : <T tam={13} color={t.bien}>Todas las patas están dentro de su banda{banda != null ? ` (±${Math.round(Number(banda) * 100)} puntos)` : ''}.</T>}
      <T tam={12} suave>Rebalanceo previsto: {MESES[mes - 1]}. Fuera de ese mes, solo si una pata se sale de la banda.</T>
      <Chips opciones={[{ valor: 'aportar', texto: 'Solo aportando' }, { valor: 'vender', texto: 'Vendiendo y comprando' }]} valor={modo} onCambio={setModo} />
      {modo === 'aportar' ? <>
        <Fila izq={<T peso="600">Dinero nuevo necesario</T>} der={eur(plan.aportando.necesario)} sub="Para llegar exactamente a los pesos objetivo sin vender nada" />
        {dicta && plan.aportando.necesario >= 1 ? (
          <T tam={13} suave>Lo marca {NOMBRE_PATA[dicta.pata]}, la pata más sobreponderada: vale {eur(dicta.valor)} y pesa el {pct(dicta.peso)} frente a un objetivo del {pct(dicta.objetivo)}. Como no se vende, para que pese su objetivo la cartera tiene que llegar a {eur(dicta.valor)} ÷ {pct(dicta.objetivo)} = {eur(plan.aportando.totalNecesario)}, es decir, {eur(plan.aportando.necesario)} más que los {eur(total)} de hoy. Ese dinero se reparte entre las demás patas así:</T>
        ) : null}
        {plan.aportando.compras.filter((c) => c.importe >= 1).map((c) => (
          <Fila key={c.pata} izq={<T color={COLOR_PATA_TEXTO[c.pata]} peso="600">{NOMBRE_PATA[c.pata]}</T>} der={`Comprar ${eur(c.importe)}`} />
        ))}
        <Fila izq="Solo para volver dentro de las bandas" der={eur(plan.aportando.necesarioBanda)}
          sub={plan.aportando.necesarioBanda < 1 ? 'Ya estás dentro de las bandas: no hace falta aportar nada' : 'Ninguna pata a más de la banda de su objetivo'} />
        <T tam={12} suave>Sin ventas no hay impuestos. Con tu aportación mensual, la tarjeta «Dónde hacer el DCA» ya reparte hacia las patas que faltan.</T>
      </> : <>
        {plan.pasos.filter((p) => Math.abs(p.ajuste) >= 1).sort((a, b) => a.ajuste - b.ajuste).map((p) => (
          <View key={p.pata} style={{ gap: 4 }}>
            <Fila izq={<T color={COLOR_PATA_TEXTO[p.pata]} peso="600">{NOMBRE_PATA[p.pata]}</T>}
              der={<T color={p.ajuste > 0 ? t.bien : t.mal} peso="600">{p.ajuste > 0 ? 'Comprar ' : 'Vender '}{eur(Math.abs(p.ajuste))}</T>} />
            {ventas.filter((v) => v.pata === p.pata).map((v) => (
              <Fila key={`${v.pos.activo.id}-${v.pos.titular_id}`} izq={<T tam={13}>· {v.pos.activo.nombre}</T>}
                sub={v.traspasable && destinoFondo ? 'Fondo: haz traspaso al de la pata que falta, sin impuestos'
                  : v.sim ? `Plusvalía ${signo(v.sim.ganancia, eur(v.sim.ganancia))} · IRPF ≈ ${eur(Math.max(0, v.sim.impuesto))}` : undefined}
                der={eur(v.importe)} />
            ))}
          </View>
        ))}
        <Fila izq={<T peso="600">Impuesto estimado del rebalanceo</T>} der={eur(Math.max(0, impuestoTotal))} colorDer={impuestoTotal > 0 ? t.mal : t.bien} />
        <T tam={12} suave>Se propone vender primero los fondos traspasables (sin impuestos si vas a otro fondo) y después lo que menos plusvalía tiene en %. Cada venta se estima por separado.</T>
      </>}
    </Tarjeta>
  );
}

export function Divisas() {
  const t = useTema();
  const d = useDatos();
  const e = useMemo(() => exposicionDivisa(d.calc.posiciones), [d.calc.posiciones]);
  const colores = [t.acento, '#F59E0B', '#10B981', '#8B5CF6', '#EF4444', '#06B6D4', t.suave];
  return (
    <Tarjeta titulo="Exposición por divisa">
      <Barra partes={e.divisas.map((x, i) => ({ valor: x.valor, color: colores[i % colores.length] }))} />
      {e.divisas.map((x, i) => (
        <Fila key={x.moneda} izq={<T color={colores[i % colores.length]} peso="600">{x.moneda}</T>} der={pct(x.peso)} sub={eur(x.valor)} />
      ))}
      <T tam={12} suave>Según dónde están las empresas o el activo de cada fondo, no la moneda en que cotiza: un MSCI World en euros depende en su mayoría del dólar, y el oro se fija en dólares.</T>
    </Tarjeta>
  );
}
