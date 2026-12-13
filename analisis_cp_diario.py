# -*- coding: utf-8 -*-
"""
========================================================================
CP CLASICA vs CP MODIFICADA con DATOS DIARIOS 1972-2026
========================================================================
Mismas carteras que analisis_cp_largo.py, pero con bandas y tabla de drawdown
revisadas A DIARIO, como harias tu.

Fuentes diarias (carpeta datos_largos/):
  Bolsa USA + letras ......... Kenneth French, factores diarios (desde 1926)
  Tesoro 20a ................. FRED DGS20 (DGS30 tapa el hueco 1987-93) -> bono sintetico
  Oro en DEM 1968-1998 ....... Bundesbank, fixing de Frankfurt (DM/kg), diario
  Oro USD 2000-08 -> 2004-11 . Yahoo GC=F (futuro continuo); despues GLD (datos_precios.csv)
  EUR/USD desde 1999 ......... FRED DEXUSEU, diario
  Bund 10a desde 1997-08 ..... Bundesbank, estructura temporal (Svensson), diario

INTERPOLADO (no hay diario publico accesible):
  DEM/USD 1972-1998 ........ media mensual FRED EXGEUS interpolada (la diaria de FRED ya
                              no existe) -> la bolsa en DEM y el oro en USD llevan algo de
                              ruido/suavizado cambiario intramensual
  Oro 1999-01 -> 2000-08 ... media mensual del Banco Mundial interpolada (20 meses)
  Bund 1972 -> 1997-07 ..... rentabilidad media mensual FRED interpolada
  Cash EUR ................. interbancario aleman 3m mensual (devengo diario)

Ejecutar: python analisis_cp_diario.py     (tarda unos minutos)
========================================================================
"""
import csv, json, os
from datetime import date, datetime, timezone, timedelta
import numpy as np
import pandas as pd
import motor as M

D = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'datos_largos')
INI, FIN = date(1972, 1, 3), date(2026, 8, 31)

# ----------------------------------------------------------------------
# UTILIDADES
# ----------------------------------------------------------------------
def asof(serie, fechas):
    ks = sorted(serie); vs = np.array([serie[k] for k in ks]); ka = np.array(ks)
    i = np.searchsorted(ka, np.array(fechas), side='right') - 1
    return np.where(i >= 0, vs[np.maximum(i, 0)], np.nan)

def interp_mensual(serie_mes, log=True):
    """{date(a,m,1): valor medio del mes} -> funcion diaria interpolando entre mediados de mes."""
    ks = sorted(serie_mes); x = np.array([(k + timedelta(days=14)).toordinal() for k in ks])
    y = np.array([serie_mes[k] for k in ks]); y = np.log(y) if log else y
    def f(fechas):
        v = np.interp([d.toordinal() for d in fechas], x, y)
        return np.exp(v) if log else v
    return f

def fred_d(nombre):
    out = {}
    for r in csv.DictReader(open(os.path.join(D, f'fred_{nombre}.csv'))):
        v = r[nombre]
        if v not in ('', '.'): out[date.fromisoformat(r['observation_date'])] = float(v)
    return out

def bono_par_diario(y_pct, fechas, T):
    y = y_pct / 100; idx = np.ones(len(fechas))
    for t in range(1, len(fechas)):
        dt = (fechas[t] - fechas[t-1]).days / 365.25
        c, y1, n = y[t-1] / 2, y[t] / 2, (T - dt) * 2
        anualidad = n if abs(y1) < 1e-9 else (1 - (1+y1)**-n) / y1   # tipos 0 (Bund 2016-20)
        precio = c * anualidad + (1+y1)**-n
        idx[t] = idx[t-1] * (precio + y[t-1] * dt)
    return idx

# ----------------------------------------------------------------------
# CALENDARIO Y SERIES
# ----------------------------------------------------------------------
fr = {}
lineas = open(os.path.join(D, 'F-F_Research_Data_Factors_daily.csv'), encoding='latin-1').read().splitlines()
for l in lineas:
    p = [c.strip() for c in l.split(',')]
    if len(p) == 5 and p[0].isdigit() and len(p[0]) == 8:
        d = date(int(p[0][:4]), int(p[0][4:6]), int(p[0][6:]))
        if INI <= d <= FIN: fr[d] = (float(p[1]) + float(p[4])) / 100, float(p[4]) / 100
F = sorted(fr); n = len(F)
bolsa_usd = np.cumprod([1.0] + [1 + fr[d][0] for d in F[1:]])
letras = np.cumprod([1.0] + [1 + fr[d][1] for d in F[1:]])

# Tipo de cambio: USD por "euro" (marco convertido a 1,95583 antes de 1999)
de_m = pd.read_csv(os.path.join(D, 'fred_de.csv'))
dem_mes = {date.fromisoformat(r.observation_date): 1.95583 / r.EXGEUS
           for r in de_m.itertuples() if pd.notna(r.EXGEUS)}
fx = interp_mensual(dem_mes)(F)
eurusd = fred_d('DEXUSEU'); ea = asof(eurusd, F)
fx = np.where(np.array(F) >= date(1999, 1, 4), ea, fx)

# Oro en USD
oro_dem = {}
for r in csv.reader(open(os.path.join(D, 'bb_xau.csv'), encoding='utf-8-sig')):
    if r and r[0][:2] in ('19', '20') and r[1] not in ('', '.'):
        oro_dem[date.fromisoformat(r[0])] = float(r[1]) / 1.95583 / 32.1507   # EUR-equiv por onza
w = pd.read_excel(os.path.join(D, 'cmo.xlsx'), sheet_name='Monthly Prices', header=None)
oro_wb = {date(int(a[:4]), int(a[5:]), 1): float(b) for a, b in zip(w[0], w[69])
          if isinstance(a, str) and a[4:5] == 'M'}
g = json.load(open(os.path.join(D, 'yh_GC.json')))['chart']['result'][0]
gc = {datetime.fromtimestamp(t, timezone.utc).date(): v
      for t, v in zip(g['timestamp'], g['indicators']['quote'][0]['close']) if v}
gld = {}
for r in csv.reader(open(os.path.join(os.path.dirname(D), 'datos_precios.csv'))):
    if r[0][:2] == '20' and r[5]: gld[date.fromisoformat(r[0])] = float(r[5])
Fa = np.array(F)
oro = np.empty(n)
t1, t2, t3 = date(1998, 12, 30), date(2000, 8, 30), date(2004, 11, 18)
m1 = Fa <= t1; oro[m1] = asof(oro_dem, F)[m1] * fx[m1]                      # DEM -> USD
m2 = (Fa > t1) & (Fa < t2); oro[m2] = interp_mensual(oro_wb)(list(Fa[m2]))
m3 = (Fa >= t2) & (Fa < t3); oro[m3] = asof(gc, list(Fa[m3]))
m4 = Fa >= t3; oro[m4] = asof(gld, list(Fa[m4]))
# empalmes: encadenar rentabilidades, no niveles
r_oro = np.zeros(n)
for mask in (m1, m2, m3, m4):
    ii = np.where(mask)[0]; r_oro[ii[1:]] = oro[ii[1:]] / oro[ii[:-1]] - 1
for ii in (np.argmax(m2), np.argmax(m3), np.argmax(m4)):             # dia del empalme
    r_oro[ii] = interp_mensual(oro_wb)([F[ii]])[0] / interp_mensual(oro_wb)([F[ii-1]])[0] - 1
oro_usd = np.cumprod(1 + r_oro)

# Bonos
d20, d30 = fred_d('DGS20'), fred_d('DGS30')
y20 = asof(d20, F); y30 = asof(d30, F)
hueco = (Fa >= date(1987, 1, 1)) & (Fa < date(1993, 10, 1))
bono_usd = bono_par_diario(np.where(hueco, y30, y20), F, 20)
bund_d = {}
for r in csv.reader(open(os.path.join(D, 'bb_BBSIS_D_I_ZST_ZI_EUR_S1311_B_A604_R10XX_R_A_A__Z__Z_A.csv'),
                         encoding='utf-8-sig')):
    if r and r[0][:2] in ('19', '20') and r[1] not in ('', '.'): bund_d[date.fromisoformat(r[0])] = float(r[1])
bund_mes = {date.fromisoformat(r.observation_date): r.IRLTLT01DEM156N for r in de_m.itertuples()
            if pd.notna(r.IRLTLT01DEM156N)}
yb = np.where(Fa >= date(1997, 8, 7), asof(bund_d, F), interp_mensual(bund_mes, log=False)(F))
bund = bono_par_diario(yb, F, 10)

# Cash EUR (interbancario 3m mensual, devengo diario ACT/360)
c3 = {date.fromisoformat(r.observation_date): r.IR3TIB01DEM156N for r in de_m.itertuples()
      if pd.notna(r.IR3TIB01DEM156N)}
tipo = asof(c3, F) / 100
cash_eur = np.cumprod([1.0] + [1 + tipo[t-1] * (F[t]-F[t-1]).days / 360 for t in range(1, n)])

conv = fx[0] / fx
SERIES = {
    'USD diario 1972-2026': dict(RV_Desarrollada=bolsa_usd, Bono_Largo=bono_usd, Oro=oro_usd, Cash=letras),
    'EUR diario 1972-2026 (marco/euro)': dict(RV_Desarrollada=bolsa_usd*conv, Bono_Largo=bund,
                                               Oro=oro_usd*conv, Cash=cash_eur),
}

# ----------------------------------------------------------------------
# CARTERAS
# ----------------------------------------------------------------------
CP = {'RV_Desarrollada': 25, 'Bono_Largo': 25, 'Oro': 25, 'Cash': 25}
CP30 = {'RV_Desarrollada': 30, 'Bono_Largo': 25, 'Oro': 25, 'Cash': 20}
B10 = {k: 0.10 for k in CP}
CARTERAS = {
    'A. CP clasica (Browne)':      (CP, dict(bandas=0.40, regla='reset', polvora=None, banda_cash_reset=True)),
    'B. CP bandas 10%':            (CP, dict(bandas=B10, regla='parcial', polvora=None)),
    'C. CP bandas 10%+polvora':    (CP, dict(bandas=B10 | {'Cash': None}, regla='parcial', polvora='escalones')),
    'C2. reset 10%+tabla 20->4%':  (CP, dict(bandas=0.10, regla='reset', polvora='interp', banda_cash_reset=True)),
    'F. CP 30/25/25/20 Browne':    (CP30, dict(bandas=0.40, regla='reset', polvora=None, banda_cash_reset=True)),
}

def pct(x): return f"{x*100:6.1f}%"

def met(nav, cash, f):
    ret = nav[1:]/nav[:-1] - 1; rc = cash[1:]/cash[:-1] - 1
    yrs = (f[-1] - f[0]).days / 365.25; vol = ret.std()*np.sqrt(252)
    return dict(cagr=nav[-1]**(1/yrs) - 1, vol=vol, sharpe=(ret - rc).mean()*252/vol,
                mdd=(nav/np.maximum.accumulate(nav) - 1).min())

for titulo, S in SERIES.items():
    cols = {k: v / v[0] for k, v in S.items()}
    ref = cols['RV_Desarrollada']
    dd = np.array([ref[t]/ref[max(0, t-252):t+1].max() - 1 for t in range(n)])
    M._cache['CPD'] = (F, cols, dd, np.ones(n, bool))
    yrs = (F[-1]-F[0]).days/365.25
    print("=" * 92); print(f"{titulo}: {F[0]} a {F[-1]} ({n} dias)"); print("=" * 92)
    print("  Series:  " + "  ".join(f"{k} {(v[-1])**(1/yrs)-1:.1%} (MaxDD {(v/np.maximum.accumulate(v)-1).min():.0%})"
                                    for k, v in cols.items()))
    print(f"{'':<30}{'CAGR':>7}{'Vol':>7}{'Sharpe':>8}{'MaxDD':>8}{'Ops/a':>7}")
    navs = {}
    for k, (P, c) in CARTERAS.items():
        c = dict(c); b = c.pop('bandas')
        r = M.simular(P, b, divisa='CPD', v0=100.0, **c); navs[k] = r['nav']
        m = met(r['nav'], cols['Cash'], F)
        print(f"{k:<30}{pct(m['cagr'])}{pct(m['vol'])}{m['sharpe']:>8.2f}{pct(m['mdd']):>8}{r['ops']/yrs:>7.1f}")
    print(f"\n  CAGR por decada:  " + "".join(f"{k.split('.')[0]:>8}" for k in CARTERAS))
    for a in range(1970, 2030, 10):
        ii = [i for i, d in enumerate(F) if a <= d.year < a+10]
        i0, i1 = max(ii[0]-1, 0), ii[-1]; y = (F[i1]-F[i0]).days/365.25
        print(f"    {a}s            " + "".join(f"{pct((navs[k][i1]/navs[k][i0])**(1/y)-1):>8}" for k in CARTERAS))
    # ventanas de 10 anos (inicio cada ~mes) sobre la trayectoria completa
    L = 2520; res = {k: [] for k in CARTERAS}
    for i0 in range(0, n - L, 21):
        for k in CARTERAS:
            res[k].append(met(navs[k][i0:i0+L+1] / navs[k][i0], cols['Cash'][i0:i0+L+1], F[i0:i0+L+1]))
    A = res['A. CP clasica (Browne)']
    print(f"\n  Ventanas de 10 anos: {len(A)} inicios (~{yrs/10:.1f} independientes). Frente a A:")
    for k in list(CARTERAS)[1:]:
        X = res[k]
        print(f"    {k:<28} gana en CAGR {np.mean([x['cagr'] > y['cagr'] for x, y in zip(X, A)]):4.0%}"
              f" | Sharpe {np.mean([x['sharpe'] > y['sharpe'] for x, y in zip(X, A)]):4.0%}"
              f" | MaxDD menor {np.mean([x['mdd'] > y['mdd'] for x, y in zip(X, A)]):4.0%}"
              f" | dif. CAGR mediana {np.median([x['cagr']-y['cagr'] for x, y in zip(X, A)])*100:+.2f} pp")
    print()
