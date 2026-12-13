export type Pata = 'RV' | 'ORO' | 'RF' | 'CASH';
export const PATAS: Pata[] = ['RV', 'ORO', 'RF', 'CASH'];
export const NOMBRE_PATA: Record<Pata, string> = { RV: 'Renta variable', ORO: 'Oro', RF: 'Renta fija', CASH: 'Monetario' };

export interface Activo {
  id: number; nombre: string; isin: string | null; simbolo_precio: string | null; moneda: string;
  tipo: string; pata: Pata | null; en_sistema: boolean; traspasable: boolean; vigente: boolean; notas: string | null;
  ter: number | null; ter_estimado: boolean; exposicion: Record<string, number> | null;
  /** Ajuste manual de decimales del precio (null = deducir de las operaciones). */
  decimales_precio?: number | null;
}
export interface Titular { id: number; nombre: string }
export interface Plataforma { id: number; nombre: string; pais: string | null; extranjero_720: boolean | null }
/** Cuenta en un broker: plataforma + titular de la cuenta. El origen del dinero va en cada operacion (titular_id). */
export interface Cuenta {
  id: number; nombre: string; plataforma_id: number | null; titular: string; cotitular: string | null;
  origen_defecto: number; activa: boolean; notas: string | null;
}
export interface Operacion {
  id: number; fecha: string; activo_id: number; titular_id: number; plataforma_id: number | null;
  tipo: 'compra' | 'venta'; es_traspaso: boolean; traspaso_id: string | null; cantidad: number; precio: number;
  moneda: string; tipo_cambio: number; importe_eur: number; gastos_eur: number; retencion_eur: number;
  notas: string | null; origen: string; motivo: 'normal' | 'traspaso' | 'split' | 'contrasplit';
  cuenta_id: number | null; cuenta_estimada: boolean; razon: Razon | null;
  /** El precio no lo dio el broker: se calculo como importe / titulos. */
  precio_calculado?: boolean;
}
export interface Dividendo {
  id: number; fecha: string; activo_id: number; titular_id: number; bruto: number; retencion: number;
  gastos: number; liquido: number; moneda: string;
  fx_eur: number | null; // unidades de la moneda por 1 EUR el dia del cobro (null si EUR o sin dato)
}
export interface Objetivo { pata: Pata; peso: number; banda: number | null }
export interface InstrumentoPata { pata: Pata; titular_id: number; activo_id: number }
export interface PuntoEvolucion { fecha: string; pata: Pata | null; en_sistema: boolean; valor: number }
export interface Mes { fecha: string; beneficio_eur: number }

export const GANANCIAL = 3;

export type Razon = 'dca' | 'rebalanceo' | 'tactica' | 'otra';
export const NOMBRE_RAZON: Record<Razon, string> = { dca: 'Aportación (DCA)', rebalanceo: 'Rebalanceo', tactica: 'Táctica', otra: 'Otra' };
export interface DividendoPendiente {
  id: number; activo_id: number; titular_id: number; fecha: string; por_accion: number; moneda: string;
  cantidad: number; estado: 'pendiente' | 'confirmado' | 'descartado'; fx_eur: number | null;
}
