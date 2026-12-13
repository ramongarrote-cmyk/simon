# -*- coding: utf-8 -*-
"""
RF de DURACION MEDIA (~7a, fondo indexado traspasable) vs LARGA (~20a, ETF no
traspasable) en tu cartera: MSCI World 30 / RF 25 / Oro 25 / Monetario 20,
rebalanceo anual, con y sin tabla de drawdown. Indices MSCI en EUR 2001-2026.
RF 7a: cupon cero 7a rodado (Bund 7a hasta 2004-09, despues curva euro 7a BCE),
       TER 0,12%, traspasable.
RF 20a: igual a 20a, TER 0,15%, NO traspasable (21% sobre plusvalia al venderla).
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
F, n, Fa, world, rf20, oro, cash, dd, anio, mes, bb, met = (ns[x] for x in
    ('F', 'n', 'Fa', 'world', 'rf', 'oro', 'cash', 'dd', 'anio', 'mes', 'bb', 'met'))
y7 = np.where(Fa < date(2004, 9, 6), DE._asof(bb('bb_bund_R07XX.csv'), F), DE._asof(DE._ecb('yc7y.csv'), F))
rf7 = DE._bono_sintetico(y7, F, 7.0)
yrs = (F[-1]-F[0]).days/365.25
print(f"RF 7a: CAGR {rf7[-1]**(1/yrs)-1:.2%}, MaxDD {(rf7/np.maximum.accumulate(rf7)-1).min():.1%} | "
      f"RF 20a: CAGR {rf20[-1]**(1/yrs)-1:.2%}, MaxDD {(rf20/np.maximum.accumulate(rf20)-1).min():.1%}\n")

P = {'RV_Desarrollada': 30, 'Bono_Largo': 25, 'Oro': 25, 'Cash': 20}
def correr(rf, tabla, ter_rf, nt, **kw):
    cols = {'RV_Desarrollada': world/world[0], 'Bono_Largo': rf/rf[0], 'Oro': oro/oro[0], 'Cash': cash}
    X = np.column_stack([cols[k] for k in P])
    return SV.simular_vida(P, None, X, dd, mes, np.ones(n), regla='anual', polvora='escalones_dev' if tabla else None,
                           es_anio=anio, ter={'RV_Desarrollada': .0012, 'Bono_Largo': ter_rf, 'Oro': .0012-.0040, 'Cash': .0010},
                           no_traspasables=nt, **kw)
CASOS = {'RF media 7a (fondo)': (rf7, .0012, ('Oro',)), 'RF larga 20a (ETF)': (rf20, .0015, ('Oro', 'Bono_Largo'))}
EPIS = [('2001-03 bajista', date(2000, 12, 29), date(2003, 3, 12)), ('2008 crisis', date(2007, 12, 31), date(2009, 3, 9)),
        ('2011 euro', date(2011, 4, 29), date(2011, 10, 4)), ('COVID 2020', date(2020, 2, 19), date(2020, 3, 23)),
        ('2022 inflacion', date(2021, 12, 31), date(2022, 10, 12))]
print(f"{'':<34}{'CAGR':>7}{'Vol':>7}{'Sharpe':>8}{'MaxDD':>8}{'Peor ano':>10}{'Impuestos*':>12}")
navs = {}
for tabla in (False, True):
    for nom, (rf, ter, nt) in CASOS.items():
        r = correr(rf, tabla, ter, nt, v0=100_000.0); m = met(r['nav'], cash, F)
        c = f"{nom}, {'CON' if tabla else 'sin'} tabla"; navs[c] = r['nav']
        print(f"{c:<34}{m['cagr']:7.2%}{m['vol']:7.1%}{m['sh']:8.2f}{m['mdd']:8.1%}{m['peor']:10.1%}{r['impuestos']*4/1000:10.0f}k")
print("* impuestos de rebalanceo pagados en 2001-2026, escalados a una cartera de 400k\n")
print("Comportamiento en episodios (cartera completa, sin tabla) y de la pata de RF sola:")
print(f"{'':<18}" + "".join(f"{e[0]:>17}" for e in EPIS))
i = lambda d: int(np.searchsorted(Fa, d))
for nom in CASOS:
    c = f"{nom}, sin tabla"
    print(f"{'Cartera '+nom[:8]:<18}" + "".join(f"{navs[c][i(b)]/navs[c][i(a)]-1:17.1%}" for _, a, b in EPIS))
for nom, s in (('Solo RF 7a', rf7), ('Solo RF 20a', rf20), ('Solo MSCI World', world)):
    print(f"{nom:<18}" + "".join(f"{s[i(b)]/s[i(a)]-1:17.1%}" for _, a, b in EPIS))
