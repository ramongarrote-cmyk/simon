# -*- coding: utf-8 -*-
"""
RF larga con FONDO INDEXADO TRASPASABLE (iShares Euro Long Duration Government
Bond Index Fund, ~0,10%, deuda 'core' euro, duracion ~18,6) frente a RF media
(Vanguard Euro Government Bond Index, ~7-8 anos, 0,12%) y un 50/50 de ambos.
Cartera: MSCI World 30 / RF 25 / Oro 25 / Monetario 20; rebalanceo anual;
con y sin tabla de drawdown. Indices MSCI en EUR, diario, 2001-2026.

Proxys: RF larga = cupon cero de duracion 18,6 sobre el tipo a 20a de la curva
AAA zona euro (BCE) desde 2004-09; Bund 20a antes. RF media = cupon cero 7a
(Bund 7a hasta 2004-09, curva euro 7a del BCE despues). Ambas RF traspasables
(sin impuestos); el oro NO (21% sobre plusvalia al venderlo en el rebalanceo).
"""
import os
from datetime import date
import numpy as np
import simulador_vida as SV
import datos_eur as DE

RAIZ = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(RAIZ, 'analisis_bateria_msci.py'), encoding='utf-8').read()
ns = {'__file__': os.path.join(RAIZ, 'analisis_bateria_msci.py')}
exec(src.split('# 1) ESTRATEGIA PURA')[0].rsplit('# ----', 1)[0], ns)
F, n, Fa, world, oro, cash, dd, anio, mes, bb, met = (ns[x] for x in
    ('F', 'n', 'Fa', 'world', 'oro', 'cash', 'dd', 'anio', 'mes', 'bb', 'met'))
corte = date(2004, 9, 6)
y7 = np.where(Fa < corte, DE._asof(bb('bb_bund_R07XX.csv'), F), DE._asof(DE._ecb('yc7y.csv'), F))
yL = np.where(Fa < corte, DE._asof(bb('bb_bund_R20XX.csv'), F), DE._asof(DE._ecb('yc20y_aaa.csv'), F))
rf7 = DE._bono_sintetico(y7, F, 7.0)
rfL = DE._bono_sintetico(yL, F, 18.6)
yrs = (F[-1]-F[0]).days/365.25
for nom, s in (('RF media 7a', rf7), ('RF larga core 18,6', rfL)):
    print(f"{nom:<20} CAGR {s[-1]**(1/yrs)-1:6.2%}  MaxDD {(s/np.maximum.accumulate(s)-1).min():6.1%}")
print()

COLS = {'RV_Desarrollada': world/world[0], 'RF_media': rf7, 'RF_larga': rfL, 'Oro': oro/oro[0], 'Cash': cash}
TER = {'RV_Desarrollada': .0012, 'RF_media': .0012, 'RF_larga': .0010, 'Oro': .0012 - .0040, 'Cash': .0010}
CASOS = {'RF media (Vanguard 7-8a)':   {'RV_Desarrollada': 30, 'RF_media': 25, 'Oro': 25, 'Cash': 20},
         'RF larga (iShares Long Dur)': {'RV_Desarrollada': 30, 'RF_larga': 25, 'Oro': 25, 'Cash': 20},
         'RF 50/50 media + larga':     {'RV_Desarrollada': 30, 'RF_media': 12.5, 'RF_larga': 12.5, 'Oro': 25, 'Cash': 20}}
def correr(P, tabla, **kw):
    X = np.column_stack([COLS[k] for k in P])
    return SV.simular_vida(P, None, X, dd, mes, np.ones(n), regla='anual',
                           polvora='escalones_dev' if tabla else None, es_anio=anio,
                           ter={k: TER[k] for k in P}, no_traspasables=('Oro',), **kw)

EPIS = [('2001-03 bajista', date(2000, 12, 29), date(2003, 3, 12)), ('2008', date(2007, 12, 31), date(2009, 3, 9)),
        ('2011 euro', date(2011, 4, 29), date(2011, 10, 4)), ('COVID 2020', date(2020, 2, 19), date(2020, 3, 23)),
        ('2022 inflacion', date(2021, 12, 31), date(2022, 10, 12))]
ix = lambda d: int(np.searchsorted(Fa, d))
print(f"{'':<42}{'CAGR':>7}{'Vol':>7}{'Sharpe':>8}{'MaxDD':>8}{'Peor ano':>10}{'Final (400k)':>14}")
NAV = {}
for tabla in (False, True):
    for nom, P in CASOS.items():
        r = correr(P, tabla, v0=400_000.0); m = met(r['nav'], cash, F); c = f"{nom}, {'CON' if tabla else 'sin'} tabla"
        NAV[c] = r['nav']
        print(f"{c:<42}{m['cagr']:7.2%}{m['vol']:7.1%}{m['sh']:8.2f}{m['mdd']:8.1%}{m['peor']:10.1%}{r['V'][-1]/1000:12.0f}k")
    print()
# ventanas de 10 anos
L = 2520
print("Ventanas de 10 anos (sin tabla): CAGR peor / mediana y MaxDD peor")
for nom in CASOS:
    c = f"{nom}, sin tabla"; nv = NAV[c]
    w = [met(nv[i:i+L+1]/nv[i], cash[i:i+L+1], F[i:i+L+1]) for i in range(0, n-L, 21)]
    print(f"  {nom:<30} {min(x['cagr'] for x in w):6.2%} / {np.median([x['cagr'] for x in w]):6.2%}   "
          f"{min(x['mdd'] for x in w):6.1%}")
print("\nEpisodios (cartera completa sin tabla):")
print(f"{'':<32}" + "".join(f"{e[0]:>16}" for e in EPIS))
for nom in CASOS:
    nv = NAV[f"{nom}, sin tabla"]
    print(f"{nom:<32}" + "".join(f"{nv[ix(b)]/nv[ix(a)]-1:16.1%}" for _, a, b in EPIS))
for nom, s in (('Solo RF media', rf7), ('Solo RF larga', rfL)):
    print(f"{nom:<32}" + "".join(f"{s[ix(b)]/s[ix(a)]-1:16.1%}" for _, a, b in EPIS))
