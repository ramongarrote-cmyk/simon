# -*- coding: utf-8 -*-
"""
========================================================================
SIMULACION FINAL: TU SISTEMA vs CP PROPIA vs FONDO MYINVESTOR CP
con tus numeros: 408.000 EUR + 4.000 EUR/mes x 5 anos, luego retiradas
========================================================================
Carteras:
  1. Tu sistema actual   : pesos y bandas reales, regla parcial, polvora;
                           TER estimados (motor.py); metales NO traspasables
  2. CP propia, bonos 7a : fondos indexados (bolsa, deuda euro ~7a, monetario)
                           + ETC oro (no traspasable); regla de Browne 15/35
  3. CP propia, bonos 20a: igual, pero bonos largos via ETF (no traspasable)
  4. Fondo MyInvestor CP : APROXIMADO como CP euro con bonos largos y coste
                           efectivo 0,70% (0,59% TER + remuneracion de la
                           tesoreria a STR-0,75%). NO modela su multidivisa.

Prueba A (EUR diario 2008-2026): ventanas de 10 anos = 5 aportando +
          5 retirando 40.000 EUR/ano reales.
Prueba B (marco/euro mensual 1972-2025): ventanas de 30 anos = 5 aportando +
          25 retirando; se calcula el GASTO ANUAL MAXIMO SOSTENIBLE (euros
          reales del inicio) que no agota la cartera en esos 25 anos.

Impuestos: 21% sobre la plusvalia al vender no traspasables para rebalancear.
Retiradas sin impuestos (tributarian en todas). Ver simulador_vida.py.
========================================================================
"""
import csv, os
from datetime import date
import numpy as np
import motor as M
import simulador_vida as SV

RAIZ = os.path.dirname(os.path.abspath(__file__))
def pct(x): return f"{x*100:5.1f}%"
def k(x): return f"{x/1000:6.0f}k"

# ----------------------------------------------------------------------
# IPC: aleman hasta 1998, IPCA zona euro despues, +2,5%/ano tras el ultimo dato
# ----------------------------------------------------------------------
de = {date.fromisoformat(r[0]): float(r[1]) for r in list(csv.reader(open(os.path.join(RAIZ, 'datos_largos', 'fred_cpi_de.csv'))))[1:] if r[1]}
hi = {date(int(r['TIME_PERIOD'][:4]), int(r['TIME_PERIOD'][5:]), 1): float(r['OBS_VALUE'])
      for r in csv.DictReader(open(os.path.join(RAIZ, 'datos_eur', 'hicp.csv'))) if r['OBS_VALUE']}
esc = de[date(1998, 12, 1)] / hi[date(1998, 12, 1)]
IPC_M = {d: v for d, v in de.items() if d <= date(1998, 12, 1)} | {d: v*esc for d, v in hi.items() if d > date(1998, 12, 1)}
ult = max(IPC_M)
def ipc_en(fechas):
    out = []
    for d in fechas:
        m = date(d.year, d.month, 1)
        if m in IPC_M: out.append(IPC_M[m])
        else:
            meses = (m.year - ult.year)*12 + m.month - ult.month
            out.append(IPC_M[ult] * 1.025**(meses/12))
    return np.array(out)

# ----------------------------------------------------------------------
# CARTERAS
# ----------------------------------------------------------------------
CP7 = {'RV_Desarrollada': 25, 'Bonos_MediaDur': 25, 'Oro': 25, 'Cash': 25}
CP20 = {'RV_Desarrollada': 25, 'Bono_Largo': 25, 'Oro': 25, 'Cash': 25}
BROWNE = dict(bandas=0.40, regla='reset', polvora=None, banda_cash_reset=True)
SISTEMA = dict(bandas=M.BANDAS_REALES, regla='parcial', polvora='escalones')
TER_REAL = {'RV_Desarrollada': .0012, 'Bonos_MediaDur': .0012, 'Bono_Largo': .0015, 'Oro': .0012, 'Cash': .0010}
COSTE_FONDO = 0.0070

def carteras(proxy_ter, ter_sistema, bono_largo='Bono_Largo'):
    """proxy_ter: TER que ya llevan las series (para no cobrarlo dos veces)."""
    t = lambda P, real: {n: real[n] - proxy_ter.get(n, 0.0) for n in P}
    cp20 = {kk: v for kk, v in CP20.items()} if bono_largo == 'Bono_Largo' else CP7
    return {
        'Tu sistema actual':   (M.PESOS_REALES, SISTEMA | dict(ter=ter_sistema, no_traspasables=('Metales',))),
        'CP propia bonos 7a':  (CP7, BROWNE | dict(ter=t(CP7, TER_REAL), no_traspasables=('Oro',))),
        'CP propia bonos 20a': (CP20, BROWNE | dict(ter=t(CP20, TER_REAL), no_traspasables=('Oro', 'Bono_Largo'))),
        'Fondo MyInvestor CP': (CP20, BROWNE | dict(ter=t(CP20, {n: COSTE_FONDO for n in CP20}), no_traspasables=())),
    }

# ======================================================================
# PRUEBA A: EUR diario 2008-2026
# ======================================================================
f, cols, dd, mes = M.datos('EUR')
ipc = ipc_en(f); fa = np.array(f); N = len(f)
PROXY_D = {'RV_Desarrollada': .0009, 'Oro': .0040}                  # SPY, GLD
CARTERAS_A = carteras(PROXY_D, M.ter_extra(M.PESOS_REALES))
RETIRO = 40_000

print("=" * 100)
print(f"PRUEBA A: EUR diario {f[0]} a {f[-1]}. Ventanas de 10 anos: 5 aportando 4.000/mes + 5 retirando "
      f"{RETIRO/1000:.0f}k/ano (euros reales)")
print("=" * 100)
inicios = [i for i in range(N) if i == 0 or f[i].month != f[i-1].month]
res = {c: [] for c in CARTERAS_A}
for i0 in inicios:
    i1 = int(np.searchsorted(fa, f[i0].replace(year=f[i0].year + 10)))
    if i1 >= N: break
    i5 = int(np.searchsorted(fa, f[i0].replace(year=f[i0].year + 5)))
    for c, (P, kw) in CARTERAS_A.items():
        X = np.column_stack([cols[n][i0:i1+1] for n in P])
        r = SV.simular_vida(P, kw['bandas'], X, dd[i0:i1+1], mes[i0:i1+1], ipc[i0:i1+1], dca=M.DCA_MES,
                            retiro_anual_real=RETIRO, **{x: y for x, y in kw.items() if x != 'bandas'})
        V = r['V']; defl = ipc[i0:i1+1] / ipc[i0]
        res[c].append(dict(v5=V[i5-i0]/defl[i5-i0], v10=V[-1]/defl[-1],
                           caida=(V - np.maximum.accumulate(V)).min(), imp=r['impuestos'],
                           ops=r['ops']/10, ruina=r['ruina'] is not None))
g = lambda c, x: np.array([w[x] for w in res[c]])
print(f"{len(res['Tu sistema actual'])} ventanas (~1,9 independientes). Importes en euros REALES del inicio.\n")
print(f"{'':<22}{'A los 5 anos (jubilacion)':>27}{'A los 10 anos':>22}{'Peor caida EUR':>16}{'Impuestos':>11}{'Ops/a':>7}")
print(f"{'':<22}{'peor':>10}{'mediana':>9}{'mejor':>8}{'peor':>11}{'mediana':>9}{'':>16}{'mediana':>11}")
for c in CARTERAS_A:
    print(f"{c:<22}{k(g(c,'v5').min()):>10}{k(np.median(g(c,'v5'))):>9}{k(g(c,'v5').max()):>8}"
          f"{k(g(c,'v10').min()):>11}{k(np.median(g(c,'v10'))):>9}{k(g(c,'caida').min()):>16}"
          f"{k(np.median(g(c,'imp'))):>11}{np.median(g(c,'ops')):>7.1f}")
print("\n  % de ventanas en que la CP propia (bonos 7a) acaba con mas patrimonio que...")
for c in ['Tu sistema actual', 'CP propia bonos 20a', 'Fondo MyInvestor CP']:
    print(f"    {c:<22} {np.mean(g('CP propia bonos 7a','v10') > g(c,'v10')):4.0%}"
          f"   (diferencia mediana {k(np.median(g('CP propia bonos 7a','v10') - g(c,'v10')))})")

# ======================================================================
# PRUEBA B: marco/euro mensual 1972-2025, 5 + 25 anos, gasto sostenible
# ======================================================================
src = open(os.path.join(RAIZ, 'analisis_cp_largo.py'), encoding='utf-8').read()
ns = {'__file__': os.path.join(RAIZ, 'analisis_cp_largo.py')}
exec(src.split('# CARTERAS')[0], ns)                      # series EUR largas de la CP
import datos_largos as DL
fL, cL = DL.construir()                                    # USD 1972-2025 (todos los bloques)
nL = len(fL)                                               # hasta 2025-12
conv = np.concatenate([[1.0], np.cumprod(ns['conv'])])[:nL]
eur = {kk: np.concatenate([[1.0], np.cumprod(1 + v)])[:nL] for kk, v in ns['SERIES']['EUR 1972-2026 (mensual, marco/euro)'].items()}
colsB = {'RV_Desarrollada': eur['RV_Desarrollada'], 'Oro': eur['Oro'], 'Cash': eur['Cash'],
         'Bono_Largo': eur['Bono_Largo'], 'Bonos_MediaDur': eur['Bono_Largo'],      # solo hay Bund 10a
         'Bonos_Inflacion': eur['Cash']}                                            # no existian
for n_ in ['RV_Emergentes', 'Small_Caps', 'Value', 'Infraestructura', 'REIT', 'Commodities', 'Metales']:
    colsB[n_] = cL[n_] * conv                                                       # USD -> EUR
refB = colsB['RV_Desarrollada']
ddB = np.array([refB[t]/refB[max(0, t-12):t+1].max() - 1 for t in range(nL)])
ipcB = ipc_en(fL); mesB = np.ones(nL, bool)
CARTERAS_B = carteras({}, {n_: M.TER_FONDO[n_] for n_ in M.PESOS_REALES})
CARTERAS_B.pop('CP propia bonos 20a')                      # en EUR largo solo hay Bund 10a

print("\n" + "=" * 100)
print(f"PRUEBA B: marco/euro mensual {fL[1]} a {fL[-1]}. Ventanas de 30 anos: 5 aportando + 25 retirando")
print("  GASTO ANUAL MAXIMO SOSTENIBLE (euros reales del inicio) sin agotar la cartera en 25 anos")
print("  Bonos = Bund 10a (no hay euro 7a/20a desde 1972); emergentes = USA; bonos ligados = cash")
print("=" * 100)
L = 30*12; resB = {c: [] for c in CARTERAS_B}; ini = []
for i0 in range(0, nL - L, 3):
    ini.append(fL[i0])
    for c, (P, kw) in CARTERAS_B.items():
        X = np.column_stack([colsB[n_][i0:i0+L+1] for n_ in P])
        kw2 = {x: y for x, y in kw.items() if x != 'bandas'}
        gasto = SV.gasto_sostenible(P, kw['bandas'], X, ddB[i0:i0+L+1], mesB[i0:i0+L+1], ipcB[i0:i0+L+1],
                                    dca=M.DCA_MES, pasos_ano=12, **kw2)
        r = SV.simular_vida(P, kw['bandas'], X, ddB[i0:i0+L+1], mesB[i0:i0+L+1], ipcB[i0:i0+L+1],
                            dca=M.DCA_MES, pasos_ano=12, **kw2)
        V = r['V'] / (ipcB[i0:i0+L+1] / ipcB[i0])
        resB[c].append(dict(gasto=gasto, v5=V[60], caida=((r['V'] - np.maximum.accumulate(r['V']))
                                                          / np.maximum.accumulate(r['V'])).min()))
gB = lambda c, x: np.array([w[x] for w in resB[c]])
print(f"{len(ini)} ventanas (inicio {ini[0]} a {ini[-1]}, ~1,8 independientes)\n")
print(f"{'':<22}{'Gasto sostenible/ano':>32}{'Patrimonio real a los 5 anos':>32}")
print(f"{'':<22}{'peor':>10}{'p10':>8}{'mediana':>9}{'peor':>14}{'mediana':>10}")
for c in CARTERAS_B:
    print(f"{c:<22}{k(gB(c,'gasto').min()):>10}{k(np.percentile(gB(c,'gasto'),10)):>8}{k(np.median(gB(c,'gasto'))):>9}"
          f"{k(gB(c,'v5').min()):>14}{k(np.median(gB(c,'v5'))):>10}")
print("\n  % de ventanas en que la CP propia permite gastar mas que...")
for c in ['Tu sistema actual', 'Fondo MyInvestor CP']:
    print(f"    {c:<22} {np.mean(gB('CP propia bonos 7a','gasto') > gB(c,'gasto')):4.0%}"
          f"   (diferencia mediana {k(np.median(gB('CP propia bonos 7a','gasto') - gB(c,'gasto')))}/ano)")
print(f"\n  Gasto sostenible por decada de inicio (mediana, k EUR reales/ano):")
print(f"    {'':<10}" + "".join(f"{c[:20]:>22}" for c in CARTERAS_B))
for d0 in (1970, 1980, 1990):
    ii = [j for j, d in enumerate(ini) if d0 <= d.year < d0+10]
    if ii: print(f"    {d0}s     " + "".join(f"{k(np.median([resB[c][j]['gasto'] for j in ii])):>22}" for c in CARTERAS_B))

# ----------------------------------------------------------------------
# GRAFICO
# ----------------------------------------------------------------------
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
col = {'Tu sistema actual': '#2a6fdb', 'CP propia bonos 7a': '#e0812d', 'CP propia bonos 20a': '#f2b77d',
       'Fondo MyInvestor CP': '#8a8a8a'}
fig, ax = plt.subplots(1, 2, figsize=(13, 4.6))
ini_a = [f[i] for i in inicios][:len(res['Tu sistema actual'])]
for c in CARTERAS_A:
    ax[0].plot(ini_a, g(c, 'v10')/1000, color=col[c], lw=2 if c in ('Tu sistema actual', 'CP propia bonos 7a') else 1.2, label=c)
for c in CARTERAS_B:
    ax[1].plot(ini, gB(c, 'gasto')/1000, color=col[c], lw=2 if c != 'Fondo MyInvestor CP' else 1.2, label=c)
ax[0].set_title('A) Patrimonio real tras 5 anos aportando + 5 retirando 40k (k EUR)', loc='left', fontsize=10)
ax[1].set_title('B) Gasto anual sostenible 25 anos, 1972-2025 (k EUR reales)', loc='left', fontsize=10)
for a in ax:
    a.set_ylim(0, None); a.grid(alpha=0.25); a.spines[['top', 'right']].set_visible(False)
ax[0].legend(fontsize=8, frameon=False); ax[1].legend(fontsize=8, frameon=False)
fig.supxlabel('Fecha de inicio de la ventana')
fig.tight_layout(); fig.savefig(os.path.join(RAIZ, 'vida.png'), dpi=130)
print("\nGrafico guardado en vida.png")
