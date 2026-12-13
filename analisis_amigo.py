# -*- coding: utf-8 -*-
"""
EL CASO DEL AMIGO (20 anos): empieza de cero y aporta 300 EUR/mes (indexados a la
inflacion) durante 30 o 40 anos. Datos DIARIOS 1972-2026, version inversor europeo
(marco hasta 1998, euro despues) de analisis_cp_diario.py:
  bolsa = mercado USA (French) en DEM/EUR  (no hay MSCI World antes de 2001)
  bonos = Bund 10a sintetico (diario desde 1997, mensual interpolado antes)
  oro   = fixing de Frankfurt (DEM) hasta 1998, despues futuros/GLD en EUR
  cash  = interbancario aleman 3m
Carteras (orden RV / RF / Oro / Cash), rebalanceo anual, aportacion al mas infraponderado:
  A. CP caso 1 30/25/25/20 con polvora      B. igual sin polvora
  C. CP 50/20/15/15 con polvora             D. igual sin polvora
  E. 100% bolsa
Polvora: por cada -5% de la bolsa vs su maximo de 52 semanas, 2 puntos de cash a bolsa
en ese momento; se repone en el rebalanceo anual. Con TER de indexados, sin impuestos.
"""
import os
import numpy as np
import simulador_vida as SV

RAIZ = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(RAIZ, 'analisis_cp_diario.py'), encoding='utf-8').read()
ns = {'__file__': os.path.join(RAIZ, 'analisis_cp_diario.py')}
exec(src.split('# CARTERAS')[0], ns)
F, n = ns['F'], ns['n']
S = ns['SERIES']['EUR diario 1972-2026 (marco/euro)']
COLS = {k: v / v[0] for k, v in S.items()}
src_v = open(os.path.join(RAIZ, 'analisis_vida.py'), encoding='utf-8').read()
nsv = {'__file__': os.path.join(RAIZ, 'analisis_vida.py')}
exec(src_v.split('# PRUEBA A: EUR diario')[0].rsplit('# ====', 1)[0], nsv)
ipc = nsv['ipc_en'](F)
ref = COLS['RV_Desarrollada']
dd = np.array([ref[t] / ref[max(0, t-252):t+1].max() - 1 for t in range(n)])
mes = np.array([t > 0 and F[t].month != F[t-1].month for t in range(n)])
anio = np.array([t > 0 and F[t].year != F[t-1].year for t in range(n)])
TER = {'RV_Desarrollada': .0012, 'Bono_Largo': .0012, 'Oro': .0012, 'Cash': .0010}
APORTE = 300.0

CART = {'A. CP 30/25/25/20 con pólvora': ((30, 25, 25, 20), 'escalones_dev'),
        'B. CP 30/25/25/20 sin pólvora': ((30, 25, 25, 20), None),
        'C. CP 50/20/15/15 con pólvora': ((50, 20, 15, 15), 'escalones_dev'),
        'D. CP 50/20/15/15 sin pólvora': ((50, 20, 15, 15), None),
        'E. 100% bolsa':                 ((100, 0, 0, 0), None)}

def correr(c, i0, i1):
    pesos, pol = CART[c]
    P = {k: w for k, w in zip(['RV_Desarrollada', 'Bono_Largo', 'Oro', 'Cash'], pesos) if w > 0}
    sl = slice(i0, i1+1)
    X = np.column_stack([COLS[k][sl] / COLS[k][i0] for k in P])
    meses = int(mes[sl].sum())
    r = SV.simular_vida(P, None, X, dd[sl], mes[sl], ipc[sl], regla='anual', polvora=pol, es_anio=anio[sl],
                        dca=APORTE, meses_dca=meses, ter={k: TER[k] for k in P}, v0=APORTE)
    defl = ipc[sl] / ipc[i0]
    V = r['V'] / defl                                                   # euros reales del inicio
    aport = APORTE * (1 + np.cumsum(mes[sl].astype(int)))               # aportado en euros reales
    pico = np.maximum.accumulate(V); bajo = mx = 0
    for b in V < aport: bajo = bajo+1 if b else 0; mx = max(mx, bajo)
    nav = r['nav']
    return dict(final=V[-1], aport=aport[-1], caida=(V - pico).min(),
                mdd=(nav/np.maximum.accumulate(nav) - 1).min(), perdidas=mx/252,
                twr=nav[-1]**(1/((F[i1]-F[i0]).days/365.25)) - 1)

def k(x): return f"{x/1000:6.0f}k"
Fa = np.array(F)
for anos in (40, 30):
    inis = [i for i in range(1, n) if mes[i]][::3]
    res = {c: [] for c in CART}; fechas = []
    for i0 in inis:
        i1 = int(np.searchsorted(Fa, F[i0].replace(year=F[i0].year + anos)))
        if i1 >= n: break
        fechas.append(F[i0])
        for c in CART: res[c].append(correr(c, i0, i1))
    g = lambda c, x: np.array([w[x] for w in res[c]])
    ap = res['E. 100% bolsa'][0]['aport']
    print("=" * 112)
    print(f"{anos} ANOS aportando 300 EUR/mes reales (total aportado ~{ap/1000:.0f}k EUR de hoy). {len(fechas)} ventanas, "
          f"inicio {fechas[0].year}-{fechas[-1].year} (~{(F[-1]-F[0]).days/365.25/anos:.1f} independientes)")
    print("Importes en euros REALES (de hoy)")
    print("=" * 112)
    print(f"{'':<32}{'Patrimonio final':>26}{'Rentab.':>9}{'Caida max':>11}{'Peor caida':>12}{'Anos con menos':>16}")
    print(f"{'':<32}{'peor':>8}{'mediana':>9}{'mejor':>9}{'mediana':>9}{'peor':>11}{'en EUR':>12}{'que lo aportado':>16}")
    for c in CART:
        print(f"{c:<32}{k(g(c,'final').min()):>8}{k(np.median(g(c,'final'))):>9}{k(g(c,'final').max()):>9}"
              f"{np.median(g(c,'twr')):9.1%}{g(c,'mdd').min():11.1%}{k(g(c,'caida').min()):>12}{g(c,'perdidas').max():14.1f} a")
    print("\n  % de ventanas en que acaba con mas patrimonio que la CP 30/25/25/20 con polvora (A):")
    for c in list(CART)[1:]:
        print(f"    {c:<32}{np.mean(g(c,'final') > g('A. CP 30/25/25/20 con pólvora','final')):5.0%}")
    print(f"\n  Patrimonio final mediano por decada de inicio (k EUR reales):")
    print(f"    {'':<10}" + "".join(f"{c[:2]:>9}" for c in CART))
    for d0 in (1970, 1980, 1990):
        ii = [j for j, d in enumerate(fechas) if d0 <= d.year < d0+10]
        if ii: print(f"    {d0}s     " + "".join(f"{k(np.median([res[c][j]['final'] for j in ii])):>9}" for c in CART))
    print()
