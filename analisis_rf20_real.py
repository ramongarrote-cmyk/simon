# -*- coding: utf-8 -*-
"""
30/25/25/20 frente a 30/25/20/25 (RV/Oro/RF/Cash) con la RF lo mas fiel posible al
Vanguard 20+ Year Euro Treasury (IE00B246KL88). Rebalanceo anual, sin polvora, sin impuestos.

A) EUR diario 2001-2026: desde 2018-01-02 valor liquidativo REAL del fondo (Yahoo
   0P0000CV2T.F, ya neto de comisiones). Antes, cupon cero sintetico sobre el tipo a 20a
   (Bund hasta 2004-09, curva zona euro BCE despues). 2018-2026: real -4,94%/ano y
   MaxDD -56,6%; sintetico T=20 -3,41% y -51,0%; T=22 -3,97% y -54,7%.
   Escenarios antes de 2018: T=20; T=22; T=20 restando 1 punto/ano (el desfase medido).
B) USD mensual 1972-2026: bonos reales del Tesoro a 20 anos (FRED GS20; GS30 en 1987-93),
   bolsa USA, oro, letras. Es la unica historia larga con bonos a 20 anos reales.
"""
import os
from datetime import date, datetime, timezone
import json
import numpy as np
import simulador_vida as SV
import datos_eur as DE

RAIZ = os.path.dirname(os.path.abspath(__file__))
nsA = {'__file__': os.path.join(RAIZ, 'comparativa_2001.py')}
exec(open(nsA['__file__'], encoding='utf-8').read().split("yrs = (F[-1]-F[0]).days/365.25")[0], nsA)
F, n, Fa, world, oro, cash, dd, anio, bb = (nsA[x] for x in ('F', 'n', 'Fa', 'world', 'oro_cp', 'cash', 'dd', 'anio', 'bb'))

r = json.load(open(os.path.join(RAIZ, 'datos_eur', 'yh2_V20.json')))['chart']['result'][0]
s = r['indicators'].get('adjclose', [{}])[0].get('adjclose') or r['indicators']['quote'][0]['close']
nav_real = {datetime.fromtimestamp(a, timezone.utc).date(): b for a, b in zip(r['timestamp'], s) if b}
ini_real = min(nav_real)
y20 = np.where(Fa < date(2004, 9, 6), DE._asof(bb('bb_bund_R20XX.csv'), F), DE._asof(DE._ecb('yc20y.csv'), F))

def rf_serie(T, lastre):
    b = DE._bono_sintetico(y20, F, float(T))
    rs = np.zeros(n); rs[1:] = b[1:]/b[:-1] - 1 - (.0012 + lastre)/252
    v = DE._asof(nav_real, F); rr = np.zeros(n); ok = Fa > ini_real
    rr[ok] = v[ok]/np.roll(v, 1)[ok] - 1
    return np.cumprod(1 + np.where(ok, rr, rs))

def sim(pesos, cols, ddr, es_a, ter, pasos):
    P = dict(zip(['RV_Desarrollada', 'Oro', 'Bono_Largo', 'Cash'], pesos))
    X = np.column_stack([cols[k]/cols[k][0] for k in P])
    return SV.simular_vida(P, None, X, ddr, np.zeros(len(X), bool), np.ones(len(X)), regla='anual', polvora=None,
                           es_anio=es_a, ter=ter, pasos_ano=pasos, v0=100_000.0)['V']

def met(V, f, c, pa):
    r_ = V[1:]/V[:-1]-1; rc = c[1:]/c[:-1]-1; vol = r_.std()*np.sqrt(pa); y = (f[-1]-f[0]).days/365.25
    an = {f[0].year: V[0]}
    for d, x in zip(f, V): an[d.year] = x
    ys = sorted(an)
    return dict(cagr=(V[-1]/V[0])**(1/y)-1, mdd=(V/np.maximum.accumulate(V)-1).min(), vol=vol,
                sh=(r_-rc).mean()*pa/vol, peor=min(an[a]/an[a-1]-1 for a in ys[1:]))

CAR = {'30/25/25/20': (30, 25, 25, 20), '30/25/20/25': (30, 25, 20, 25)}
def bloque(titulo, cols, f, ddr, es_a, ter, pa, paso):
    print(titulo)
    print(f"  {'':<14}{'CAGR':>7}{'Vol':>7}{'Sharpe':>8}{'MaxDD':>8}{'Peor ano':>10}{'100k':>12}")
    V = {}
    for k, p in CAR.items():
        V[k] = sim(p, cols, ddr, es_a, ter, pa); m = met(V[k], f, cols['Cash'], pa)
        print(f"  {k:<14}{m['cagr']:7.2%}{m['vol']:7.1%}{m['sh']:8.2f}{m['mdd']:8.1%}{m['peor']:10.1%}{V[k][-1]:12,.0f}")
    L = 10*pa; a, b = V['30/25/25/20'], V['30/25/20/25']
    d = np.array([met(a[i:i+L+1]/a[i], f[i:i+L+1], cols['Cash'][i:i+L+1], pa)['cagr'] -
                  met(b[i:i+L+1]/b[i], f[i:i+L+1], cols['Cash'][i:i+L+1], pa)['cagr'] for i in range(0, len(f)-L, paso)])
    print(f"  Ventanas 10a: 30/25/25/20 gana {np.mean(d > 0):.0%}, dif. mediana {np.median(d)*100:+.2f} pp, peor {d.min()*100:+.2f} pp\n")
    return V

ter = {'RV_Desarrollada': .0012, 'Oro': .0012-.0040, 'Bono_Largo': 0.0, 'Cash': .0010}
print(f"A) EUR {F[0]} a {F[-1]}; valor liquidativo real desde {ini_real}\n")
res = {}
for nom, T, lastre in [('T=20', 20, 0.0), ('T=22', 22, 0.0), ('T=20, -1 pt/ano antes de 2018', 20, .01)]:
    rf = rf_serie(T, lastre); yy = (F[-1]-F[0]).days/365.25
    print(f"RF ({nom}): CAGR {(rf[-1]/rf[0])**(1/yy)-1:.2%}  MaxDD {(rf/np.maximum.accumulate(rf)-1).min():.1%}")
    res[nom] = bloque('', {'RV_Desarrollada': world, 'Oro': oro, 'Bono_Largo': rf, 'Cash': cash}, F, dd, anio, ter, 252, 21)
V = res['T=20']; fa = np.array(F)
print("Tramos, escenario T=20:")
for nom, a, b in [('2008', date(2007, 12, 31), date(2009, 3, 9)), ('COVID', date(2020, 2, 19), date(2020, 3, 23)),
                  ('2022', date(2021, 12, 31), date(2022, 12, 30)), ('2018-hoy', date(2018, 1, 2), F[-1])]:
    i, j = int(np.searchsorted(fa, a)), min(int(np.searchsorted(fa, b)), n-1)
    print(f"  {nom:<10}" + "   ".join(f"{k} {V[k][j]/V[k][i]-1:7.1%}" for k in CAR))

nsL = {'__file__': os.path.join(RAIZ, 'analisis_cp_largo.py')}
exec(open(nsL['__file__'], encoding='utf-8').read().split('# CARTERAS')[0], nsL)
fm = nsL['fechas_m']; S = nsL['SERIES']['USD 1972-2026 (mensual)']
cols = {k: np.concatenate([[1.0], np.cumprod(1 + v)]) for k, v in S.items()}
ref = cols['RV_Desarrollada']
ddm = np.array([ref[t]/ref[max(0, t-12):t+1].max()-1 for t in range(len(fm))])
aniom = np.array([d.month == 1 for d in fm])
term = {'RV_Desarrollada': .0012, 'Oro': .0012, 'Bono_Largo': .0012, 'Cash': .0010}
print()
bloque(f"B) USD mensual {fm[1]} a {fm[-1]}, bonos reales del Tesoro a 20 anos", cols, fm, ddm, aniom, term, 12, 1)
