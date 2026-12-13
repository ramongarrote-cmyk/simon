# -*- coding: utf-8 -*-
"""
Variantes de la cartera 4 (CP con MSCI World, rebalanceo anual y polvora seca)
desde el 29-12-2000, 100.000 EUR, sin flujos. Mismos datos que comparativa_2001.py.
  A. 25/25/25/25 (referencia)
  B. RV 30 / Oro 25 / RF 25 / Cash 20
  C. RV 30 / Oro 25 / RF 20 / Cash 25
La tabla de polvora parte del cash objetivo de cada cartera y baja 2 puntos por
cada escalon de -5% del MSCI World (max. 8 escalones).
"""
import os
import numpy as np
import simulador_vida as SV

RAIZ = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(RAIZ, 'comparativa_2001.py'), encoding='utf-8').read()
ns = {'__file__': os.path.join(RAIZ, 'comparativa_2001.py')}
exec(src.split("yrs = (F[-1]-F[0]).days/365.25")[0], ns)
F, n, world, rf20, oro, cash, dd, anio = (ns[x] for x in ('F', 'n', 'world', 'rf20', 'oro_cp', 'cash', 'dd', 'anio'))
COLS = {'RV_Desarrollada': world/world[0], 'Bono_Largo': rf20/rf20[0], 'Oro': oro/oro[0], 'Cash': cash}
TER = {'RV_Desarrollada': .0012, 'Bono_Largo': .0012, 'Oro': .0012 - .0040, 'Cash': .0010}
CASOS = {'A. 25/25/25/25 (cartera 4)':   (25, 25, 25, 25),
         'B. RV30 Oro25 RF25 Cash20':    (30, 25, 25, 20),
         'C. RV30 Oro25 RF20 Cash25':    (30, 25, 20, 25)}
yrs = (F[-1]-F[0]).days/365.25
def met(V, f, c=None):
    c = cash if c is None else c
    r = V[1:]/V[:-1]-1; rc = c[1:]/c[:-1]-1; vol = r.std()*np.sqrt(252)
    anual = {f[0].year: V[0]}
    for d, x in zip(f, V): anual[d.year] = x
    ys = sorted(anual); y = (f[-1]-f[0]).days/365.25
    pico = np.maximum.accumulate(V); bajo = mx = 0
    for b in V < pico*0.9999: bajo = bajo+1 if b else 0; mx = max(mx, bajo)
    return dict(cagr=(V[-1]/V[0])**(1/y)-1, mdd=(V/pico-1).min(), vol=vol, sh=(r-rc).mean()*252/vol,
                peor=min(anual[a]/anual[a-1]-1 for a in ys[1:]), agua=mx/252)
print(f"{F[0]} a {F[-1]} ({yrs:.1f} anos), 100.000 EUR, rebalanceo anual + polvora seca\n")
print(f"{'':<30}{'CAGR':>7}{'MaxDD':>8}{'Vol':>7}{'Sharpe':>8}{'Peor ano':>10}{'Anos bajo agua':>16}{'Final':>11}")
V = {}
for c, (rv, o, b, ca) in CASOS.items():
    P = {'RV_Desarrollada': rv, 'Oro': o, 'Bono_Largo': b, 'Cash': ca}
    X = np.column_stack([COLS[k] for k in P])
    V[c] = SV.simular_vida(P, None, X, dd, np.zeros(n, bool), np.ones(n), regla='anual', polvora='escalones_dev',
                           es_anio=anio, ter={k: TER[k] for k in P}, v0=100_000.0)['V']
    m = met(V[c], F)
    print(f"{c:<30}{m['cagr']:7.2%}{m['mdd']:8.1%}{m['vol']:7.1%}{m['sh']:8.2f}{m['peor']:10.1%}{m['agua']:16.1f}{V[c][-1]:11,.0f}")
L = 2520
print("\nVentanas de 10 anos (inicio cada mes): CAGR peor / mediana, MaxDD peor, % ventanas que gana a A")
for c in CASOS:
    w = [met(V[c][i:i+L+1]/V[c][i], F[i:i+L+1], cash[i:i+L+1]) for i in range(0, n-L, 21)]
    a = [met(V['A. 25/25/25/25 (cartera 4)'][i:i+L+1], F[i:i+L+1], cash[i:i+L+1])['cagr'] for i in range(0, n-L, 21)]
    gana = np.mean([x['cagr'] > y for x, y in zip(w, a)])
    print(f"  {c:<30}{min(x['cagr'] for x in w):7.2%} /{np.median([x['cagr'] for x in w]):7.2%}{min(x['mdd'] for x in w):9.1%}"
          f"{'' if c.startswith('A') else f'{gana:10.0%}'}")
anos = [2002, 2003, 2008, 2009, 2011, 2015, 2020, 2022, 2025]
print("\nValor a fin de ano (k EUR):")
print(f"{'':<30}" + "".join(f"{a:>7}" for a in anos) + "    hoy")
for c in CASOS:
    print(f"{c:<30}" + "".join(f"{V[c][max(i for i, d in enumerate(F) if d.year == a)]/1000:7.0f}" for a in anos) + f"{V[c][-1]/1000:7.0f}")

# --- CSV para la pagina web ---
import csv
IDS = {'A. 25/25/25/25 (cartera 4)': ('cp4', 'Cartera 4: 25/25/25/25'),
       'B. RV30 Oro25 RF25 Cash20': ('caso1', 'Caso 1: RV30 Oro25 RF25 Cash20'),
       'C. RV30 Oro25 RF20 Cash25': ('caso2', 'Caso 2: RV30 Oro25 RF20 Cash25')}
OUT = os.path.join(RAIZ, 'comparativa_cp4'); os.makedirs(OUT, exist_ok=True)
semana = [i for i in range(n) if i == 0 or i == n-1 or F[i].isocalendar()[1] != F[i-1].isocalendar()[1]]
with open(os.path.join(OUT, 'evolucion.csv'), 'w', newline='', encoding='utf-8') as fh:
    w = csv.writer(fh); w.writerow(['fecha'] + [IDS[c][0] for c in CASOS])
    for i in semana: w.writerow([str(F[i])] + [round(float(V[c][i])) for c in CASOS])
with open(os.path.join(OUT, 'metricas.csv'), 'w', newline='', encoding='utf-8') as fh:
    w = csv.writer(fh); w.writerow(['id', 'orden', 'cartera', 'cagr', 'max_dd', 'valor_final'])
    for o, c in enumerate(CASOS, 1):
        m = met(V[c], F); w.writerow([IDS[c][0], o, IDS[c][1], round(m['cagr'], 4), round(m['mdd'], 4), round(float(V[c][-1]))])
print("CSV guardados en", OUT)
