# -*- coding: utf-8 -*-
"""
CP clasica (4 activos al 25%) frente a CP de 5 activos (los 4 + commodities, 20% cada uno).
Referencia: la cartera elegida, RV30 / Oro25 / RF25 / Cash20.
Rebalanceo anual, sin polvora, con TER, sin impuestos, 100.000 EUR sin flujos.

A) EUR diario 2001-2026 (datos de comparativa_2001.py): MSCI World, RF zona euro 20a,
   oro, EONIA/EUR STR. Commodities: S&P GSCI hasta 2006-02, despues ETF DBC.
B) Marco/euro mensual 1972-2025 (series de analisis_vida.py): bolsa USA, Bund 10a, oro,
   interbancario aleman 3m. Commodities: indice spot Banco Mundial + letras USA hasta
   2000 (sin coste de renovar futuros: FRAGIL), despues la serie real de A.
   Sensibilidad: restar 2 puntos anuales a las commodities antes de 2001.
"""
import os
from datetime import date
import numpy as np
import motor as M
import simulador_vida as SV

RAIZ = os.path.dirname(os.path.abspath(__file__))
nsA = {'__file__': os.path.join(RAIZ, 'comparativa_2001.py')}
exec(open(nsA['__file__'], encoding='utf-8').read().split("yrs = (F[-1]-F[0]).days/365.25")[0], nsA)
F, n, world, rf20, oro_cp, cash, dd, anio, COLS_S = (nsA[x] for x in
    ('F', 'n', 'world', 'rf20', 'oro_cp', 'cash', 'dd', 'anio', 'COLS'))
com_real = COLS_S['Commodities']

ACT = ['RV', 'RF', 'Oro', 'Cash', 'Com']
CARTERAS = {'CP clasica 25/25/25/25':      (25, 25, 25, 25, 0),
            'CP 5 activos 20% cada uno':   (20, 20, 20, 20, 20),
            'Referencia RV30 RF25 O25 C20': (30, 25, 25, 20, 0)}

def sim(pesos, cols, ddr, es_a, mes, ipc, ter, pasos, **kw):
    # el simulador identifica la bolsa y el cash por nombre
    nom = {'RV': 'RV_Desarrollada', 'RF': 'Bono_Largo', 'Oro': 'Oro', 'Cash': 'Cash', 'Com': 'Commodities'}
    P = {nom[a]: w for a, w in zip(ACT, pesos) if w > 0}
    inv = {v: k for k, v in nom.items()}
    X = np.column_stack([cols[inv[k]] / cols[inv[k]][0] for k in P])
    return SV.simular_vida(P, None, X, ddr, mes, ipc, regla='anual', polvora=None, es_anio=es_a,
                           ter={k: ter[inv[k]] for k in P}, pasos_ano=pasos, **kw)

def met(V, f, c, por_ano):
    r = V[1:]/V[:-1]-1; rc = c[1:]/c[:-1]-1; vol = r.std()*np.sqrt(por_ano); y = (f[-1]-f[0]).days/365.25
    an = {f[0].year: V[0]}
    for d, x in zip(f, V): an[d.year] = x
    ys = sorted(an); pico = np.maximum.accumulate(V); b = mx = 0
    for z in V < pico*0.9999: b = b+1 if z else 0; mx = max(mx, b)
    return dict(cagr=(V[-1]/V[0])**(1/y)-1, mdd=(V/pico-1).min(), vol=vol, sh=(r-rc).mean()*por_ano/vol,
                peor=min(an[a]/an[a-1]-1 for a in ys[1:]), agua=mx/por_ano)

CAB = f"{'':<30}{'CAGR':>7}{'Vol':>7}{'Sharpe':>8}{'MaxDD':>8}{'Peor ano':>10}{'Bajo agua':>11}{'100k hoy':>11}"
def tabla(navs, f, c, por_ano):
    print(CAB)
    for k, V in navs.items():
        m = met(V, f, c, por_ano)
        print(f"{k:<30}{m['cagr']:7.2%}{m['vol']:7.1%}{m['sh']:8.2f}{m['mdd']:8.1%}{m['peor']:10.1%}{m['agua']:9.1f} a{V[-1]:11,.0f}")

def ventanas(navs, f, c, por_ano, paso):
    L = 10*por_ano; A = 'CP clasica 25/25/25/25'; B = 'CP 5 activos 20% cada uno'
    idx = range(0, len(f)-L, paso)
    w = {k: [met(navs[k][i:i+L+1]/navs[k][i], f[i:i+L+1], c[i:i+L+1], por_ano) for i in idx] for k in (A, B)}
    d = np.array([x['cagr']-y['cagr'] for x, y in zip(w[B], w[A])])
    print(f"\n  Ventanas de 10 anos ({len(d)} inicios): 5 activos gana en CAGR {np.mean(d > 0):.0%} "
          f"(dif. mediana {np.median(d)*100:+.2f} pp) | Sharpe {np.mean([x['sh'] > y['sh'] for x, y in zip(w[B], w[A])]):.0%}"
          f" | menor MaxDD {np.mean([x['mdd'] > y['mdd'] for x, y in zip(w[B], w[A])]):.0%}")
    for k in (A, B):
        print(f"    {k:<28} CAGR peor {min(x['cagr'] for x in w[k]):6.2%}  mediana {np.median([x['cagr'] for x in w[k]]):6.2%}"
              f"  MaxDD peor {min(x['mdd'] for x in w[k]):6.1%}")

def tramos(navs, f, lista):
    print(f"\n  {'Rentabilidad por tramo':<26}" + "".join(f"{t[0]:>15}" for t in lista))
    fa = np.array(f)
    for k, V in navs.items():
        cel = []
        for _, a, b in lista:
            i, j = int(np.searchsorted(fa, a)), min(int(np.searchsorted(fa, b)), len(f)-1)
            cel.append(f"{V[j]/V[i]-1:15.1%}")
        print(f"  {k[:26]:<26}" + "".join(cel))

# ======================================================================
# A) EUR diario 2001-2026
# ======================================================================
colsA = {'RV': world, 'RF': rf20, 'Oro': oro_cp, 'Cash': cash, 'Com': com_real}
terA = {'RV': .0012, 'RF': .0012, 'Oro': .0012-.0040, 'Cash': .0010, 'Com': .0045-.0085}
navA = {k: sim(p, colsA, dd, anio, np.zeros(n, bool), np.ones(n), terA, 252, v0=100_000.0)['V'] for k, p in CARTERAS.items()}
yA = (F[-1]-F[0]).days/365.25
print("=" * 92); print(f"A) EUR diario {F[0]} a {F[-1]} ({yA:.1f} anos)"); print("=" * 92)
print("Activos (CAGR / MaxDD): " + "  ".join(f"{k} {(v[-1]/v[0])**(1/yA)-1:.2%} / {(v/np.maximum.accumulate(v)-1).min():.0%}" for k, v in colsA.items()))
tabla(navA, F, cash, 252); ventanas(navA, F, cash, 252, 21)
tramos(navA, F, [('2001-03', date(2000, 12, 29), date(2003, 3, 12)), ('2003-07', date(2003, 3, 12), date(2007, 12, 31)),
                 ('2008', date(2007, 12, 31), date(2009, 3, 9)), ('2011-20', date(2011, 1, 3), date(2020, 2, 19)),
                 ('COVID', date(2020, 2, 19), date(2020, 3, 23)), ('2022', date(2021, 12, 31), date(2022, 12, 30))])

# ======================================================================
# B) marco/euro mensual 1972-2025
# ======================================================================
src_v = open(os.path.join(RAIZ, 'analisis_vida.py'), encoding='utf-8').read()
nsV = {'__file__': os.path.join(RAIZ, 'analisis_vida.py')}
exec(src_v.split('# PRUEBA A: EUR diario')[0].rsplit('# ====', 1)[0], nsV)
nsV.update(M=M, SV=SV, np=np, os=os)
exec(src_v.split('# PRUEBA B:')[1].split("CARTERAS_B = ")[0].split('\n', 2)[2], nsV)
fL, cB, ipcB, mesB, nL = (nsV[x] for x in ('fL', 'colsB', 'ipcB', 'mesB', 'nL'))
ddL = np.array([cB['RV_Desarrollada'][t]/cB['RV_Desarrollada'][max(0, t-12):t+1].max()-1 for t in range(nL)])
anioL = np.array([d.month == 1 for d in fL])

def com_largo(rest_anual):
    r = cB['Commodities'][1:]/cB['Commodities'][:-1]-1
    fa = np.array(F)
    for t in range(1, nL):
        d = fL[t]
        if d >= date(2001, 1, 1):                    # serie real a fin de mes
            sig = date(d.year + (d.month == 12), d.month % 12 + 1, 1)
            i1 = int(np.searchsorted(fa, sig)) - 1; i0 = int(np.searchsorted(fa, d)) - 1
            r[t-1] = com_real[i1]/com_real[max(i0, 0)] - 1
        else:
            r[t-1] -= rest_anual/12
    return np.concatenate([[1.0], np.cumprod(1 + r)])

def bloque_B(titulo, rest):
    cols = {'RV': cB['RV_Desarrollada'], 'RF': cB['Bono_Largo'], 'Oro': cB['Oro'], 'Cash': cB['Cash'], 'Com': com_largo(rest)}
    ter = {'RV': .0012, 'RF': .0012, 'Oro': .0012, 'Cash': .0010, 'Com': .0045}
    nav = {k: sim(p, cols, ddL, anioL, np.zeros(nL, bool), np.ones(nL), ter, 12, v0=100_000.0)['V'] for k, p in CARTERAS.items()}
    yL = (fL[-1]-fL[0]).days/365.25
    print("\n" + "=" * 92); print(f"{titulo} ({yL:.0f} anos)"); print("=" * 92)
    print("Activos (CAGR / MaxDD): " + "  ".join(f"{k} {(v[-1]/v[0])**(1/yL)-1:.2%} / {(v/np.maximum.accumulate(v)-1).min():.0%}" for k, v in cols.items()))
    tabla(nav, fL, cols['Cash'], 12); ventanas(nav, fL, cols['Cash'], 12, 1)
    tramos(nav, fL, [('1973-74', date(1972, 12, 1), date(1974, 12, 1)), ('1972-81', date(1971, 12, 1), date(1981, 12, 1)),
                     ('1982-99', date(1981, 12, 1), date(1999, 12, 1)), ('2000-09', date(1999, 12, 1), date(2009, 12, 1)),
                     ('2010-19', date(2009, 12, 1), date(2019, 12, 1)), ('2020-25', date(2019, 12, 1), date(2025, 12, 1))])
    return cols, ter

colsL, terL = bloque_B("B) Marco/euro mensual 1972-2025", 0.0)
bloque_B("B2) Sensibilidad: commodities 2 puntos anuales peor antes de 2001", 0.02)

# Gasto que conserva el capital real tras 25 anos de retiradas (408k + 4.000/mes x 5 anos)
print("\n" + "=" * 92); print("C) Gasto anual real que conserva el capital tras 25 anos, 1972-2025 (peor / mediana, % capital peor)"); print("=" * 92)
nom = {'RV': 'RV_Desarrollada', 'RF': 'Bono_Largo', 'Oro': 'Oro', 'Cash': 'Cash', 'Com': 'Commodities'}
for k, pesos in CARTERAS.items():
    P = {nom[a]: w for a, w in zip(ACT, pesos) if w > 0}; inv = {v: a for a, v in nom.items()}
    g, t = [], []
    for i0 in range(0, nL-360, 3):
        sl = slice(i0, i0+361)
        X = np.column_stack([colsL[inv[q]][sl]/colsL[inv[q]][i0] for q in P])
        a = (P, None, X, ddL[sl], mesB[sl], ipcB[sl]); kw = dict(regla='anual', polvora=None, es_anio=anioL[sl],
              ter={q: terL[inv[q]] for q in P}, pasos_ano=12, dca=M.DCA_MES)
        x = SV.gasto_perpetuo(*a, **kw); r0 = SV.simular_vida(*a, **kw)
        g.append(x); t.append(x / (r0['V'][60] / (ipcB[i0+60]/ipcB[i0])))
    print(f"{k:<30} {min(g)/1000:5.1f}k / {np.median(g)/1000:5.1f}k   {min(t):.1%}")
