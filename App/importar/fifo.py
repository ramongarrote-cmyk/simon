# -*- coding: utf-8 -*-
"""
Lee cuentas.xlsx (hoja Ordenes), aplica las decisiones de decisiones_importacion.md
y calcula por FIFO las posiciones abiertas y las plusvalias realizadas.

Reglas:
- Lotes por (activo, titular). Titulares: Ramon, Leo, Ganancial (Leo/Ramon).
- Coste y venta = 'Liquido EUR' (ya incluye gastos).
- Traspaso entre fondos (Es Traspaso? = SI): la venta no genera ganancia; los lotes pasan
  al fondo de destino con su fecha y su coste. Se empareja cada venta-traspaso con la
  compra-traspaso del mismo titular, posterior (0-15 dias) y de importe casi igual.
- Split / contrasplit: los lotes se conservan (fecha y coste) con cantidad x ratio.
"""
import os, re, sys
from datetime import date, datetime
from collections import defaultdict, deque
import pandas as pd

AQUI = os.path.dirname(os.path.abspath(__file__))
APP = os.path.dirname(AQUI)
EXCEL = os.path.join(APP, 'cuentas.xlsx')
TOL = 1e-3          # titulos residuales que se consideran cero

# 7-dic-2026: Leo no tiene patrimonio privativo; lo anotado como "Leo" (sus cuentas) es ganancial
TIT = {'Ramon': 'Ramón', 'Leo': 'Ganancial', 'Leo/Ramon': 'Ganancial'}

def cargar():
    o = pd.read_excel(EXCEL, sheet_name='Ordenes')
    o.columns = [str(c).strip() for c in o.columns]
    o = o.rename(columns={o.columns[2]: 'Op'})
    o = o[o['Valor'].notna() & o['Op'].isin(['AD', 'TR'])].copy()
    o['fila_excel'] = o.index + 2
    rev = pd.read_excel(os.path.join(APP, 'revision_activos.xlsx'), sheet_name=0)
    mapa = {str(a): str(b) for a, b in zip(rev.iloc[:, 0], rev.iloc[:, 1])}
    def nombre(v):
        v = str(v)
        if v.strip().lower().startswith('urbanitae'):
            return 'Urbanitae'
        return mapa.get(v, mapa.get(v.strip(), v.strip()))
    o['activo'] = o['Valor'].map(nombre)
    o['titular'] = o['Leo/Ramon'].map(lambda x: TIT.get(str(x).strip(), str(x).strip()))
    # 7-dic-2026: origen del capital. Privativo de Ramon = SOLO MyInvestor anotado como "Ramon" (herencia).
    # Todo lo demas es ganancial desde 2017 (la columna "Leo/Ramon" era el titular de la cuenta, no el origen).
    o['titular'] = ['Ramón' if str(p).strip() == 'MyInvestor' and t == 'Ramón' else 'Ganancial'
                    for p, t in zip(o['Plataforma'], o['titular'])]
    o['fecha'] = pd.to_datetime(o['Fecha']).dt.date
    o['cantidad'] = o['# acciones'].astype(float)
    o['importe'] = o['Liquido EUR'].astype(float)
    o['traspaso'] = o['Es Traspaso?'].astype(str).str.upper().eq('SI')
    o['motivo'] = o['traspaso'].map({True: 'traspaso', False: 'normal'})
    o = o[o['activo'] != 'Depositos']
    # correcciones de titular (decisiones de Ramon, 7-dic-2026)
    o.loc[o.activo.str.startswith('IB1T'), 'titular'] = 'Ganancial'
    o.loc[o.activo == 'Physical Gold (PPFB)', 'titular'] = 'Ganancial'
    # 7-dic-2026: Urbanitae fuera de la app
    o = o[o.activo != 'Urbanitae'].copy()
    # 7-dic-2026: Indexa y iShares Core MSCI World son ganancial en todo su historial
    o.loc[o.activo.isin(['Indexa Mas Rentabilidad Acciones', 'iShares Core MSCI World']), 'titular'] = 'Ganancial'
    # La compra de iShares Core del 2-sep-2026 fue en Revolut
    o.loc[(o.activo == 'iShares Core MSCI World') & (pd.to_datetime(o.Fecha) == '2026-09-02'), 'Plataforma'] = 'Revolut'
    return o[['fila_excel', 'fecha', 'activo', 'titular', 'Op', 'cantidad', 'importe', 'motivo', 'Valor']]

def extras(o):
    """Movimientos que faltan en el Excel (ver decisiones_importacion.md)."""
    def nom(pat):
        m = o[o['activo'].str.upper().str.contains(pat)]['activo'].unique()
        assert len(m) == 1, (pat, m)
        return m[0]
    shiba, btc = nom('SHIBA'), nom('BITCOIN')
    nshib = o[(o.activo == shiba) & (o.Op == 'AD')].cantidad.sum() - o[(o.activo == shiba) & (o.Op == 'TR')].cantidad.sum()
    nbtc = o[(o.activo == btc) & (o.Op == 'TR')].cantidad.sum() - o[(o.activo == btc) & (o.Op == 'AD')].cantidad.sum()
    v = round(nbtc * 59271.63, 2)
    filas = [
        ('extra', date(2024, 3, 22), shiba, 'Ganancial', 'TR', nshib, v, 'normal', 'canje Shiba->BTC'),
        ('extra', date(2024, 3, 22), btc, 'Ganancial', 'AD', nbtc, v, 'normal', 'canje Shiba->BTC'),
        ('extra', date(2025, 10, 21), nom('^AC SNIACE$|^SNIACE'), 'Ganancial', 'TR', 30000.0, 0.0, 'normal', 'renuncia Iberclear'),
        ('extra', date(2019, 7, 20), nom('DC SNIACE'), 'Ganancial', 'AD', 30000.0, 0.0, 'normal', 'derechos recibidos'),
        ('extra', date(2020, 7, 27), nom('DC CELLNEX'), 'Ganancial', 'AD', 4.0, 0.0, 'normal', 'derechos recibidos'),
        ('extra', date(2017, 5, 2), 'Banco Santander', 'Ganancial', 'AD', 10.0, 0.0, 'normal', 'acciones recibidas (scrip) no anotadas'),
    ]
    e = pd.DataFrame(filas, columns=['fila_excel', 'fecha', 'activo', 'titular', 'Op', 'cantidad', 'importe', 'motivo', 'Valor'])
    return pd.concat([o, e], ignore_index=True)

SPLITS = [('NVIDIA', date(2024, 6, 10), 10.0), ('NETFLIX', date(2025, 11, 17), 10.0)]

def emparejar_traspasos(o):
    """Devuelve {indice venta: indice compra}."""
    ventas = o[(o.motivo == 'traspaso') & (o.Op == 'TR')].sort_values('fecha')
    compras = o[(o.motivo == 'traspaso') & (o.Op == 'AD')]
    libres = set(compras.index); par = {}
    for i, v in ventas.iterrows():
        c = compras.loc[[j for j in libres if compras.at[j, 'titular'] == v.titular]]
        if c.empty: continue
        dias = c.fecha.map(lambda f: (f - v.fecha).days)
        dif = (c.importe - v.importe).abs()
        ok = c[(dias >= 0) & (dias <= 15) & (dif <= max(2.0, 0.001 * v.importe))]
        if ok.empty: continue
        j = (ok.importe - v.importe).abs().add(dias[ok.index] * 0.01).idxmin()
        par[i] = j; libres.discard(j)
    return par

def fifo(o):
    par = emparejar_traspasos(o)
    compra_de = {j: i for i, j in par.items()}
    lotes = defaultdict(deque)        # (activo, titular) -> [fecha, cantidad, coste]
    pendientes = {}                   # indice compra -> lotes que llegan por traspaso
    realizadas, avisos = [], []
    # orden: fecha, compras antes que ventas el mismo dia, salvo compras-traspaso (esperan a su venta)
    o = o.assign(_k=o.apply(lambda r: (r.fecha, 0 if (r.Op == 'AD' and r.name not in compra_de) else 1 if r.Op == 'TR' else 2), axis=1))
    eventos = [(r._k, 'op', i) for i, r in o.iterrows()]
    for pat, f, k in SPLITS:
        eventos.append(((f, -1), 'split', (pat, k)))
    for _, tipo, x in sorted(eventos, key=lambda e: e[0]):
        if tipo == 'split':
            pat, k = x
            for key in lotes:
                if pat in key[0].upper():
                    for l in lotes[key]: l[1] *= k
            continue
        r = o.loc[x]; key = (r.activo, r.titular)
        if r.Op == 'AD':
            if x in compra_de:
                llegan = pendientes.pop(x)
                tot = sum(l[1] for l in llegan) or 1
                for fl, q, c in llegan:
                    lotes[key].append([fl, r.cantidad * q / tot, c])
            else:
                lotes[key].append([r.fecha, r.cantidad, r.importe])
            continue
        # venta
        resto = r.cantidad; salen = []
        while resto > TOL and lotes[key]:
            l = lotes[key][0]; q = min(resto, l[1]); c = l[2] * q / l[1]
            salen.append((l[0], q, c)); l[1] -= q; l[2] -= c; resto -= q
            if l[1] <= TOL: lotes[key].popleft()
        if resto > TOL:
            avisos.append(f"Venta sin titulos suficientes: {r.activo} ({r.titular}) {r.fecha} faltan {resto:g} (fila {r.fila_excel})")
        if x in par:
            pendientes[par[x]] = salen
        else:
            qt = sum(q for _, q, _ in salen) or r.cantidad
            for fl, q, c in salen:
                v = r.importe * q / qt
                realizadas.append(dict(activo=r.activo, titular=r.titular, fecha_venta=r.fecha, fecha_compra=fl,
                                       cantidad=q, coste=c, venta=v, ganancia=v - c, fila_excel=r.fila_excel))
    sin_par = o[(o.motivo == 'traspaso') & ~o.index.isin(list(par) + list(par.values()))]
    for _, r in sin_par.iterrows():
        avisos.append(f"Traspaso sin pareja: {r.Op} {r.activo} ({r.titular}) {r.fecha} {r.importe:.2f} EUR (fila {r.fila_excel})")
    abiertas = [dict(activo=a, titular=t, cantidad=sum(l[1] for l in ls), coste=sum(l[2] for l in ls))
                for (a, t), ls in lotes.items() if sum(l[1] for l in ls) > TOL]
    return pd.DataFrame(realizadas), pd.DataFrame(abiertas), avisos, par

if __name__ == '__main__':
    o = extras(cargar())
    R, A, avisos, par = fifo(o)
    out = os.path.join(AQUI, 'salida'); os.makedirs(out, exist_ok=True)
    R.to_csv(os.path.join(out, 'plusvalias_fifo.csv'), index=False, encoding='utf-8-sig')
    A.to_csv(os.path.join(out, 'posiciones_fifo.csv'), index=False, encoding='utf-8-sig')
    print(f"Ordenes: {len(o)}  traspasos emparejados: {len(par)}")
    print("\nAVISOS"); print("\n".join(avisos) or "ninguno")
    print("\nPOSICIONES ABIERTAS"); print(A.sort_values(['titular', 'activo']).to_string(index=False))
