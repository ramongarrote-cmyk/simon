# -*- coding: utf-8 -*-
"""
========================================================================
CARTERA PERMANENTE: CLASICA vs MODIFICADA (bandas 10% + tabla de drawdown)
Backtest lo mas largo posible: 1972 -> 2026
========================================================================
Carteras (todas 25% bolsa / 25% bonos / 25% oro / 25% cash):
  A. CP clasica      : regla de Browne -> si algun activo sale de 15%-35%,
                       se vuelve TODO a 25/25/25/25 (= banda relativa 40%, reset)
  B. CP bandas 10%   : TU regla parcial con banda relativa 10% en los 4 activos
  C. CP bandas+polvora: como B, pero el cash no tiene banda y lo gobierna TU
                       tabla de drawdown: cada -5% desde el maximo de 12 meses
                       de la bolsa, 2 puntos de cash pasan a bolsa (25% -> 9%)
  B aisla el efecto de las bandas; C-B aisla el efecto de la polvora.

Tres pruebas:
  1. USD 1972-2026 mensual: bolsa USA (French), bono Tesoro 20a sintetico
     (FRED GS20; GS30 tapa 1987-93), oro (Banco Mundial; GLD en 2026), letras (French)
  2. EUR 1972-2026 mensual ("inversor europeo"): la misma bolsa USA y oro
     convertidos a marco/euro (FRED: DEM/USD hasta 1998, EUR/USD despues),
     Bund 10a sintetico, interbancario aleman 3m como cash
  3. EUR 2008-2026 diario (control con bandas revisadas a diario): series de
     datos_eur.py, bono largo = curva euro 20a

LIMITACIONES: bolsa = solo USA (no hay mundial gratis desde 1972); oro, tipo de
cambio y rentabilidades de bonos son MEDIAS mensuales (suavizan algo caidas y
volatilidad); en el bloque europeo el bono es a 10 anos (no 20); sin TER ni
impuestos. Bandas revisadas a fin de mes en 1 y 2.

Ejecutar: python analisis_cp_largo.py
========================================================================
"""
import csv, os
from datetime import date
import numpy as np
import pandas as pd
import motor as M
import datos_largos as DL

D = DL.DIR
INICIO, FIN = '1972-01', '2026-08'

# ----------------------------------------------------------------------
# DATOS MENSUALES
# ----------------------------------------------------------------------
meses = pd.period_range(INICIO, FIN, freq='M')
clave = [f"{m.year}{m.month:02d}" for m in meses]
prev = lambda k: f"{(pd.Period(k[:4]+'-'+k[4:], 'M')-1).year}{(pd.Period(k[:4]+'-'+k[4:], 'M')-1).month:02d}"

ff = DL._french('F-F_Research_Data_Factors.csv', None, 'Mkt-RF')
rf = DL._french('F-F_Research_Data_Factors.csv', None, 'RF')
bolsa_usd = np.array([ff[k] + rf[k] for k in clave])
letras = np.array([rf[k] for k in clave])

# Oro: Banco Mundial (media mensual) hasta 2025-12, GLD (media mensual) despues
w = pd.read_excel(os.path.join(D, 'cmo.xlsx'), sheet_name='Monthly Prices', header=None)
oro_px = {str(a).replace('M', ''): float(b) for a, b in zip(w[0], w[69])
          if isinstance(a, str) and a[4:5] == 'M'}
gld = {}
for r in csv.reader(open(os.path.join(os.path.dirname(D), 'datos_precios.csv'))):
    if r[0][:2] == '20' and r[5]: gld.setdefault(r[0][:7].replace('-', ''), []).append(float(r[5]))
gld = {k: np.mean(v) for k, v in gld.items()}
escala = oro_px['202512'] / gld['202512']
for k in clave:
    if k not in oro_px: oro_px[k] = gld[k] * escala
oro_usd = np.array([oro_px[k] / oro_px[prev(k)] - 1 for k in clave])

fr = pd.read_csv(os.path.join(D, 'fred.csv')); fr['k'] = fr['observation_date'].str[:7].str.replace('-', '')
fr = fr.set_index('k'); largo = fr['GS20'].fillna(fr['GS30'])
ks = [prev(clave[0])] + clave
bono_usd = DL._bono_par(largo.loc[ks].values, 20)[1:]

de = pd.read_csv(os.path.join(D, 'fred_de.csv')); de['k'] = de['observation_date'].str[:7].str.replace('-', '')
de = de.set_index('k')
usd_por_eur = (1.95583 / de['EXGEUS']).where(de.index < '199901', de['EXUSEU'])   # marco -> "euro"
fx = usd_por_eur.loc[ks].values
conv = fx[:-1] / fx[1:]                                   # factor USD -> EUR del mes
bund = DL._bono_par(de['IRLTLT01DEM156N'].loc[ks].values, 10)[1:]
cash_de = de['IR3TIB01DEM156N'].loc[ks].values[:-1] / 100 / 12

SERIES = {
    'USD 1972-2026 (mensual)': dict(RV_Desarrollada=bolsa_usd, Bono_Largo=bono_usd, Oro=oro_usd, Cash=letras),
    'EUR 1972-2026 (mensual, marco/euro)': dict(RV_Desarrollada=(1+bolsa_usd)*conv - 1, Bono_Largo=bund,
                                                Oro=(1+oro_usd)*conv - 1, Cash=cash_de),
}
fechas_m = [date(1971, 12, 1)] + [date(m.year, m.month, 1) for m in meses]

# ----------------------------------------------------------------------
# CARTERAS
# ----------------------------------------------------------------------
CP = {'RV_Desarrollada': 25, 'Bono_Largo': 25, 'Oro': 25, 'Cash': 25}
B10 = {k: 0.10 for k in CP}
CARTERAS = {
    'A. CP clasica (Browne)':  dict(bandas=0.40, regla='reset', polvora=None, banda_cash_reset=True),
    'B. CP bandas 10%':        dict(bandas=B10, regla='parcial', polvora=None),
    'C. CP bandas 10%+polvora': dict(bandas=B10 | {'Cash': None}, regla='parcial', polvora='escalones'),
}

def pct(x): return f"{x*100:6.1f}%"

def metricas(nav, cash, por_ano, f):
    ret = nav[1:]/nav[:-1] - 1; rc = cash[1:]/cash[:-1] - 1
    yrs = (f[-1] - f[0]).days / 365.25; vol = ret.std()*np.sqrt(por_ano)
    pico = np.maximum.accumulate(nav); bajo = nav < pico*0.9999
    # mayor tiempo bajo el agua (anos)
    largo_ = cur = 0
    for b in bajo: cur = cur + 1 if b else 0; largo_ = max(largo_, cur)
    anual = {}
    for d, v in zip(f, nav): anual[d.year] = v
    anos = sorted(anual); peor_ano = min(anual[a]/anual[a-1] - 1 for a in anos[1:] if a-1 in anual)
    return dict(cagr=nav[-1]**(1/yrs) - 1, vol=vol, sharpe=(ret - rc).mean()*por_ano/vol,
                mdd=(nav/pico - 1).min(), agua=largo_/por_ano, peor_ano=peor_ano)

def bateria(titulo, f, cols, por_ano, ventana_anos=10):
    ref = cols['RV_Desarrollada']; v = 12 if por_ano == 12 else 252
    dd = np.array([ref[t]/ref[max(0, t-v):t+1].max() - 1 for t in range(len(f))])
    M._cache['CPX'] = (f, cols, dd, np.ones(len(f), bool))
    print("=" * 96); print(f"{titulo}:  {f[1]} a {f[-1]}"); print("=" * 96)
    print(f"{'':<27}{'CAGR':>7}{'Vol':>7}{'Sharpe':>8}{'MaxDD':>8}{'Peor ano':>10}{'Anos bajo agua':>16}{'Ops/a':>7}")
    navs = {}
    for k, c in CARTERAS.items():
        c = dict(c); b = c.pop('bandas')
        r = M.simular(CP, b, divisa='CPX', v0=100.0, **c); navs[k] = r['nav']
        m = metricas(r['nav'], cols['Cash'], por_ano, f)
        yrs = (f[-1]-f[0]).days/365.25
        print(f"{k:<27}{pct(m['cagr'])}{pct(m['vol'])}{m['sharpe']:>8.2f}{pct(m['mdd']):>8}{pct(m['peor_ano']):>10}"
              f"{m['agua']:>16.1f}{r['ops']/yrs:>7.1f}")
    # por decadas
    print(f"\n  CAGR por decada:   " + "".join(f"{k[:2]:>9}" for k in CARTERAS) + "     bolsa  oro")
    for a in range(1970, 2030, 10):
        idx = [i for i, d in enumerate(f) if a <= d.year < a+10]
        if len(idx) < 2: continue
        i0, i1 = max(idx[0]-1, 0), idx[-1]; y = (f[i1]-f[i0]).days/365.25
        print(f"    {a}s {f[i0].year}-{f[i1].year}  " + "".join(f"{pct((navs[k][i1]/navs[k][i0])**(1/y)-1):>9}" for k in CARTERAS)
              + f"{pct((ref[i1]/ref[i0])**(1/y)-1):>9}{pct((cols['Oro'][i1]/cols['Oro'][i0])**(1/y)-1):>6}")
    # ventanas moviles
    paso = 1 if por_ano == 12 else 21
    L = ventana_anos*por_ano; res = {k: [] for k in CARTERAS}
    for i0 in range(0, len(f) - L, paso):
        for k in CARTERAS:
            nv = navs[k][i0:i0+L+1] / navs[k][i0]
            res[k].append(metricas(nv, cols['Cash'][i0:i0+L+1], por_ano, f[i0:i0+L+1]))
    n = len(res['B. CP bandas 10%'])
    print(f"\n  Ventanas de {ventana_anos} anos: {n} inicios (~{(f[-1]-f[0]).days/365.25/ventana_anos:.1f} independientes)")
    print(f"  {'':<27}{'CAGR peor':>10}{'mediana':>9}{'Sharpe med':>12}{'MaxDD peor':>12}")
    for k in CARTERAS:
        g = lambda c: np.array([x[c] for x in res[k]])
        print(f"  {k:<27}{pct(g('cagr').min()):>10}{pct(np.median(g('cagr'))):>9}{np.median(g('sharpe')):>12.2f}{pct(g('mdd').min()):>12}")
    A = res['A. CP clasica (Browne)']
    for k in list(CARTERAS)[1:]:
        X = res[k]
        print(f"    {k[:24]:<24} gana a A en  CAGR {np.mean([x['cagr'] > y['cagr'] for x, y in zip(X, A)]):4.0%}"
              f"  | Sharpe {np.mean([x['sharpe'] > y['sharpe'] for x, y in zip(X, A)]):4.0%}"
              f"  | MaxDD menor {np.mean([x['mdd'] > y['mdd'] for x, y in zip(X, A)]):4.0%}"
              f"  | diferencia CAGR mediana {np.median([x['cagr']-y['cagr'] for x, y in zip(X, A)])*100:+.2f} pp")
    print()
    return navs

GRAF = {}
for titulo, S in SERIES.items():
    cols = {k: np.concatenate([[1.0], np.cumprod(1 + v)]) for k, v in S.items()}
    GRAF[titulo] = (fechas_m, bateria(titulo, fechas_m, cols, 12), cols)

fe, ce, _, _ = M.datos('EUR')
cols_d = {k: ce[k] for k in CP}
GRAF['EUR 2008-2026 (diario, control)'] = (fe, bateria('EUR 2008-2026 (diario, control)', fe, cols_d, 252), cols_d)

# ----------------------------------------------------------------------
# GRAFICO
# ----------------------------------------------------------------------
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
col = {'A. CP clasica (Browne)': '#e0812d', 'B. CP bandas 10%': '#9aa6b2', 'C. CP bandas 10%+polvora': '#2a6fdb'}
fig, ax = plt.subplots(2, 2, figsize=(13, 7.5), gridspec_kw={'height_ratios': [2, 1]}, sharex='col')
for j, titulo in enumerate(list(SERIES)):
    f, navs, cols = GRAF[titulo]
    for k, nv in navs.items():
        ax[0, j].plot(f, nv, color=col[k], lw=1.8 if k[0] != 'B' else 1.0, label=k)
        ax[1, j].plot(f, (nv/np.maximum.accumulate(nv) - 1)*100, color=col[k], lw=1.4 if k[0] != 'B' else 0.9)
    ax[0, j].set_yscale('log'); ax[0, j].set_title(f"{titulo}: valor de 1 (escala log)", loc='left', fontsize=10)
    ax[1, j].set_title("Caida desde maximo (%)", loc='left', fontsize=10)
    for a in ax[:, j]: a.grid(alpha=0.25); a.spines[['top', 'right']].set_visible(False)
ax[0, 0].legend(fontsize=8, frameon=False)
fig.tight_layout(); fig.savefig(os.path.join(os.path.dirname(D), 'cp_largo.png'), dpi=130)
print("Grafico guardado en cp_largo.png")
