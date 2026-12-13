# -*- coding: utf-8 -*-
"""
========================================================================
TU CONFIGURACION FINAL: Desarrollada 25 / Emergentes 5 / Metales 25 /
Renta fija 25 / Cash 20, con REBALANCEO ANUAL y TABLA DE DRAWDOWN
========================================================================
Reglas de tu configuracion:
  - Rebalanceo ANUAL: primer dia habil de cada ano, todo vuelve a objetivo
    (objetivo de cash segun la tabla de ese dia). Sin bandas entre medias.
  - Tabla de drawdown: al cruzar un escalon NUEVO (-5%, -10%... del MSCI World
    vs su maximo de 52 semanas) se pasan EN ESE MOMENTO 2 puntos de cash a
    DESARROLLADA por escalon. Al recuperar, nada hasta el rebalanceo anual.
  - Aportaciones al mas infraponderado; retiradas del mas sobreponderado.
  - Metales = oro/plata 5:2, NO traspasables (21% sobre plusvalia al vender).
Comparadas con: mismos pesos + anual sin tabla, mismos pesos + regla de
Browne (+-40% relativo, reset), y tu sistema actual.

A) EUR diario 2008-2026, bolsa desarrollada = MSCI ACWI (ver analisis_acwi.py),
   renta fija = deuda euro ~7a. 5 anos aportando 4.000/mes + 5 retirando 40k/ano.
B) marco/euro mensual 1972-2025 (bolsa = USA, renta fija = Bund 10a): 5 + 25
   anos; gasto anual que CONSERVA el capital real y renta con retirada del 3,5%.
========================================================================
"""
import os
import numpy as np
import motor as M
import simulador_vida as SV

RAIZ = os.path.dirname(os.path.abspath(__file__))
def k(x): return f"{x/1000:6.0f}k"
def pct(x): return f"{x*100:5.1f}%"

# --- utilidades comunes (IPC, series largas) de analisis_vida.py ---
src_v = open(os.path.join(RAIZ, 'analisis_vida.py'), encoding='utf-8').read()
nsV = {'__file__': os.path.join(RAIZ, 'analisis_vida.py')}
exec(src_v.split('# PRUEBA A: EUR diario')[0].rsplit('# ====', 1)[0], nsV)
ipc_en = nsV['ipc_en']

PESOS = {'RV_Desarrollada': 25, 'RV_Emergentes': 5, 'Metales': 25, 'Bonos_MediaDur': 25, 'Cash': 20}
def carteras(ter_cfg, ter_sis):
    base = dict(ter=ter_cfg, no_traspasables=('Metales',))
    return {
        'Tu config (anual+tabla)': (PESOS, base | dict(bandas=None, regla='anual', polvora='escalones_dev')),
        'Misma, anual sin tabla':  (PESOS, base | dict(bandas=None, regla='anual', polvora=None)),
        'Misma, regla Browne':     (PESOS, base | dict(bandas=0.40, regla='reset', polvora=None, banda_cash_reset=True)),
        'Tu sistema actual':       (M.PESOS_REALES, dict(bandas=M.BANDAS_REALES, regla='parcial', polvora='escalones',
                                                         ter=ter_sis, no_traspasables=('Metales',))),
    }
def correr(P, kw, X, dd, mes, ipc, anio, **extra):
    return SV.simular_vida(P, kw['bandas'], X, dd, mes, ipc, es_anio=anio, dca=M.DCA_MES,
                           **{a: b for a, b in kw.items() if a != 'bandas'}, **extra)

# ======================================================================
# A) EUR diario 2008-2026 con ACWI
# ======================================================================
src_a = open(os.path.join(RAIZ, 'analisis_acwi.py'), encoding='utf-8').read()
exec(src_a.split("src = open(")[0], {'__file__': os.path.join(RAIZ, 'analisis_acwi.py')})   # parchea RV en el motor
f, cols, dd, mes = M.datos('EUR'); ipc = ipc_en(f); fa = np.array(f); N = len(f)
anio = np.array([t > 0 and f[t].year != f[t-1].year for t in range(N)])
TER_A = {'RV_Desarrollada': .0012 - .0032, 'RV_Emergentes': .0020 - .0008, 'Metales': .0015 - .0043,
         'Bonos_MediaDur': .0012, 'Cash': .0010}
ter_sis = M.ter_extra(M.PESOS_REALES) | {'RV_Desarrollada': .0020 - .0032}
CA = carteras(TER_A, ter_sis)
res = {c: [] for c in CA}
for i0 in [i for i in range(N) if i == 0 or f[i].month != f[i-1].month]:
    i1 = int(np.searchsorted(fa, f[i0].replace(year=f[i0].year + 10)))
    if i1 >= N: break
    i5 = int(np.searchsorted(fa, f[i0].replace(year=f[i0].year + 5))) - i0
    sl = slice(i0, i1+1)
    for c, (P, kw) in CA.items():
        X = np.column_stack([cols[n][sl] for n in P])
        r = correr(P, kw, X, dd[sl], mes[sl], ipc[sl], anio[sl], retiro_anual_real=40_000)
        V, nav = r['V'], r['nav']; defl = ipc[sl] / ipc[i0]
        res[c].append(dict(v5=V[i5]/defl[i5], v10=V[-1]/defl[-1], caida=(V - np.maximum.accumulate(V)).min(),
                           mdd=(nav/np.maximum.accumulate(nav) - 1).min(), ops=r['ops']/10, imp=r['impuestos']))
g = lambda c, x: np.array([w[x] for w in res[c]])
print("=" * 104)
print(f"A) EUR diario 2008-2026 (bolsa = MSCI ACWI): 5 anos aportando 4.000/mes + 5 retirando 40k/ano. "
      f"{len(res['Tu sistema actual'])} ventanas (~1,9 indep.)")
print("=" * 104)
print(f"{'':<25}{'5a med.':>9}{'10a peor':>10}{'10a med.':>10}{'Peor caida EUR':>16}{'MaxDD peor':>12}"
      f"{'Ops/a':>7}{'Impuestos':>11}")
for c in CA:
    print(f"{c:<25}{k(np.median(g(c,'v5'))):>9}{k(g(c,'v10').min()):>10}{k(np.median(g(c,'v10'))):>10}"
          f"{k(g(c,'caida').min()):>16}{pct(g(c,'mdd').min()):>12}{np.median(g(c,'ops')):>7.1f}{k(np.median(g(c,'imp'))):>11}")
T = 'Tu config (anual+tabla)'
print(f"\n  '{T}' acaba con mas patrimonio que...")
for c in [x for x in CA if x != T]:
    print(f"    {c:<24} {np.mean(g(T,'v10') > g(c,'v10')):4.0%} de las ventanas"
          f"   (diferencia mediana {k(np.median(g(T,'v10') - g(c,'v10')))})")

# ======================================================================
# B) marco/euro mensual 1972-2025: vivir de las rentas
# ======================================================================
nsB = dict(nsV); nsB.update(M=M, SV=SV, np=np, os=os)
exec(src_v.split('# PRUEBA B:')[1].split("CARTERAS_B = ")[0].split('\n', 2)[2], nsB)
fL, colsB, ddB, ipcB, mesB, nL = (nsB[x] for x in ('fL', 'colsB', 'ddB', 'ipcB', 'mesB', 'nL'))
anioB = np.array([d.month == 1 for d in fL])
CB = carteras({'RV_Desarrollada': .0012, 'RV_Emergentes': .0020, 'Metales': .0015, 'Bonos_MediaDur': .0012,
               'Cash': .0010}, {n: M.TER_FONDO[n] for n in M.PESOS_REALES})
L = 360; resB = {c: [] for c in CB}; ini = []
for i0 in range(0, nL - L, 3):
    ini.append(fL[i0]); sl = slice(i0, i0+L+1)
    for c, (P, kw) in CB.items():
        X = np.column_stack([colsB[n][sl] for n in P])
        kw2 = {a: b for a, b in kw.items() if a != 'bandas'}
        args = (P, kw['bandas'], X, ddB[sl], mesB[sl], ipcB[sl])
        gp = SV.gasto_perpetuo(*args, dca=M.DCA_MES, pasos_ano=12, es_anio=anioB[sl], **kw2)
        r0 = SV.simular_vida(*args, dca=M.DCA_MES, pasos_ano=12, es_anio=anioB[sl], **kw2)
        cap = r0['V'][60] / (ipcB[i0+60] / ipcB[i0])
        rv = SV.simular_vida(*args, dca=M.DCA_MES, pasos_ano=12, es_anio=anioB[sl], retiro_pct=0.035, **kw2)
        an = (rv['retiros'] * 12)[: len(rv['retiros'])//12*12].reshape(-1, 12).mean(axis=1)
        nav = r0['nav']
        resB[c].append(dict(gp=gp, tasa=gp/cap, mdd=(nav/np.maximum.accumulate(nav) - 1).min(),
                            recorte=an.min()/an[0] - 1))
gB = lambda c, x: np.array([w[x] for w in resB[c]])
print("\n" + "=" * 104)
print(f"B) marco/euro 1972-2025: 5 aportando + 25 retirando. {len(ini)} ventanas (~1,8 indep.)")
print("=" * 104)
print(f"{'':<25}{'Gasto que conserva capital':>28}{'% capital jubil.':>18}{'MaxDD':>8}{'Recorte renta 3,5%':>20}")
print(f"{'':<25}{'peor':>10}{'p10':>8}{'mediana':>10}{'peor':>18}{'peor':>8}{'peor':>20}")
for c in CB:
    print(f"{c:<25}{k(gB(c,'gp').min()):>10}{k(np.percentile(gB(c,'gp'),10)):>8}{k(np.median(gB(c,'gp'))):>10}"
          f"{pct(gB(c,'tasa').min()):>18}{pct(gB(c,'mdd').min()):>8}{pct(gB(c,'recorte').min()):>20}")
print(f"\n  '{T}' permite gastar (conservando capital) mas que...")
for c in [x for x in CB if x != T]:
    print(f"    {c:<24} {np.mean(gB(T,'gp') > gB(c,'gp')):4.0%} de las ventanas"
          f"   (diferencia mediana {k(np.median(gB(T,'gp') - gB(c,'gp')))}/ano)")
