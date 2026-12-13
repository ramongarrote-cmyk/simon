# -*- coding: utf-8 -*-
"""
Que bonos usar en la CP: RV30 / Oro25 / RF25 / Cash20, EUR diario 2001-2026, rebalanceo anual,
sin polvora, sin impuestos. RF: deuda publica zona euro de 3, 7 y 10 anos (cupon cero sobre curvas
Bundesbank hasta 2004-09 y BCE despues), 20+ (NAV real del Vanguard 20+ desde 2018, sintetico antes)
y mezcla 50/50 de 7 y 20+.
"""
import os
from datetime import date
import numpy as np
RAIZ = os.path.dirname(os.path.abspath(__file__))
ns = {'__file__': os.path.join(RAIZ, 'analisis_rf20_real.py')}
src = open(ns['__file__'], encoding='utf-8').read()
exec(src.split("ter = {'RV_Desarrollada'")[0], ns)
F, n, Fa, world, oro, cash, dd, anio, bb, sim, met, rf_serie, DE = (ns[x] for x in
    ('F', 'n', 'Fa', 'world', 'oro', 'cash', 'dd', 'anio', 'bb', 'sim', 'met', 'rf_serie', 'DE'))
corte = date(2004, 9, 6)
def sint(fbb, fecb, T):
    y = np.where(Fa < corte, DE._asof(bb(fbb), F), DE._asof(DE._ecb(fecb), F))
    b = DE._bono_sintetico(y, F, float(T)); r = np.zeros(n); r[1:] = b[1:]/b[:-1]-1-.0012/252
    return np.cumprod(1+r)
B = {'3 anos': sint('bb_bund_R03XX.csv', 'yc3y.csv', 3), '7 anos': sint('bb_bund_R07XX.csv', 'yc7y.csv', 7),
     '10 anos': sint('bb_bund_R10XX.csv', 'yc10y.csv', 10), '20+ (Vanguard)': rf_serie(20, 0.0)}
r7, r20 = B['7 anos'], B['20+ (Vanguard)']
rm = np.zeros(n); rm[1:] = .5*(r7[1:]/r7[:-1]-1) + .5*(r20[1:]/r20[:-1]-1)
B['50% 7a + 50% 20+'] = np.cumprod(1+rm)
y = (F[-1]-F[0]).days/365.25
EP = [('2001-03', date(2000,12,29), date(2003,3,12)), ('2008', date(2007,12,31), date(2009,3,9)), ('2011', date(2011,4,29), date(2011,10,4)),
      ('COVID', date(2020,2,19), date(2020,3,23)), ('2022', date(2021,12,31), date(2022,12,30))]
ix = lambda d: min(int(np.searchsorted(Fa, d)), n-1)
wk = np.arange(0, n, 5); rw = np.diff(np.log(world[wk])); malo = rw < np.quantile(rw, .05)
print(f"{'Bono solo':<20}{'CAGR':>7}{'Vol':>7}{'MaxDD':>8}{'Peor 5% sem':>12}" + "".join(f"{e[0]:>9}" for e in EP))
for k, s in B.items():
    print(f"{k:<20}{(s[-1]/s[0])**(1/y)-1:7.2%}{np.diff(np.log(s[wk])).std()*52**.5:7.1%}{(s/np.maximum.accumulate(s)-1).min():8.1%}"
          f"{np.diff(np.log(s[wk]))[malo].mean():12.2%}" + "".join(f"{s[ix(b)]/s[ix(a)]-1:9.1%}" for _, a, b in EP))
print(f"{'MSCI World':<20}{(world[-1]/world[0])**(1/y)-1:7.2%}{rw.std()*52**.5:7.1%}{(world/np.maximum.accumulate(world)-1).min():8.1%}{rw[malo].mean():12.2%}"
      + "".join(f"{world[ix(b)]/world[ix(a)]-1:9.1%}" for _, a, b in EP))
ter = {'RV_Desarrollada': .0012, 'Oro': .0012-.0040, 'Bono_Largo': 0.0, 'Cash': .0010}
print(f"\n{'Cartera 30/25/25/20':<20}{'CAGR':>7}{'Vol':>7}{'Sharpe':>8}{'MaxDD':>8}{'Peor ano':>10}{'100k':>10}" + "".join(f"{e[0]:>9}" for e in EP))
L = 2520; V_ = {}
for k, s in B.items():
    c = {'RV_Desarrollada': world, 'Oro': oro, 'Bono_Largo': s, 'Cash': cash}
    V = sim((30, 25, 25, 20), c, dd, anio, ter, 252); V_[k] = V; m = met(V, F, cash, 252)
    print(f"{k:<20}{m['cagr']:7.2%}{m['vol']:7.1%}{m['sh']:8.2f}{m['mdd']:8.1%}{m['peor']:10.1%}{V[-1]:10,.0f}" + "".join(f"{V[ix(b)]/V[ix(a)]-1:9.1%}" for _, a, b in EP))
print("\nVentanas de 10 anos: CAGR peor / mediana")
for k, V in V_.items():
    w = [(V[i+L]/V[i])**(1/10)-1 for i in range(0, n-L, 21)]; print(f"  {k:<20}{min(w):7.2%} /{np.median(w):7.2%}")
