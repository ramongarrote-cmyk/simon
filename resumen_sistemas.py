# -*- coding: utf-8 -*-
"""Tabla resumen de TODOS los sistemas con los mismos datos y periodo (29-12-2000 a hoy),
100.000 EUR sin flujos. Reutiliza comparativa_2001.py (sistema original y CP 25) y anade las
variantes de pesos con y sin polvora (rebalanceo anual)."""
import os, numpy as np, simulador_vida as SV
RAIZ = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(RAIZ, 'comparativa_2001.py'), encoding='utf-8').read()
ns = {'__file__': os.path.join(RAIZ, 'comparativa_2001.py')}
exec(src.split("OUT = os.path.join")[0], ns)                      # calcula res[...] del sistema y las CP 25
F, n, res, cash, world, rf20, oro, dd, anio = (ns[x] for x in ('F','n','res','cash','world','rf20','oro_cp','dd','anio'))
COLS = {'RV_Desarrollada': world/world[0], 'Bono_Largo': rf20/rf20[0], 'Oro': oro/oro[0], 'Cash': cash}
TER = {'RV_Desarrollada': .0012, 'Bono_Largo': .0012, 'Oro': .0012-.0040, 'Cash': .0010}
def cp(rv, o, b, c, pol):
    P = {'RV_Desarrollada': rv, 'Oro': o, 'Bono_Largo': b, 'Cash': c}
    X = np.column_stack([COLS[k] for k in P])
    return SV.simular_vida(P, None, X, dd, np.zeros(n, bool), np.ones(n), regla='anual', polvora=pol,
                           es_anio=anio, ter={k: TER[k] for k in P}, v0=100_000.0)['V']
FILAS = [('Sistema original (11 bloques, bandas, pólvora)', res['sistema']),
         ('CP ACWI 25/25/25/25, sin pólvora', res['cp_acwi']),
         ('CP ACWI 25/25/25/25, con pólvora', res['cp_acwi_polvora']),
         ('CP World 25/25/25/25, sin pólvora', res['cp_world']),
         ('CP World 25/25/25/25, con pólvora (cartera 4)', res['cp_world_polvora']),
         ('Caso 1: RV30 Oro25 RF25 Cash20, sin pólvora', cp(30,25,25,20,None)),
         ('Caso 1: RV30 Oro25 RF25 Cash20, con pólvora', cp(30,25,25,20,'escalones_dev')),
         ('Caso 2: RV30 Oro25 RF20 Cash25, sin pólvora', cp(30,25,20,25,None)),
         ('Caso 2: RV30 Oro25 RF20 Cash25, con pólvora', cp(30,25,20,25,'escalones_dev')),
         ('CP 35: RV35 Oro20 RF25 Cash20, sin pólvora', cp(35,20,25,20,None))]
yrs = (F[-1]-F[0]).days/365.25
print(f"{F[0]} a {F[-1]} ({yrs:.1f} anos), 100.000 EUR, sin aportaciones ni retiradas, MSCI en EUR\n")
print(f"{'':<48}{'CAGR':>7}{'MaxDD':>8}{'Peor ano':>10}{'Sharpe':>8}{'Bajo agua':>11}{'Final':>11}")
for nom, V in FILAS:
    r = V[1:]/V[:-1]-1; rc = cash[1:]/cash[:-1]-1; vol = r.std()*np.sqrt(252)
    an = {F[0].year: V[0]}
    for d, x in zip(F, V): an[d.year] = x
    ys = sorted(an); pico = np.maximum.accumulate(V); b = mx = 0
    for z in V < pico*0.9999: b = b+1 if z else 0; mx = max(mx, b)
    print(f"{nom:<48}{(V[-1]/V[0])**(1/yrs)-1:7.2%}{(V/pico-1).min():8.1%}{min(an[a]/an[a-1]-1 for a in ys[1:]):10.1%}"
          f"{(r-rc).mean()*252/vol:8.2f}{mx/252:9.1f} a{V[-1]:11,.0f}")
