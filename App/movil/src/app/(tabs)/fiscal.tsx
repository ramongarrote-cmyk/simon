import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { InformeAnual } from '../../components/informe';
import { ChipsMulti, Fila, Pantalla, T, Tarjeta, useTema } from '../../components/ui';
import { bienesExtranjero, esExtranjero720 } from '../../lib/analisis';
import { fiscalPorAnio } from '../../lib/calculos';
import { useDatos } from '../../lib/datos';
import { compensacion, cuotaAhorro, dividendoEur, perdidasBloqueadas, personasDe, retencionOrigen } from '../../lib/fiscal';
import { eur, fechaCorta, num, pct, signo } from '../../lib/formato';
import { supabase } from '../../lib/supabase';
import { GANANCIAL, type Plataforma } from '../../lib/tipos';

export default function Fiscal() {
  const t = useTema();
  const d = useDatos();
  const porAnio = useMemo(() => fiscalPorAnio(d.calc.realizadas), [d.calc.realizadas]);
  const anios = [...new Set([...porAnio.keys(), ...d.dividendos.map((x) => Number(x.fecha.slice(0, 4)))])].sort((a, b) => b - a);
  const [sel, setSel] = useState<number[]>([anios[0] ?? new Date().getFullYear()]);
  const elegidos = sel.length ? sel : [];
  const e = elegidos.reduce((acc, y) => {
    const x = porAnio.get(y);
    if (x) { acc.ramon += x.ramon; acc.leo += x.leo; acc.ganancial += x.ganancial; acc.filas.push(...x.filas); }
    return acc;
  }, { ramon: 0, leo: 0, ganancial: 0, filas: [] as NonNullable<ReturnType<typeof porAnio.get>>['filas'] });
  const divs = d.dividendos.filter((x) => elegidos.includes(Number(x.fecha.slice(0, 4))));
  const orden = [...elegidos].sort();
  const anio = !orden.length ? '—' : orden.length === 1 ? String(orden[0])
    : orden.every((y, i) => !i || y === orden[i - 1] + 1) ? `${orden[0]}–${orden.at(-1)}` : orden.join(', ');
  // Por origen: privativo de cada persona y ganancial. Para la declaracion, lo ganancial va al 50 %.
  const personas = useMemo(() => personasDe(d.titulares), [d.titulares]);
  const porOrigen = (lista: { titular_id: number; v: number }[]) => {
    const o = new Map<number, number>();
    for (const x of lista) o.set(x.titular_id, (o.get(x.titular_id) ?? 0) + x.v);
    const gan = o.get(GANANCIAL) ?? 0;
    return {
      ganancial: gan,
      privativo: personas.map((p) => ({ nombre: p.nombre, v: o.get(p.id) ?? 0 })).filter((p) => Math.abs(p.v) > 0.005),
      declaracion: personas.map((p) => ({ nombre: p.nombre, privado: o.get(p.id) ?? 0, v: (o.get(p.id) ?? 0) + gan / 2 }))
        .filter((p) => Math.abs(p.v) > 0.005),
    };
  };
  const gp = porOrigen(e.filas.map((r) => ({ titular_id: r.titular_id, v: r.ganancia })));
  const bru = porOrigen(divs.map((x) => ({ titular_id: x.titular_id, v: dividendoEur(x).bruto })));
  const ret = porOrigen(divs.map((x) => ({ titular_id: x.titular_id, v: dividendoEur(x).retencion })));
  const sinCambio = divs.filter((x) => !dividendoEur(x).convertido).length;
  const origenExt = retencionOrigen(divs, d.mapaActivos);
  const color = (v: number) => (v >= 0 ? t.bien : t.mal);
  const filas = [...(e?.filas ?? [])].sort((a, b) => (a.fecha_venta < b.fecha_venta ? 1 : -1));
  // Ventas agrupadas por valor y titular (en la renta se declara una vez cada valor, con los importes sumados)
  const grupos = (() => {
    const m = new Map<string, { clave: string; activo_id: number; titular_id: number; filas: typeof filas; coste: number; venta: number; ganancia: number; ventas: string }>();
    for (const r of filas) {
      const k = `${r.activo_id}-${r.titular_id}`;
      const g = m.get(k) ?? { clave: k, activo_id: r.activo_id, titular_id: r.titular_id, filas: [], coste: 0, venta: 0, ganancia: 0, ventas: '' };
      g.filas.push(r); g.coste += r.coste; g.venta += r.venta; g.ganancia += r.ganancia;
      m.set(k, g);
    }
    for (const g of m.values()) {
      const f = [...new Set(g.filas.map((r) => r.fecha_venta))].sort();
      g.ventas = f.length === 1 ? fechaCorta(f[0]) : `${fechaCorta(f[0])} a ${fechaCorta(f.at(-1)!)} (${f.length} ventas)`;
    }
    const nombre = (id: number) => d.mapaActivos.get(id)?.nombre ?? '';
    return [...m.values()].sort((a, b) => nombre(a.activo_id).localeCompare(nombre(b.activo_id), 'es') || a.titular_id - b.titular_id);
  })();
  const [abiertos, setAbiertos] = useState<Set<string>>(new Set());
  const alternar = (k: string) => setAbiertos((a) => { const n = new Set(a); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  // Compensacion por persona (todos los años) y regla de los 2 meses
  const comp = useMemo(() => personas.map((p) => ({ persona: p, anios: compensacion(d.calc.realizadas, d.dividendos, p.id) })),
    [personas, d.calc.realizadas, d.dividendos]);
  const bloqueadas = useMemo(() => perdidasBloqueadas(d.operaciones, d.calc.realizadas, d.mapaActivos), [d.operaciones, d.calc.realizadas, d.mapaActivos]);
  const bloqSel = bloqueadas.filter((b) => elegidos.includes(Number(b.realizada.fecha_venta.slice(0, 4))));

  // Fin de año: perdidas latentes que podrian compensar lo ganado este año
  const esteAnio = new Date().getFullYear();
  const latentesNeg = d.calc.posiciones.filter((p) => p.ganancia < -1 && p.activo.tipo !== 'plan_pensiones').sort((a, b) => a.ganancia - b.ganancia);
  const ahorro = comp.map((c) => {
    const a = c.anios.find((x) => x.anio === esteAnio);
    const perdidas = latentesNeg.reduce((s, p) => s + p.ganancia * (p.titular_id === GANANCIAL ? 0.5 : p.titular_id === c.persona.id ? 1 : 0), 0);
    if (!a || a.gp <= 0 || perdidas >= 0) return { persona: c.persona, gp: a?.gp ?? 0, perdidas, ahorro: 0 };
    const nuevaBase = Math.max(0, a.base + Math.max(perdidas, -a.gp));
    return { persona: c.persona, gp: a.gp, perdidas, ahorro: a.cuota - cuotaAhorro(nuevaBase) };
  });

  // Modelo 720 / 721
  const extranjero = useMemo(() => bienesExtranjero(d.operaciones, d.cuentas, d.plataformas, d.mapaActivos, d.precios, d.titulares),
    [d.operaciones, d.cuentas, d.plataformas, d.mapaActivos, d.precios, d.titulares]);
  const platDudosas = d.plataformas.filter((p) => (p.pais && p.pais !== 'ES') || p.extranjero_720 != null);
  const [guardando, setGuardando] = useState<number | null>(null);
  const cambiar720 = async (p: Plataforma) => {
    setGuardando(p.id);
    await supabase.from('plataformas').update({ extranjero_720: !esExtranjero720(p) }).eq('id', p.id);
    await d.recargar();
    setGuardando(null);
  };

  return (
    <Pantalla cargando={d.cargando} onRefrescar={d.refrescar}>
      <ChipsMulti opciones={anios.map((y) => ({ valor: y, texto: String(y) }))} valores={sel} onCambio={setSel} />
      <T tam={12} suave>Puedes marcar varios años: se suman.</T>
      <Pressable onPress={() => router.push('/renta')}>
        <Tarjeta titulo="Borrador para Renta Web">
          <Fila izq="Las cifras de un año y una persona, en el orden de la declaración" der={<T color={t.suave}>›</T>} />
        </Tarjeta>
      </Pressable>
      <InformeAnual />
      <Tarjeta titulo={`Ganancias y pérdidas patrimoniales ${anio}`}>
        <Fila izq="Ganancial" der={signo(gp.ganancial, eur(gp.ganancial, true))} colorDer={color(gp.ganancial)} />
        {gp.privativo.map((p) => <Fila key={p.nombre} izq={`${p.nombre} (privativo)`} der={signo(p.v, eur(p.v, true))} colorDer={color(p.v)} />)}
        <T tam={13} peso="600">En la declaración</T>
        {gp.declaracion.map((p) => (
          <Fila key={p.nombre} izq={p.nombre} sub={Math.abs(p.privado) > 0.005 ? 'Privativo + 50 % de lo ganancial' : '50 % de lo ganancial'}
            der={signo(p.v, eur(p.v, true))} colorDer={color(p.v)} />
        ))}
        {bloqSel.length ? <T tam={12} color={t.mal}>Incluye {eur(-bloqSel.reduce((s, b) => s + b.bloqueada, 0), true)} de pérdidas que la regla de los 2 meses no deja imputar en el año de la venta (ver abajo).</T> : null}
        <T tam={12} suave>Calculado por FIFO desde las órdenes. Los traspasos entre fondos y los splits no generan ganancia. Los planes de pensiones no cuentan aquí: su rescate tributa como rendimiento del trabajo.</T>
      </Tarjeta>

      <Tarjeta titulo={`Dividendos ${anio}`}>
        <Fila izq="Ganancial" sub={`Retención ${eur(ret.ganancial, true)}`} der={eur(bru.ganancial, true)} />
        {bru.privativo.map((p) => (
          <Fila key={p.nombre} izq={`${p.nombre} (privativo)`} sub={`Retención ${eur(ret.privativo.find((r) => r.nombre === p.nombre)?.v ?? 0, true)}`} der={eur(p.v, true)} />
        ))}
        <T tam={13} peso="600">En la declaración</T>
        {bru.declaracion.map((p) => (
          <Fila key={p.nombre} izq={p.nombre} sub={`Retención ${eur(ret.declaracion.find((r) => r.nombre === p.nombre)?.v ?? 0, true)}`} der={eur(p.v, true)} />
        ))}
        {origenExt.pagada > 0 ? <Fila izq="Retenido en el extranjero" der={eur(origenExt.pagada, true)}
          sub={`Deducible por doble imposición internacional ≈ ${eur(origenExt.deducible, true)} (como máximo el 19 % del bruto)`} /> : null}
        <T tam={12} suave>{divs.length} cobros, en euros al cambio del día de cobro.{sinCambio ? ` ${sinCambio} sin tipo de cambio: van en su moneda.` : ''} En valores extranjeros se toma la retención anotada como retenida en origen.</T>
      </Tarjeta>

      <Tarjeta titulo="Base del ahorro y pérdidas a compensar">
        {comp.map((c) => {
          const ult = c.anios.at(-1);
          const pend = ult?.pendienteFin.reduce((s, p) => s + p.importe, 0) ?? 0;
          return (
            <Fila key={c.persona.id} izq={<T peso="600">{c.persona.nombre}</T>}
              sub={c.anios.filter((a) => elegidos.includes(a.anio)).map((a) =>
                `${a.anio}: ganancias ${signo(a.gp, eur(a.gp))} · dividendos ${eur(a.rcm)}${a.compensadoAnterior ? ` · compensa ${eur(a.compensadoAnterior)} de años anteriores` : ''}${a.cruce ? ` · cruce 25 % ${eur(a.cruce)}` : ''} · base ${eur(a.base)} · cuota ≈ ${eur(a.cuota)}`).join('\n') || 'Sin datos en los años marcados'}
              der={pend > 0 ? `${eur(pend)} pendientes` : 'Nada pendiente'} colorDer={pend > 0 ? t.acento : t.suave} />
          );
        })}
        {comp.flatMap((c) => (c.anios.at(-1)?.pendienteFin ?? []).map((p) => (
          <T key={`${c.persona.id}-${p.anio}`} tam={12} suave>{c.persona.nombre}: {eur(p.importe)} de pérdidas de {p.anio}, compensables hasta {p.anio + 4}.</T>
        )))}
        <T tam={12} suave>Saldo negativo de ganancias: compensa hasta el 25 % de los dividendos del año; el resto, en los 4 años siguientes. Solo con los datos de la app (dividendos brutos; no incluye intereses de cuentas).</T>
      </Tarjeta>

      {latentesNeg.length && ahorro.some((a) => a.gp > 0) ? (
        <Tarjeta titulo={`Antes del 31 de diciembre de ${esteAnio}`}>
          {ahorro.filter((a) => a.gp > 0).map((a) => (
            <Fila key={a.persona.id} izq={a.persona.nombre} sub={`Ganancias ${esteAnio}: ${eur(a.gp)} · pérdidas latentes que le tocan: ${eur(a.perdidas)}`}
              der={a.ahorro > 0 ? `Ahorro ≈ ${eur(a.ahorro)}` : '—'} colorDer={t.bien} />
          ))}
          {latentesNeg.slice(0, 6).map((p) => (
            <Pressable key={`${p.activo.id}-${p.titular_id}`} onPress={() => router.push(`/posicion/${p.activo.id}-${p.titular_id}`)}>
              <Fila izq={<T tam={13}>· {p.activo.nombre}</T>} der={eur(p.ganancia)} colorDer={t.mal} sub="Toca para simular la venta" />
            </Pressable>
          ))}
          <T tam={12} suave>Vender con pérdidas compensa lo ganado. Si quieres seguir invertido, no recompres el mismo valor en 2 meses (1 año si es un fondo) o la pérdida no contará; puedes comprar otro equivalente.</T>
        </Tarjeta>
      ) : null}

      {bloqueadas.length ? (
        <Tarjeta titulo="Regla de los 2 meses">
          {(bloqSel.length ? bloqSel : bloqueadas.slice(0, 8)).map((b, i) => (
            <Fila key={i} izq={d.mapaActivos.get(b.realizada.activo_id)?.nombre ?? '?'}
              sub={`Venta ${fechaCorta(b.realizada.fecha_venta)} con pérdida ${eur(b.perdida)}; recompra ${b.recompras.map((o) => fechaCorta(o.fecha)).join(', ')} (plazo ${b.meses === 12 ? '1 año' : '2 meses'})`}
              der={eur(b.bloqueada)} colorDer={t.mal} />
          ))}
          <T tam={12} suave>Pérdidas que Hacienda no deja imputar en el año de la venta porque se compró el mismo valor poco antes o después; se imputan cuando se venden esos títulos recomprados. Revisa si en su día las declaraste. {bloqSel.length ? '' : 'Ninguna en los años marcados; se muestran las últimas.'}</T>
        </Tarjeta>
      ) : null}

      <Tarjeta titulo="Bienes en el extranjero (Modelos 720 y 721)">
        {extranjero.map((x) => (
          <Fila key={x.persona} izq={<T peso="600">{x.persona}</T>}
            sub={x.detalle.length ? [...new Set(x.detalle.map((y) => `${y.plataforma} (${y.pais})`))].join(', ') : 'Nada fuera de España'}
            der={`${eur(x.valores)}${x.cripto ? ` + ${eur(x.cripto)} cripto` : ''}`}
            colorDer={x.valores > 50000 || x.cripto > 50000 ? t.mal : t.texto} />
        ))}
        {extranjero.some((x) => x.valores > 50000 || x.cripto > 50000)
          ? <T tam={13} color={t.mal}>Se superan 50.000 € en alguna categoría: si a 31 de diciembre sigue así, hay que presentar el 720 (o el 721 si es cripto) antes del 31 de marzo.</T>
          : <T tam={13} color={t.bien}>Por debajo de 50.000 € por persona y categoría: no hay obligación con los valores de hoy.</T>}
        <T tam={12} suave>Cuenta dónde están depositados los valores (la entidad que los custodia y su país), no el IBAN de la cuenta de efectivo. Cada titular o cotitular de la cuenta cuenta el valor completo. Obliga el valor a 31 de diciembre; si ya se presentó, solo hay que repetir si sube más de 20.000 €.</T>
        <T peso="600" tam={14}>Qué plataformas cuentan</T>
        {platDudosas.map((p) => {
          const si = esExtranjero720(p);
          return (
            <Pressable key={p.id} onPress={() => cambiar720(p)} disabled={guardando != null}>
              <Fila izq={`${p.nombre}${p.pais ? ` (${p.pais})` : ''}`}
                sub={p.extranjero_720 == null ? 'Según el país de la entidad · toca para cambiarlo' : 'Decidido por ti · toca para cambiarlo'}
                der={<View style={{ paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10, backgroundColor: si ? t.mal : t.borde }}>
                  <T tam={12} color={si ? '#fff' : t.texto}>{guardando === p.id ? '…' : si ? 'Extranjero' : 'No cuenta'}</T>
                </View>} />
            </Pressable>
          );
        })}
        <T tam={12} suave>Trade Republic (banco alemán) y Revolut (valores en Revolut Securities Europe, Lituania) custodian fuera de España aunque den IBAN español: en principio cuentan. Si tu asesor te dice lo contrario, márcalas como «No cuenta».</T>
      </Tarjeta>

      <Tarjeta titulo={`Ventas ${anio} (${grupos.length} ${grupos.length === 1 ? 'valor' : 'valores'}, ${filas.length} lotes)`}>
        {grupos.map((g) => {
          const abierto = abiertos.has(g.clave);
          const nombre = d.mapaActivos.get(g.activo_id)?.nombre ?? '?';
          const titular = d.titulares.find((x) => x.id === g.titular_id)?.nombre;
          return (
            <View key={g.clave}>
              <Pressable onPress={() => alternar(g.clave)} disabled={g.filas.length < 2}>
                <Fila izq={`${g.filas.length > 1 ? (abierto ? '▾ ' : '▸ ') : ''}${nombre}`}
                  sub={`${titular} · ${g.filas.length > 1 ? `${g.filas.length} lotes · ` : `compra ${fechaCorta(g.filas[0].fecha_compra)} · `}venta ${g.ventas}${'\n'}Adquisición ${eur(g.coste, true)} → transmisión ${eur(g.venta, true)}`}
                  der={signo(g.ganancia, eur(g.ganancia, true))} colorDer={color(g.ganancia)} />
              </Pressable>
              {abierto ? (
                <View style={{ paddingLeft: 14, gap: 2 }}>
                  {g.filas.map((r, i) => (
                    <Fila key={i} izq={<T tam={13}>{num(r.cantidad)} tít.</T>}
                      sub={`compra ${fechaCorta(r.fecha_compra)} · venta ${fechaCorta(r.fecha_venta)} · ${eur(r.coste, true)} → ${eur(r.venta, true)}`}
                      der={<T tam={13} color={color(r.ganancia)}>{signo(r.ganancia, eur(r.ganancia, true))}</T>} />
                  ))}
                </View>
              ) : null}
            </View>
          );
        })}
        <T tam={12} suave>Agrupadas por valor y titular, como se declaran en la renta (valores de adquisición y transmisión sumados). Toca un valor con varios lotes para ver el detalle.</T>
      </Tarjeta>
      <T tam={11} suave>Estimaciones orientativas con la escala del ahorro vigente ({pct(0.19)} a {pct(0.30)}). No sustituyen a la declaración.</T>
    </Pantalla>
  );
}
