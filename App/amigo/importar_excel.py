# -*- coding: utf-8 -*-
"""Importa la hoja Ordenes de un Excel de inversiones (formato "Sistema de Inversion") a una instancia vacia de SIMon.

Uso:  python importar_excel.py <excel> <salida.sql> [--titular N]

- Mismas columnas que el Excel de Ramon: Valor, Operacion AD/TR, Traspaso?, Plataforma, # acciones, Precio,
  Moneda, Liquido, Liquido EUR, Cambio, Fecha, Gastos, Retencion.
- Todas las ordenes van al titular N (por defecto 1); los nombres de los titulares se ponen aparte, no aqui.
- Traspasos: cada venta marcada "si" se empareja con la compra de importe parecido en los 15 dias siguientes
  (primero entre las compras marcadas "si"; si no hay, con cualquier compra, y se avisa).
- Venta que cierra la posicion con un resto minimo (redondeo del Excel): se vende la cantidad exacta que habia.
- Datos de cada activo (ISIN, simbolo de Yahoo, pata): tabla CATALOGO, datos publicos de los fondos.
La salida lleva datos personales de inversion: escribirla fuera del proyecto (scratchpad) y borrarla al cargarla.
"""
import sys, uuid, argparse, unicodedata
from datetime import date
import pandas as pd

TOL_RESTO = 0.01      # resto relativo (1 %) que se considera redondeo al cerrar una posicion

# prefijo del nombre en el Excel -> nombre, isin, simbolo Yahoo, tipo, pata, traspasable, ter, exposicion
CATALOGO = [
    ('iShares Developed World Index Fund', 'iShares Developed World Index Fund (IE) S Acc EUR', 'IE000ZYRH0Q7', '0P0001XF40.F', 'fondo', 'RV', True, 0.0010,
     '{"USD":0.72,"EUR":0.08,"JPY":0.05,"GBP":0.04,"CHF":0.03,"Otras":0.08}'),
    ('iShares Physical Gold', 'iShares Physical Gold', 'IE00B4ND3602', 'PPFB.DE', 'etc', 'ORO', False, 0.0012, '{"USD":1}'),
    ('Vanguard 20+ Year Euro Treasury', 'Vanguard 20+ Year Euro Treasury Index Fund', 'IE00B246KL88', '0P0000CV2T.F', 'fondo', 'RF', True, 0.0012, None),
    ('Groupama Tr', 'Groupama Trésorerie IC', 'FR0000989626', '0P00000LRT.F', 'fondo', 'CASH', True, 0.0010, None),
    ('Deutsche Floating Rate Notes', 'Deutsche Floating Rate Notes LC', None, '0P00000N4I.F', 'fondo', None, True, None, None),
    ('Horos Value Internacional', 'Horos Value Internacional FI', None, '0P0001DFE8.F', 'fondo', None, True, None, None),
    ('iShares Euro Government Inflation', 'iShares Euro Government Inflation-Linked Bond Index Fund (IE) Acc EUR', None, '0P0001ALV9.F', 'fondo', None, True, None, None),
    ('DWS Invest Global Infrastructure', 'DWS Invest Global Infrastructure LC', 'LU0329760770', None, 'fondo', None, True, None, None),
    ('iShares Developed Real Estate', 'iShares Developed Real Estate Index Fund (IE) D Acc EUR', None, '0P0001AN9K.F', 'fondo', None, True, None, None),
    ('iShares Emerging Markets Index', 'iShares Emerging Markets Index Fund (IE) S Acc EUR', None, '0P0001XF3Z.F', 'fondo', None, True, None, None),
    ('Vanguard Global Small-Cap', 'Vanguard Global Small-Cap Index Fund EUR Acc', None, '0P0000XR9M.F', 'fondo', None, True, None, None),
    ('Ashoka WhiteOak India', 'Ashoka WhiteOak India Opportunities Fund Class D EUR Acc', None, '0P0001IF78.F', 'fondo', None, True, None, None),
    ('DWS Invest Enhanced Commodity', 'DWS Invest Enhanced Commodity Strategy LC', None, None, 'fondo', None, True, None, None),
]
PLATAFORMAS = {'MyInvestor': ('MyInvestor', 'ES'), 'TR': ('Trade Republic', 'DE')}

def q(v):
    if v is None or (isinstance(v, float) and pd.isna(v)): return 'null'
    if isinstance(v, bool): return 'true' if v else 'false'
    if hasattr(v, 'item'): v = v.item()
    if isinstance(v, int): return str(v)
    if isinstance(v, float): return repr(round(v, 10))
    if isinstance(v, date): return f"'{v.isoformat()}'"
    return "'" + str(v).replace("'", "''") + "'"

def norm(s):
    return unicodedata.normalize('NFKD', str(s)).encode('ascii', 'ignore').decode().lower()

def activo_de(valor):
    for fila in CATALOGO:
        if norm(valor).startswith(norm(fila[0])):
            return fila
    raise SystemExit(f'Activo sin catalogar: {valor!r} (añadirlo a CATALOGO)')

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('excel'); ap.add_argument('salida'); ap.add_argument('--titular', type=int, default=1)
    a = ap.parse_args()
    o = pd.read_excel(a.excel, sheet_name='Ordenes')
    o.columns = [norm(c).strip() for c in o.columns]
    o = o[o['valor'].notna() & o['fecha'].notna()].copy()        # fuera la fila de totales
    o['fecha'] = pd.to_datetime(o['fecha']).dt.date
    o['op'] = o['operacion ad/tr'].str.strip().str.upper()
    o['trasp'] = o['traspaso?'].astype(str).str.strip().str.lower().eq('si')
    o['activo'] = o['valor'].map(lambda v: activo_de(v)[1])
    o['importe'] = o['liquido eur'].astype(float)
    o = o.sort_values(['fecha']).reset_index(drop=True)
    avisos = []

    # ---- traspasos
    par = {}
    libres = set(o.index[o.op == 'AD'])
    for i, v in o[(o.op == 'TR') & o.trasp].iterrows():
        for solo_si in (True, False):
            c = o.loc[[j for j in libres if (o.at[j, 'trasp'] or not solo_si)]]
            if c.empty: continue
            dias = c.fecha.map(lambda f: (f - v.fecha).days)
            dif = (c.importe - v.importe).abs()
            ok = c[(dias >= 0) & (dias <= 15) & (dif <= max(2.0, 0.001 * v.importe))]
            if ok.empty: continue
            j = (ok.importe - v.importe).abs().add(dias[ok.index] * 0.01).idxmin()
            par[i] = j; libres.discard(j)
            if not solo_si:
                avisos.append(f'Traspaso emparejado con una compra no marcada: {v.activo} {v.fecha} {v.importe:.2f} -> '
                              f'{o.at[j, "activo"]} {o.at[j, "fecha"]} {o.at[j, "importe"]:.2f}')
            break
        if i not in par:
            avisos.append(f'Venta marcada como traspaso sin compra: {v.activo} {v.fecha} {v.importe:.2f}')
    for j in o.index[(o.op == 'AD') & o.trasp]:
        if j not in par.values():
            avisos.append(f'Compra marcada como traspaso sin venta: {o.at[j, "activo"]} {o.at[j, "fecha"]} {o.at[j, "importe"]:.2f}')

    # ---- cantidades: cierre exacto de posiciones con resto de redondeo
    cant = o['# acciones'].astype(float).copy()
    tenencia = {}
    for i, r in o.iterrows():
        t = tenencia.get(r.activo, 0.0)
        if r.op == 'AD':
            tenencia[r.activo] = t + cant[i]
        else:
            resto = t - cant[i]
            if 0 < abs(resto) <= TOL_RESTO * t and not (o[(o.activo == r.activo) & (o.index > i)].shape[0]):
                avisos.append(f'Cierre ajustado: {r.activo} {r.fecha}: vende {cant[i]:g} -> {t:.6g} (resto {resto:+.6g})')
                cant[i] = t
            tenencia[r.activo] = t - cant[i]

    # ---- SQL
    acts = sorted({activo_de(v) for v in o['valor']}, key=lambda f: f[1])
    ID = {f[1]: k + 1 for k, f in enumerate(acts)}
    plats = sorted({p for p in o['plataforma'].dropna()})
    PID = {p: k + 1 for k, p in enumerate(plats)}
    vigentes = {k for k, v in tenencia.items() if v > 1e-6}
    tid = {}
    for v, c in par.items():
        tid[v] = tid[c] = str(uuid.uuid4())

    sql = ['begin;']
    sql.append('insert into public.plataformas (id, nombre, pais) values\n' + ',\n'.join(
        f'({PID[p]}, {q(PLATAFORMAS.get(p, (p, None))[0])}, {q(PLATAFORMAS.get(p, (p, None))[1])})' for p in plats) + ';')
    sql.append(f"select setval(pg_get_serial_sequence('public.plataformas','id'), {len(plats)});")
    sql.append('insert into public.activos (id, nombre, isin, simbolo_precio, fuente_precio, moneda, tipo, pata, en_sistema, traspasable, vigente, ter, ter_estimado, exposicion) values\n'
               + ',\n'.join(f"({ID[f[1]]}, {q(f[1])}, {q(f[2])}, {q(f[3])}, {q('yahoo' if f[3] else 'manual')}, 'EUR', {q(f[4])}, "
                            f"{q(f[5]) + '::public.pata' if f[5] else 'null'}, {q(f[5] is not None)}, {q(f[6])}, {q(f[1] in vigentes)}, "
                            f"{q(f[7])}, {q(f[7] is not None)}, {q(f[8]) + '::jsonb' if f[8] else 'null'})" for f in acts) + ';')
    sql.append(f"select setval(pg_get_serial_sequence('public.activos','id'), {len(acts)});")
    alias = {str(v): a for v, a in zip(o['valor'], o['activo']) if str(v) != a}
    if alias:
        sql.append('insert into public.alias_activos (alias, activo_id) values\n' + ',\n'.join(f'({q(k)}, {ID[v]})' for k, v in alias.items()) + ';')
    filas = []
    for i, r in o.iterrows():
        mon = r.moneda if isinstance(r.moneda, str) and r.moneda.strip() else 'EUR'
        tc = float(r.liquido) / r.importe if (mon != 'EUR' and r.importe) else 1.0
        filas.append('(' + ', '.join([q(r.fecha), str(ID[r.activo]), str(a.titular), q(PID.get(r.plataforma)),
                                      q('compra' if r.op == 'AD' else 'venta'), q(i in tid), q(tid.get(i)), q(float(cant[i])),
                                      q(float(r.precio)), q(mon), q(tc), q(round(r.importe, 2)),
                                      q(round(float(r.gastos or 0), 2)), q(round(float(r.retencion or 0), 2)),
                                      "'excel'", q('traspaso' if i in tid else 'normal')]) + ')')
    sql.append('insert into public.operaciones (fecha, activo_id, titular_id, plataforma_id, tipo, es_traspaso, traspaso_id, cantidad, '
               'precio, moneda, tipo_cambio, importe_eur, gastos_eur, retencion_eur, origen, motivo) values\n' + ',\n'.join(filas) + ';')
    inst = [(f[5], ID[f[1]]) for f in acts if f[5] and f[1] in vigentes]
    if inst:
        sql.append('insert into public.instrumento_pata (pata, titular_id, activo_id) values\n'
                   + ',\n'.join(f"('{p}', {a.titular}, {i})" for p, i in inst) + ';')
    sql.append('commit;')
    open(a.salida, 'w', encoding='utf-8').write('\n\n'.join(sql) + '\n')
    print(f'activos {len(acts)} (vigentes {len(vigentes)})  plataformas {len(plats)}  operaciones {len(o)}  traspasos {len(par)}')
    for k in sorted(tenencia): print(f'  {k[:60]:60s} {tenencia[k]:.6f}')
    for x in avisos: print('AVISO', x)

if __name__ == '__main__':
    main()
