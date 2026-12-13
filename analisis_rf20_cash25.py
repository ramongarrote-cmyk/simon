# -*- coding: utf-8 -*-
"""
Variante: World 30 / RF larga (iShares Long Duration) 20 / Oro 25 / Monetario 25
frente a World 30 / RF larga 25 / Oro 25 / Monetario 20 y el 50/50 de RF.
Mismos datos, costes y reglas que analisis_rf_larga_fondo.py.
"""
import os, numpy as np
RAIZ = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(RAIZ, 'analisis_rf_larga_fondo.py'), encoding='utf-8').read()
ns = {'__file__': os.path.join(RAIZ, 'analisis_rf_larga_fondo.py')}
exec(src.split('CASOS = ')[0], ns)
exec("def correr(P, tabla, **kw):" + src.split("def correr(P, tabla, **kw):")[1].split("EPIS = ")[0], ns)
exec("EPIS = " + src.split("EPIS = ")[1].split("print(f\"{'':<42}")[0], ns)
correr, met, cash, F, n, EPIS, ix = (ns[x] for x in ('correr', 'met', 'cash', 'F', 'n', 'EPIS', 'ix'))
CASOS = {'30/25 larga/25/20':        {'RV_Desarrollada': 30, 'RF_larga': 25, 'Oro': 25, 'Cash': 20},
         '30/25 (50/50 RF)/25/20':   {'RV_Desarrollada': 30, 'RF_media': 12.5, 'RF_larga': 12.5, 'Oro': 25, 'Cash': 20},
         '30/20 larga/25/25 (nueva)': {'RV_Desarrollada': 30, 'RF_larga': 20, 'Oro': 25, 'Cash': 25}}
print(f"{'':<40}{'CAGR':>7}{'Vol':>7}{'Sharpe':>8}{'MaxDD':>8}{'Peor ano':>10}{'Final (400k)':>14}")
NAV = {}
for tabla in (False, True):
    for nom, P in CASOS.items():
        r = correr(P, tabla, v0=400_000.0); m = met(r['nav'], cash, F); c = f"{nom}, {'CON' if tabla else 'sin'} tabla"
        NAV[c] = r['nav']
        print(f"{c:<40}{m['cagr']:7.2%}{m['vol']:7.1%}{m['sh']:8.2f}{m['mdd']:8.1%}{m['peor']:10.1%}{r['V'][-1]/1000:12.0f}k")
    print()
L = 2520
print("Ventanas de 10 anos (sin tabla): CAGR peor / mediana, MaxDD peor")
for nom in CASOS:
    nv = NAV[f"{nom}, sin tabla"]
    w = [met(nv[i:i+L+1]/nv[i], cash[i:i+L+1], F[i:i+L+1]) for i in range(0, n-L, 21)]
    print(f"  {nom:<30}{min(x['cagr'] for x in w):7.2%} /{np.median([x['cagr'] for x in w]):7.2%}  {min(x['mdd'] for x in w):7.1%}")
print("\nEpisodios (cartera sin tabla):")
print(f"{'':<32}" + "".join(f"{e[0]:>16}" for e in EPIS))
for nom in CASOS:
    nv = NAV[f"{nom}, sin tabla"]
    print(f"{nom:<32}" + "".join(f"{nv[ix(b)]/nv[ix(a)]-1:16.1%}" for _, a, b in EPIS))
