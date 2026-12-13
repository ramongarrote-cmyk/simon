# -*- coding: utf-8 -*-
"""
========================================================================
BATERIA CON INDICES MSCI REALES EN EUR (diario, 2001-2026)
========================================================================
Carteras (RVD = MSCI World, RVDE = MSCI ACWI):
  1. RVD 25 / RF 25 / Oro 25 / Cash 25      3. RVDE 25 / RF 25 / Oro 25 / Cash 25
  2. RVD 30 / RF 25 / Oro 25 / Cash 20      4. RVDE 30 / RF 25 / Oro 25 / Cash 20
cada una SIN y CON tabla de drawdown.

Reglas (las que elegiste):
  - Rebalanceo ANUAL (primer dia habil del ano) a los pesos objetivo.
  - Tabla: referencia = MSCI World EUR vs su maximo de 52 semanas. Cada
    escalon nuevo de -5% pasa YA 2 puntos de cash a la bolsa (max. 8 escalones).
    Al recuperar, el cash se repone en el rebalanceo anual.

Fuentes (datos_eur/):
  MSCI World / ACWI / EM, Net Total Return en EUR (API publica de MSCI)
  RF larga: cupon cero a 20a rodado a diario; Bund 20a (Bundesbank) hasta
            2004-09, despues curva de deuda zona euro 20a (BCE)
  Oro: futuro GC=F (2000-08 a 2004-11), despues GLD; convertido a EUR (BCE)
  Cash: EONIA (BCE) hasta 2019-09, despues EUR STR
Costes: indexado World 0,12%, ACWI 0,20%, ETF RF larga 0,15%, ETC oro 0,12%,
monetario 0,10%. Oro y RF larga (ETF) NO traspasables: 21% sobre plusvalia
cuando se venden en el rebalanceo.
========================================================================
"""
import csv, json, os
from datetime import date, datetime, timezone
import numpy as np
import simulador_vida as SV
import datos_eur as DE

RAIZ = os.path.dirname(os.path.abspath(__file__)); D = os.path.join(RAIZ, 'datos_eur')
def pct(x): return f"{x*100:6.1f}%"
def k(x): return f"{x/1000:6.0f}k"

# ----------------------------------------------------------------------
# DATOS
# ----------------------------------------------------------------------
def msci(nombre):
    lv = json.load(open(os.path.join(D, f'msci_{nombre}.json')))['indexes']['INDEX_LEVELS']
    return {date(x['calc_date']//10000, x['calc_date']//100 % 100, x['calc_date'] % 100): x['level_eod'] for x in lv}
W, A_, E = msci('world'), msci('acwi'), msci('em')
F = sorted(d for d in W if d.weekday() < 5); n = len(F); Fa = np.array(F)
asof = DE._asof
def ecb(f):
    return {date.fromisoformat(r['TIME_PERIOD']): float(r['OBS_VALUE'])
            for r in csv.DictReader(open(os.path.join(D, f))) if r['OBS_VALUE']}
def bb(f):
    return {date.fromisoformat(r[0]): float(r[1]) for r in csv.reader(open(os.path.join(D, f), encoding='utf-8-sig'))
            if r and r[0][:2] in ('19', '20') and r[1] not in ('', '.')}

world, acwi = asof(W, F), asof(A_, F)
fx = asof(ecb('eurusd_1999.csv'), F)
# Oro USD: GC=F hasta 2004-11-18, despues GLD (empalme por rentabilidades)
g = json.load(open(os.path.join(RAIZ, 'datos_largos', 'yh_GC.json')))['chart']['result'][0]
gc = {datetime.fromtimestamp(t, timezone.utc).date(): v for t, v in zip(g['timestamp'], g['indicators']['quote'][0]['close']) if v}
gld = {date.fromisoformat(r[0]): float(r[5]) for r in csv.reader(open(os.path.join(RAIZ, 'datos_precios.csv'))) if r[0][:2] == '20' and r[5]}
corte = date(2004, 11, 18)
o1, o2 = asof(gc, F), asof(gld, F)
r_oro = np.zeros(n)
for t in range(1, n):
    r_oro[t] = (o1[t]/o1[t-1] if F[t] <= corte else o2[t]/o2[t-1] if F[t-1] >= corte else 1.0) - 1
oro = np.cumprod(1 + r_oro) / (fx / fx[0])
# RF larga 20a
y20 = np.where(Fa < date(2004, 9, 6), asof(bb('bb_bund_R20XX.csv'), F), asof(DE._ecb('yc20y.csv'), F))
rf = DE._bono_sintetico(y20, F, 20.0)
# Cash
eon, est = ecb('eonia_1999.csv'), ecb('estr.csv')
tipo = asof({**{d: v for d, v in eon.items() if d < date(2019, 10, 1)}, **est}, F) / 100
cash = np.cumprod([1.0] + [1 + tipo[t-1]*(F[t]-F[t-1]).days/360 for t in range(1, n)])
dd = np.array([world[t]/world[max(0, t-252):t+1].max() - 1 for t in range(n)])   # ref. MSCI World
anio = np.array([t > 0 and F[t].year != F[t-1].year for t in range(n)])
mes = np.array([t > 0 and F[t].month != F[t-1].month for t in range(n)])
yrs = (F[-1]-F[0]).days/365.25
print(f"Datos {F[0]} a {F[-1]} ({yrs:.1f} anos). CAGR: World {(world[-1]/world[0])**(1/yrs)-1:.2%}, "
      f"ACWI {(acwi[-1]/acwi[0])**(1/yrs)-1:.2%}, RF20a {(rf[-1])**(1/yrs)-1:.2%}, Oro {(oro[-1]/oro[0])**(1/yrs)-1:.2%}, "
      f"Cash {(cash[-1])**(1/yrs)-1:.2%}\n")

# ----------------------------------------------------------------------
# CARTERAS
# ----------------------------------------------------------------------
BOLSA = {'RVD': (world, .0012), 'RVDE': (acwi, .0020)}
DEF = [('1. RVD 25/25/25/25', 'RVD', 25, 25), ('2. RVD 30/25/25/20', 'RVD', 30, 20),
       ('3. RVDE 25/25/25/25', 'RVDE', 25, 25), ('4. RVDE 30/25/25/20', 'RVDE', 30, 20)]
CART = {}
for nom, b, rv, ca in DEF:
    serie, ter_rv = BOLSA[b]
    cols = {'RV_Desarrollada': serie / serie[0], 'Bono_Largo': rf, 'Oro': oro / oro[0], 'Cash': cash}
    P = {'RV_Desarrollada': rv, 'Bono_Largo': 25, 'Oro': 25, 'Cash': ca}
    ter = {'RV_Desarrollada': ter_rv, 'Bono_Largo': .0015, 'Oro': .0012 - .0040, 'Cash': .0010}
    for tabla in (False, True):
        CART[f"{nom} {'CON' if tabla else 'sin'} tabla"] = (P, cols, ter, 'escalones_dev' if tabla else None)

def correr(c, i0=0, i1=None, **kw):
    P, cols, ter, pol = CART[c]; i1 = n-1 if i1 is None else i1; sl = slice(i0, i1+1)
    X = np.column_stack([cols[x][sl] for x in P])
    return SV.simular_vida(P, None, X, dd[sl], mes[sl], np.ones(i1-i0+1), regla='anual', polvora=pol,
                           es_anio=anio[sl], ter=ter, no_traspasables=('Oro', 'Bono_Largo'), **kw)

def met(nav, cash_, f):
    r = nav[1:]/nav[:-1]-1; rc = cash_[1:]/cash_[:-1]-1; y = (f[-1]-f[0]).days/365.25; v = r.std()*np.sqrt(252)
    pico = np.maximum.accumulate(nav); bajo = 0; mx = 0
    for b_ in nav < pico*0.9999: bajo = bajo+1 if b_ else 0; mx = max(mx, bajo)
    anual = {}
    for d, x in zip(f, nav): anual[d.year] = x
    ys = sorted(anual)
    return dict(cagr=nav[-1]**(1/y)-1, vol=v, sh=(r-rc).mean()*252/v, mdd=(nav/pico-1).min(), agua=mx/252,
                peor=min(anual[a]/anual[a-1]-1 for a in ys[1:]))

# ----------------------------------------------------------------------
# 1) ESTRATEGIA PURA 2001-2026 (sin aportaciones ni retiradas)
# ----------------------------------------------------------------------
print("=" * 108); print("1) ESTRATEGIA PURA, 2001-2026, con costes e impuestos de rebalanceo"); print("=" * 108)
print(f"{'':<32}{'CAGR':>7}{'Vol':>7}{'Sharpe':>8}{'MaxDD':>8}{'Peor ano':>10}{'Anos bajo agua':>16}{'Ops/a':>7}{'Impuestos':>11}")
NAV = {}
for c in CART:
    r = correr(c, v0=100_000.0); NAV[c] = r['nav']; m = met(r['nav'], cash, F)
    print(f"{c:<32}{pct(m['cagr'])}{pct(m['vol'])}{m['sh']:>8.2f}{pct(m['mdd']):>8}{pct(m['peor']):>10}"
          f"{m['agua']:>16.1f}{r['ops']/yrs:>7.1f}{k(r['impuestos']*4):>11}")
    if 'CON' in c: print()
print("  (Impuestos: total pagado en 2001-2026 escalado a una cartera de 400k)")

# ----------------------------------------------------------------------
# 2) VENTANAS DE 10 ANOS
# ----------------------------------------------------------------------
L = 2520; R = {c: [] for c in CART}
for i0 in range(0, n-L, 21):
    for c in CART: R[c].append(met(NAV[c][i0:i0+L+1]/NAV[c][i0], cash[i0:i0+L+1], F[i0:i0+L+1]))
G = lambda c, x: np.array([w[x] for w in R[c]])
print("=" * 108)
print(f"2) VENTANAS DE 10 ANOS: {len(R[c])} inicios ({F[0].year}-{F[n-L].year}, ~{yrs/10:.1f} independientes)")
print("=" * 108)
print(f"{'':<32}{'CAGR peor':>10}{'mediana':>9}{'Sharpe med':>12}{'MaxDD peor':>12}{'Tabla gana CAGR':>17}{'Tabla: MaxDD peor':>19}")
for c in CART:
    extra = ''
    if 'CON' in c:
        s = c.replace('CON', 'sin'); d = G(c, 'cagr') - G(s, 'cagr')
        extra = f"{np.mean(d > 0):>9.0%} ({np.median(d)*100:+.2f}pp){np.mean(G(c,'mdd') < G(s,'mdd')):>12.0%}"
    print(f"{c:<32}{pct(G(c,'cagr').min()):>10}{pct(np.median(G(c,'cagr'))):>9}{np.median(G(c,'sh')):>12.2f}"
          f"{pct(G(c,'mdd').min()):>12}{extra:>36}")
    if 'CON' in c: print()

# ----------------------------------------------------------------------
# 3) TUS NUMEROS: 400k + 4.000/mes x 5 anos, luego 5 anos retirando 40k/ano
# ----------------------------------------------------------------------
print("=" * 108); print("3) TUS NUMEROS (nominal): 400k + 4.000/mes x 5 anos, despues 5 anos retirando 40k/ano"); print("=" * 108)
V3 = {c: [] for c in CART}
inis = [i for i in range(1, n) if mes[i]]
for i0 in inis:
    i1 = int(np.searchsorted(Fa, F[i0].replace(year=F[i0].year+10)))
    if i1 >= n: break
    for c in CART:
        r = correr(c, i0, i1, v0=400_000.0, dca=4000.0, meses_dca=60, retiro_anual_real=40_000.0)
        V = r['V']; V3[c].append((V[-1], (V - np.maximum.accumulate(V)).min()))
print(f"{len(V3[c])} ventanas (inicio {F[inis[0]]} a {F[inis[len(V3[c])-1]]})")
print(f"{'':<32}{'Final peor':>11}{'mediana':>9}{'mejor':>9}{'Peor caida EUR':>16}")
for c in CART:
    fin = np.array([x[0] for x in V3[c]]); ca = np.array([x[1] for x in V3[c]])
    print(f"{c:<32}{k(fin.min()):>11}{k(np.median(fin)):>9}{k(fin.max()):>9}{k(ca.min()):>16}")
    if 'CON' in c: print()
