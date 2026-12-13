const eur0 = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const eur2 = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct1 = new Intl.NumberFormat('es-ES', { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 });

// Modo privacidad: con las cifras ocultas, los importes en euros (y los titulos) salen tapados. El estado lo lleva
// ProveedorSeguridad (lib/seguridad.tsx), que lo cambia aqui antes de volver a dibujar las pantallas.
let ocultas = false;
export const fijarCifrasOcultas = (v: boolean) => { ocultas = v; };
export const cifrasOcultas = () => ocultas;
/** Texto que sustituye a una cifra oculta. */
export const TAPA = '•••';
/** Devuelve el texto tal cual, o la tapa si las cifras estan ocultas. */
export const tapar = (txt: string) => (ocultas ? TAPA : txt);

export const eur = (v: number, dec = false) => (ocultas ? `${TAPA} €` : (dec ? eur2 : eur0).format(v));
export const pct = (v: number) => pct1.format(v);
export const signo = (v: number, txt: string) => (v > 0 ? '+' : '') + txt;
export const num = (v: number, d = 4) => v.toLocaleString('es-ES', { maximumFractionDigits: d });
export const hoy = () => new Date().toISOString().slice(0, 10);
export const fechaCorta = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(2, 4)}`;
/** Acepta '1234,56' o '1234.56' o '1.234,56'. */
export const leerNumero = (t: string) => {
  const s = t.trim();
  if (!s) return NaN;
  const n = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s;
  return Number(n);
};
