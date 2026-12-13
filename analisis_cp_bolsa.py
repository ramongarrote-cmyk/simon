# -*- coding: utf-8 -*-
"""
========================================================================
CP CON MAS BOLSA: 25/25/25/25 vs 30/25/25/20 vs 35/25/20/20 vs 40/20/20/20
(orden: bolsa / bonos euro ~7a / oro / cash)  frente a TU SISTEMA ACTUAL
========================================================================
Mismas pruebas, datos, costes e impuestos que analisis_vida.py:
  A) EUR diario 2008-2026: 5 anos aportando 4.000/mes + 5 retirando 40k/ano reales
  B) marco/euro mensual 1972-2025: 5 aportando + 25 retirando -> gasto sostenible
Regla de Browne escalada: rebalanceo total si algun activo se desvia mas de un
+-40% relativo de su peso (= 15-35% para un 25%).
========================================================================
"""
import os
import numpy as np
import motor as M
import simulador_vida as SV

RAIZ = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(RAIZ, 'analisis_vida.py'), encoding='utf-8').read()
ns = {'__file__': os.path.join(RAIZ, 'analisis_vida.py')}
exec(src.split('# PRUEBA A: EUR diario')[0].rsplit('# ====', 1)[0], ns)   # IPC, costes, definiciones
ipc_en, TER_REAL, BROWNE, SISTEMA = ns['ipc_en'], ns['TER_REAL'], ns['BROWNE'], ns['SISTEMA']
def pct(x): return f"{x*100:5.1f}%"
def k(x): return f"{x/1000:6.0f}k"

MEZCLAS = {'CP 25/25/25/25': (25, 25, 25, 25), 'CP 30/25/25/20': (30, 25, 25, 20),
           'CP 35/25/20/20': (35, 25, 20, 20), 'CP 40/20/20/20': (40, 20, 20, 20)}

def carteras(proxy_ter, ter_sistema):
    out = {'Tu sistema actual': (M.PESOS_REALES, SISTEMA | dict(ter=ter_sistema, no_traspasables=('Metales',)))}
    for nom, (rv, bo, oro, ca) in MEZCLAS.items():
        P = {'RV_Desarrollada': rv, 'Bonos_MediaDur': bo, 'Oro': oro, 'Cash': ca}
        ter = {n: TER_REAL[n] - proxy_ter.get(n, 0.0) for n in P}
        out[nom] = (P, BROWNE | dict(ter=ter, no_traspasables=('Oro',)))
    return out

def correr(P, kw, X, dd, mes, ipc, **extra):
    return SV.simular_vida(P, kw['bandas'], X, dd, mes, ipc, dca=M.DCA_MES,
                           **{a: b for a, b in kw.items() if a != 'bandas'}, **extra)

# ======================================================================
# A) EUR diario 2008-2026
# ======================================================================
f, cols, dd, mes = M.datos('EUR'); ipc = ipc_en(f); fa = np.array(f); N = len(f)
CA = carteras({'RV_Desarrollada': .0009, 'Oro': .0040}, M.ter_extra(M.PESOS_REALES))
res = {c: [] for c in CA}
for i0 in [i for i in range(N) if i == 0 or f[i].month != f[i-1].month]:
    i1 = int(np.searchsorted(fa, f[i0].replace(year=f[i0].year + 10)))
    if i1 >= N: break
    i5 = int(np.searchsorted(fa, f[i0].replace(year=f[i0].year + 5))) - i0
    for c, (P, kw) in CA.items():
        X = np.column_stack([cols[n][i0:i1+1] for n in P])
        r = correr(P, kw, X, dd[i0:i1+1], mes[i0:i1+1], ipc[i0:i1+1], retiro_anual_real=40_000)
        V, nav = r['V'], r['nav']; defl = ipc[i0:i1+1] / ipc[i0]
        res[c].append(dict(v5=V[i5]/defl[i5], v10=V[-1]/defl[-1], caida=(V - np.maximum.accumulate(V)).min(),
                           mdd=(nav/np.maximum.accumulate(nav) - 1).min()))
g = lambda c, x: np.array([w[x] for w in res[c]])
print("=" * 98)
print(f"A) EUR diario 2008-2026: 5 anos aportando 4.000/mes + 5 retirando 40k/ano. {len(res['CP 25/25/25/25'])} ventanas (~1,9 indep.)")
print("=" * 98)
print(f"{'':<20}{'5 anos med.':>12}{'10 anos peor':>14}{'mediana':>9}{'Peor caida EUR':>16}{'MaxDD peor':>12}{'Gana al sistema':>17}")
for c in CA:
    gana = '' if c == 'Tu sistema actual' else f"{np.mean(g(c,'v10') > g('Tu sistema actual','v10')):5.0%}"
    print(f"{c:<20}{k(np.median(g(c,'v5'))):>12}{k(g(c,'v10').min()):>14}{k(np.median(g(c,'v10'))):>9}"
          f"{k(g(c,'caida').min()):>16}{pct(g(c,'mdd').min()):>12}{gana:>17}")

# ======================================================================
# B) marco/euro mensual 1972-2025: gasto sostenible 25 anos
# ======================================================================
srcB = src.split('# PRUEBA B:')[1].split("CARTERAS_B = ")[0]          # construye colsB, ddB, ipcB...
nsB = dict(ns); nsB.update(M=M, SV=SV, np=np, os=os, RAIZ=RAIZ)
exec(srcB.split('\n', 2)[2], nsB)
fL, colsB, ddB, ipcB, mesB, nL = (nsB[x] for x in ('fL', 'colsB', 'ddB', 'ipcB', 'mesB', 'nL'))
CB = carteras({}, {n: M.TER_FONDO[n] for n in M.PESOS_REALES})
L = 360; resB = {c: [] for c in CB}; ini = []
for i0 in range(0, nL - L, 3):
    ini.append(fL[i0])
    for c, (P, kw) in CB.items():
        X = np.column_stack([colsB[n][i0:i0+L+1] for n in P]); sl = slice(i0, i0+L+1)
        kw2 = {a: b for a, b in kw.items() if a != 'bandas'}
        gasto = SV.gasto_sostenible(P, kw['bandas'], X, ddB[sl], mesB[sl], ipcB[sl], dca=M.DCA_MES, pasos_ano=12, **kw2)
        r = SV.simular_vida(P, kw['bandas'], X, ddB[sl], mesB[sl], ipcB[sl], dca=M.DCA_MES, pasos_ano=12, **kw2)
        nav = r['nav']
        resB[c].append(dict(gasto=gasto, mdd=(nav/np.maximum.accumulate(nav) - 1).min()))
gB = lambda c, x: np.array([w[x] for w in resB[c]])
print("\n" + "=" * 98)
print(f"B) marco/euro 1972-2025: 5 aportando + 25 retirando. {len(ini)} ventanas (~1,8 indep.)")
print("   Gasto anual maximo sostenible (k EUR reales) y caida maxima de la cartera (sin efecto de flujos)")
print("=" * 98)
print(f"{'':<20}{'Gasto peor':>11}{'p10':>8}{'mediana':>9}{'MaxDD peor':>12}{'MaxDD mediana':>15}{'Gana al sistema':>17}")
for c in CB:
    gana = '' if c == 'Tu sistema actual' else f"{np.mean(gB(c,'gasto') > gB('Tu sistema actual','gasto')):5.0%}"
    print(f"{c:<20}{k(gB(c,'gasto').min()):>11}{k(np.percentile(gB(c,'gasto'),10)):>8}{k(np.median(gB(c,'gasto'))):>9}"
          f"{pct(gB(c,'mdd').min()):>12}{pct(np.median(gB(c,'mdd'))):>15}{gana:>17}")
print(f"\n  Gasto sostenible mediano por decada de inicio (k EUR reales/ano):")
print(f"    {'':<8}" + "".join(f"{c[:17]:>19}" for c in CB))
for d0 in (1970, 1980, 1990):
    ii = [j for j, d in enumerate(ini) if d0 <= d.year < d0+10]
    print(f"    {d0}s   " + "".join(f"{k(np.median([resB[c][j]['gasto'] for j in ii])):>19}" for c in CB))

# grafico: frontera gasto vs caida
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
fig, ax = plt.subplots(1, 2, figsize=(12.5, 4.6))
for c in CB:
    col = '#2a6fdb' if c == 'Tu sistema actual' else '#e0812d'
    ax[0].scatter(-g(c, 'caida').min()/1000, np.median(g(c, 'v10'))/1000, s=60, color=col)
    ax[0].annotate(c.replace('CP ', ''), (-g(c, 'caida').min()/1000, np.median(g(c, 'v10'))/1000),
                   textcoords='offset points', xytext=(6, 4), fontsize=8)
    ax[1].scatter(-gB(c, 'mdd').min()*100, np.median(gB(c, 'gasto'))/1000, s=60, color=col)
    ax[1].annotate(c.replace('CP ', ''), (-gB(c, 'mdd').min()*100, np.median(gB(c, 'gasto'))/1000),
                   textcoords='offset points', xytext=(6, 4), fontsize=8)
ax[0].set_xlabel('Peor caida desde maximo (k EUR)'); ax[0].set_ylabel('Patrimonio real mediano a 10 anos (k EUR)')
ax[0].set_title('A) EUR 2008-2026', loc='left', fontsize=10)
ax[1].set_xlabel('Peor caida maxima de la cartera (%)'); ax[1].set_ylabel('Gasto sostenible mediano (k EUR/ano)')
ax[1].set_title('B) marco/euro 1972-2025, 25 anos de retiradas', loc='left', fontsize=10)
for a in ax:
    a.set_xlim(0, None); a.set_ylim(0, None); a.grid(alpha=0.25); a.spines[['top', 'right']].set_visible(False)
fig.tight_layout(); fig.savefig(os.path.join(RAIZ, 'cp_bolsa.png'), dpi=130)
print("\nGrafico guardado en cp_bolsa.png")
