import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Chips, Fila, Pantalla, T, Tarjeta, useTema } from '../../components/ui';
import { useDatos } from '../../lib/datos';
import { borradorRenta, NOMBRE_CLASE, personasDe, type RcmRenta } from '../../lib/fiscal';
import { eur, signo } from '../../lib/formato';

/**
 * Borrador para Renta Web: las cifras del año y de una persona (lo ganancial al 50 %) en el orden en que
 * las pide la declaración. Se toman de los mismos cálculos que la pantalla Fiscal.
 */
export default function Renta() {
  const t = useTema();
  const d = useDatos();
  const personas = useMemo(() => personasDe(d.titulares), [d.titulares]);
  const esteAnio = new Date().getFullYear();
  const anios = useMemo(() => [...new Set([...d.calc.realizadas.map((r) => Number(r.fecha_venta.slice(0, 4))),
    ...d.dividendos.map((x) => Number(x.fecha.slice(0, 4)))])].sort((a, b) => b - a), [d.calc.realizadas, d.dividendos]);
  // Por defecto, el último año cerrado (el que se declara en primavera)
  const [anio, setAnio] = useState<number>(anios.includes(esteAnio - 1) ? esteAnio - 1 : anios[0] ?? esteAnio - 1);
  const [personaId, setPersonaId] = useState<number | null>(null);
  const persona = personas.find((p) => p.id === personaId) ?? personas[0];

  const b = useMemo(() => persona ? borradorRenta({
    anio, persona, ops: d.operaciones, realizadas: d.calc.realizadas, dividendos: d.dividendos, activos: d.mapaActivos,
  }) : null, [anio, persona, d.operaciones, d.calc.realizadas, d.dividendos, d.mapaActivos]);
  const color = (v: number) => (v >= 0 ? t.bien : t.mal);

  const bloqueRcm = (titulo: string, x: RcmRenta, nota: string) => (
    <View style={{ gap: 2 }}>
      <T tam={14} peso="600">{titulo}</T>
      {x.cobros ? <>
        <Fila izq="Ingresos íntegros" der={eur(x.integro, true)} />
        <Fila izq="Retenciones e ingresos a cuenta" der={eur(x.retencion, true)} />
        {x.gastos ? <Fila izq="Gastos de administración y depósito" der={eur(x.gastos, true)} /> : null}
        <T tam={12} suave>{x.cobros} cobros: {x.activos.join(', ')}. {nota}</T>
      </> : <T tam={13} suave>Nada en {anio}.</T>}
    </View>
  );

  return (
    <Pantalla cargando={d.cargando} onRefrescar={d.refrescar}>
      <Chips opciones={anios.map((y) => ({ valor: y, texto: String(y) }))} valor={anio} onCambio={setAnio} />
      {personas.length > 1 ? <Chips opciones={personas.map((p) => ({ valor: p.id, texto: p.nombre }))} valor={persona?.id ?? null} onCambio={setPersonaId} /> : null}
      <T tam={12} suave>Renta {anio}, que se presenta en {anio + 1}. {personas.length > 1 ? 'Lo ganancial va al 50 % a cada persona.' : ''}</T>

      {!b ? null : <>
        <Tarjeta titulo="Rendimientos del capital mobiliario">
          {bloqueRcm('Dividendos y participaciones en beneficios', b.dividendos, 'Fondos, ETF y acciones.')}
          {bloqueRcm('Intereses de cuentas, depósitos y otros', b.intereses, 'Revisa que cada uno vaya en su casilla (los préstamos de crowdfunding son intereses).')}
          <T tam={12} suave>En valores extranjeros la retención anotada se toma como pagada en el extranjero: no va aquí, va en la deducción por doble imposición (abajo). Si tu bróker además retuvo en España, súmala según su informe fiscal.</T>
        </Tarjeta>

        <Tarjeta titulo="Ganancias y pérdidas por transmisiones">
          {b.transmisiones.length ? b.transmisiones.map((g) => (
            <View key={g.clase} style={{ gap: 2 }}>
              <T tam={14} peso="600">{NOMBRE_CLASE[g.clase]}</T>
              {g.valores.map((v) => (
                <Fila key={v.activo.id} izq={v.activo.nombre}
                  sub={`${v.activo.isin ?? 'sin ISIN'} · ${v.ventas} ${v.ventas === 1 ? 'venta' : 'ventas'}\nTransmisión ${eur(v.transmision, true)} · adquisición ${eur(v.adquisicion, true)}${v.noImputable ? `\nPérdida no imputable (recompra) ${eur(v.noImputable, true)}` : ''}${v.retencion ? `\nRetención ${eur(v.retencion, true)}` : ''}`}
                  der={signo(v.resultado, eur(v.resultado, true))} colorDer={color(v.resultado)} />
              ))}
              <Fila izq={<T tam={13} peso="600">Total</T>} sub={`Transmisión ${eur(g.transmision, true)} · adquisición ${eur(g.adquisicion, true)}`}
                der={signo(g.resultado, eur(g.resultado, true))} colorDer={color(g.resultado)} />
            </View>
          )) : <T tam={13} suave>Sin ventas en {anio}.</T>}
          <T tam={12} suave>Un apartado por valor (ISIN), con los importes sumados de todas sus ventas. Transmisión: lo cobrado menos gastos; adquisición: lo pagado más gastos (FIFO). Los traspasos entre fondos no se declaran. Compara con los datos fiscales de Hacienda: si un fondo aparece allí, suele bastar con revisarlo.</T>
        </Tarjeta>

        {b.extranjero.rendimientos > 0 ? (
          <Tarjeta titulo="Deducción por doble imposición internacional">
            <Fila izq="Rendimientos obtenidos en el extranjero" der={eur(b.extranjero.rendimientos, true)} />
            <Fila izq="Impuesto pagado en el extranjero" der={eur(b.extranjero.pagado, true)} />
            <Fila izq="Deducible (aprox.)" der={eur(b.extranjero.deducible, true)} sub="Como máximo el 19 % del bruto de cada cobro" />
            <T tam={12} suave>Valores con ISIN no español. Lo retenido de más en origen no se deduce aquí: se reclama al otro país.</T>
          </Tarjeta>
        ) : null}

        <Tarjeta titulo="Compensación y base del ahorro (estimación)">
          {b.pendientesInicio.length ? b.pendientesInicio.map((p) => (
            <Fila key={p.anio} izq={`Pérdidas pendientes de ${p.anio}`} der={eur(p.importe, true)} sub={`Compensables hasta ${p.anio + 4}`} />
          )) : <T tam={13} suave>Sin pérdidas pendientes de años anteriores (según la app).</T>}
          {b.compensacion ? <>
            <Fila izq="Saldo de ganancias y pérdidas" der={signo(b.compensacion.gp, eur(b.compensacion.gp, true))} colorDer={color(b.compensacion.gp)} />
            {b.compensacion.cruce ? <Fila izq="Compensado contra el 25 % de rendimientos" der={eur(b.compensacion.cruce, true)} /> : null}
            {b.compensacion.compensadoAnterior ? <Fila izq="Aplicado de años anteriores" der={eur(b.compensacion.compensadoAnterior, true)} /> : null}
            <Fila izq={<T peso="600">Base del ahorro</T>} der={eur(b.compensacion.base, true)} />
            <Fila izq="Cuota estimada" der={eur(b.compensacion.cuota, true)} />
            <Fila izq="Retenciones ya pagadas" der={eur(b.retenciones, true)} />
            {(b.compensacion.pendienteFin.filter((p) => p.anio === anio)).map((p) => (
              <Fila key={p.anio} izq={`Pérdidas de ${anio} para los próximos años`} der={eur(p.importe, true)} sub={`Compensables hasta ${anio + 4}`} />
            ))}
          </> : null}
          <T tam={12} suave>Renta Web arrastra solo las pérdidas pendientes de tu declaración anterior: si no coinciden con estas, manda la de Hacienda. La estimación no descuenta gastos ni pérdidas no imputables por recompra, y no incluye intereses de cuentas que no estén en la app.</T>
        </Tarjeta>
        {b.sinCambio ? <T tam={12} color={t.mal}>{b.sinCambio} cobros sin tipo de cambio: van en su moneda, no en euros.</T> : null}
      </>}
      <T tam={11} suave>Borrador orientativo para ayudarte a rellenar Renta Web. No sustituye a los datos fiscales ni a la declaración.</T>
    </Pantalla>
  );
}
