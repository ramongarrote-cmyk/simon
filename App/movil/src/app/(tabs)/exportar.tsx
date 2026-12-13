import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useState } from 'react';
import { Platform } from 'react-native';
import { Alert } from '../../lib/aviso';
import { Boton, Pantalla, T, Tarjeta } from '../../components/ui';
import { useDatos } from '../../lib/datos';
import { dividendoEur } from '../../lib/fiscal';
import { hoy } from '../../lib/formato';

/** CSV con ; y coma decimal (abre bien en Excel en español). */
function csv(cabecera: string[], filas: (string | number | boolean | null | undefined)[][]) {
  const c = (v: string | number | boolean | null | undefined) => {
    if (v == null) return '';
    if (typeof v === 'number') return String(v).replace('.', ',');
    const s = String(v);
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + [cabecera, ...filas].map((f) => f.map(c).join(';')).join('\r\n');
}

export default function Exportar() {
  const d = useDatos();
  const [ocupado, setOcupado] = useState(false);
  const nombre = (id: number) => d.mapaActivos.get(id)?.nombre ?? '';
  const titular = (id: number) => d.titulares.find((x) => x.id === id)?.nombre ?? '';
  const cuenta = (id: number | null) => d.cuentas.find((x) => x.id === id)?.nombre ?? '';
  const plataforma = (id: number | null) => d.plataformas.find((x) => x.id === id)?.nombre ?? '';

  const conjuntos: { clave: string; texto: string; generar: () => string }[] = [
    { clave: 'operaciones', texto: `Operaciones (${d.operaciones.length})`, generar: () => csv(
      ['id', 'fecha', 'activo', 'isin', 'tipo', 'motivo', 'cantidad', 'precio', 'moneda', 'tipo_cambio', 'importe_eur', 'gastos_eur', 'origen', 'cuenta', 'plataforma', 'traspaso_id', 'razon', 'notas'],
      [...d.operaciones].sort((a, b) => (a.fecha < b.fecha ? -1 : 1)).map((o) => [o.id, o.fecha, nombre(o.activo_id), d.mapaActivos.get(o.activo_id)?.isin, o.tipo, o.motivo,
        o.cantidad, o.precio, o.moneda, o.tipo_cambio, o.importe_eur, o.gastos_eur, titular(o.titular_id), cuenta(o.cuenta_id), plataforma(o.plataforma_id), o.traspaso_id, o.razon, o.notas])) },
    { clave: 'dividendos', texto: `Dividendos (${d.dividendos.length})`, generar: () => csv(
      ['id', 'fecha', 'activo', 'origen', 'bruto', 'retencion', 'gastos', 'liquido', 'moneda', 'bruto_eur', 'liquido_eur'],
      d.dividendos.map((x) => { const e = dividendoEur(x); return [x.id, x.fecha, nombre(x.activo_id), titular(x.titular_id), x.bruto, x.retencion, x.gastos, x.liquido, x.moneda, e.bruto, e.liquido]; })) },
    { clave: 'posiciones', texto: `Posiciones abiertas (${d.calc.posiciones.length})`, generar: () => csv(
      ['activo', 'isin', 'origen', 'pata', 'en_sistema', 'cantidad', 'coste_eur', 'precio_eur', 'fecha_precio', 'valor_eur', 'plusvalia_eur'],
      d.calc.posiciones.map((p) => [p.activo.nombre, p.activo.isin, titular(p.titular_id), p.activo.pata, p.activo.en_sistema, p.cantidad, p.coste, p.precio, p.fecha_precio, p.valor, p.ganancia])) },
    { clave: 'ventas', texto: `Ventas con plusvalía FIFO (${d.calc.realizadas.length} lotes)`, generar: () => csv(
      ['fecha_venta', 'fecha_compra', 'activo', 'origen', 'cantidad', 'coste_eur', 'venta_eur', 'ganancia_eur'],
      d.calc.realizadas.map((r) => [r.fecha_venta, r.fecha_compra, nombre(r.activo_id), titular(r.titular_id), r.cantidad, r.coste, r.venta, r.ganancia])) },
    { clave: 'activos', texto: `Activos (${d.activos.length})`, generar: () => csv(
      ['id', 'nombre', 'isin', 'simbolo', 'tipo', 'moneda', 'pata', 'en_sistema', 'traspasable', 'vigente', 'ter'],
      d.activos.map((a) => [a.id, a.nombre, a.isin, a.simbolo_precio, a.tipo, a.moneda, a.pata, a.en_sistema, a.traspasable, a.vigente, a.ter])) },
  ];

  async function compartir(c: (typeof conjuntos)[number]) {
    setOcupado(true);
    try {
      if (Platform.OS === 'web') {
        // En el navegador: descarga directa del archivo
        const url = URL.createObjectURL(new Blob([c.generar()], { type: 'text/csv;charset=utf-8' }));
        const a = document.createElement('a'); a.href = url; a.download = `${c.clave}-${hoy()}.csv`; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        return;
      }
      const f = new File(Paths.cache, `${c.clave}-${hoy()}.csv`);
      await f.write(c.generar());
      if (!(await Sharing.isAvailableAsync())) throw new Error('Este dispositivo no permite compartir archivos.');
      await Sharing.shareAsync(f.uri, { mimeType: 'text/csv', dialogTitle: c.texto });
    } catch (e: any) {
      Alert.alert('No se ha podido exportar', String(e?.message ?? e));
    } finally { setOcupado(false); }
  }

  return (
    <Pantalla cargando={d.cargando || ocupado}>
      <Tarjeta titulo="Exportar a CSV">
        <T tam={13} suave>Cada botón genera un archivo CSV (separado por punto y coma, se abre en Excel) y te deja guardarlo o enviarlo donde quieras: Drive, correo, archivos del móvil…</T>
        {conjuntos.map((c) => <Boton key={c.clave} texto={c.texto} secundario onPress={() => compartir(c)} deshabilitado={ocupado} />)}
      </Tarjeta>
    </Pantalla>
  );
}
