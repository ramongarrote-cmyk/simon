# -*- coding: utf-8 -*-
"""
========================================================================
VIVIR DE LAS RENTAS SIN CONSUMIR EL CAPITAL
========================================================================
marco/euro mensual 1972-2025; ventanas de 30 anos = 5 aportando
(408k + 4.000/mes reales) + 25 retirando. Dos reglas de retirada:

 1) FIJA en euros reales: maximo gasto anual tal que, al cabo de 25 anos,
    el patrimonio real sea >= al que habia el dia de la jubilacion
    (capital conservado). Se da en EUR y como % del capital al jubilarse.
 2) VARIABLE: cada ano se retira el 3,5% del patrimonio que haya. Nunca se
    agota; lo que se mide es cuanto oscila la renta (en euros reales).

Mismos datos, costes, impuestos y limitaciones que analisis_vida.py.
========================================================================
"""
import os
import numpy as np
import motor as M
import simulador_vida as SV

RAIZ = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(RAIZ, 'analisis_cp_bolsa.py'), encoding='utf-8').read()
ns = {'__file__': os.path.join(RAIZ, 'analisis_cp_bolsa.py')}
exec(src.split('# A) EUR diario 2008-2026\n# ====')[0].rsplit('# ====', 1)[0], ns)   # carteras()
src_v = open(os.path.join(RAIZ, 'analisis_vida.py'), encoding='utf-8').read()
nsB = {'__file__': os.path.join(RAIZ, 'analisis_vida.py')}
exec(src_v.split('# PRUEBA A: EUR diario')[0].rsplit('# ====', 1)[0], nsB)
nsB.update(M=M, SV=SV, np=np, os=os)
exec(src_v.split('# PRUEBA B:')[1].split("CARTERAS_B = ")[0].split('\n', 2)[2], nsB)
fL, colsB, ddB, ipcB, mesB, nL = (nsB[x] for x in ('fL', 'colsB', 'ddB', 'ipcB', 'mesB', 'nL'))
CB = ns['carteras']({}, {n: M.TER_FONDO[n] for n in M.PESOS_REALES})
def k(x): return f"{x/1000:5.0f}k"
def pct(x): return f"{x*100:5.1f}%"
PCT = 0.035

L = 360; res = {c: [] for c in CB}; ini = []
for i0 in range(0, nL - L, 3):
    ini.append(fL[i0]); sl = slice(i0, i0+L+1)
    for c, (P, kw) in CB.items():
        X = np.column_stack([colsB[n][sl] for n in P]); kw2 = {a: b for a, b in kw.items() if a != 'bandas'}
        args = (P, kw['bandas'], X, ddB[sl], mesB[sl], ipcB[sl])
        g = SV.gasto_perpetuo(*args, dca=M.DCA_MES, pasos_ano=12, **kw2)
        base = SV.simular_vida(*args, dca=M.DCA_MES, pasos_ano=12, **kw2)
        cap_jub = base['V'][60] / (ipcB[i0+60] / ipcB[i0])
        rv = SV.simular_vida(*args, dca=M.DCA_MES, pasos_ano=12, retiro_pct=PCT, **kw2)
        renta = rv['retiros'] * 12                                     # renta anualizada, EUR reales
        anual = renta[: len(renta)//12*12].reshape(-1, 12).mean(axis=1)
        final = rv['V'][-1] / (ipcB[i0+L] / ipcB[i0])
        res[c].append(dict(g=g, tasa=g/cap_jub, cap=cap_jub, r_ini=anual[0], r_min=anual.min(),
                           r_med=np.median(anual), recorte=anual.min()/anual[0] - 1,
                           anos_recorte=np.sum(anual < 0.85*anual[0]), final_ratio=final/cap_jub))
G = lambda c, x: np.array([w[x] for w in res[c]])

print("=" * 100)
print(f"VIVIR DE LAS RENTAS: marco/euro 1972-2025, {len(ini)} ventanas (inicio {ini[0]} a {ini[-1]}, ~1,8 independientes)")
print("=" * 100)
print("\n1) RETIRADA FIJA en euros reales que CONSERVA el capital real tras 25 anos")
print(f"{'':<20}{'Gasto anual peor':>17}{'p10':>8}{'mediana':>9}{'  % del capital al jubilarse (peor / mediana)':>46}")
for c in CB:
    print(f"{c:<20}{k(G(c,'g').min()):>17}{k(np.percentile(G(c,'g'),10)):>8}{k(np.median(G(c,'g'))):>9}"
          f"{pct(G(c,'tasa').min()):>25} / {pct(np.median(G(c,'tasa')))}")

print(f"\n2) RETIRADA VARIABLE del {PCT*100:.1f}% anual del patrimonio (nunca se agota). Renta en euros reales:")
print(f"{'':<20}{'Renta 1er ano':>14}{'Renta minima':>14}{'Mayor recorte':>15}{'Anos con renta':>16}{'Capital final /':>17}")
print(f"{'':<20}{'(mediana)':>14}{'(peor ventana)':>14}{'vs 1er ano':>15}{'<85% (mediana)':>16}{'jubilacion (med)':>17}")
for c in CB:
    print(f"{c:<20}{k(np.median(G(c,'r_ini'))):>14}{k(G(c,'r_min').min()):>14}{pct(G(c,'recorte').min()):>15}"
          f"{np.median(G(c,'anos_recorte')):>16.0f}{np.median(G(c,'final_ratio')):>16.2f}x")

print("\nLecturas: 'peor' = la peor de las ventanas historicas. Capital final / jubilacion > 1 = el")
print("patrimonio real crecio pese a las retiradas.")
