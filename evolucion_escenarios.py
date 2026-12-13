# -*- coding: utf-8 -*-
"""
Evolucion del patrimonio de los 8 escenarios de analisis_bateria_msci.py
(indices MSCI reales en EUR, diario, 31-12-2000 a hoy).

  A) 400.000 EUR invertidos el 31-12-2000, sin aportaciones ni retiradas
  B) Caida desde maximo de A
  C) Tus numeros si hubieras empezado en 2001: 400.000 EUR + 4.000 EUR/mes
     durante 5 anos; despues se retira cada ano el 3,5% del patrimonio
     (vivir de las rentas sin agotar el capital)
Salida: evolucion_escenarios.png y tabla de valores a fin de ano.
"""
import os
import numpy as np

RAIZ = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(RAIZ, 'analisis_bateria_msci.py'), encoding='utf-8').read()
ns = {'__file__': os.path.join(RAIZ, 'analisis_bateria_msci.py')}
exec(src.split('# 1) ESTRATEGIA PURA')[0].rsplit('# ----', 1)[0], ns)
F, n, CART, correr = ns['F'], ns['n'], ns['CART'], ns['correr']

A, C = {}, {}
for c in CART:
    A[c] = correr(c, v0=400_000.0)['V']
    C[c] = correr(c, v0=400_000.0, dca=4000.0, meses_dca=60, retiro_pct=0.035)['V']

# ----------------------------------------------------------------------
# Tabla a fin de ano
# ----------------------------------------------------------------------
anos = [2002, 2005, 2008, 2009, 2012, 2015, 2018, 2020, 2022, 2025]
idx = {a: max(i for i, d in enumerate(F) if d.year == a) for a in anos}
idx['hoy'] = n - 1
def tabla(D, titulo):
    print(titulo)
    print(f"{'':<32}" + "".join(f"{str(a):>8}" for a in idx))
    for c in D:
        print(f"{c:<32}" + "".join(f"{D[c][i]/1000:7.0f}k" for i in idx.values()))
        if 'CON' in c: print()
tabla(A, "A) 400.000 EUR invertidos el 31-12-2000, sin flujos (valor a fin de ano)")
tabla(C, "C) 400.000 EUR + 4.000/mes x 5 anos, despues retirando el 3,5% anual (valor a fin de ano)")
print("Retirado en C (2006-hoy, total EUR):")
for c in CART:
    r = correr(c, v0=400_000.0, dca=4000.0, meses_dca=60, retiro_pct=0.035)
    print(f"  {c:<32}{r['retiros'].sum()/1000:7.0f}k  (ultimo ano: {r['retiros'][-12:].sum()/1000:.0f}k)")

# ----------------------------------------------------------------------
# Grafico (paleta categorica de referencia, orden fijo; linea continua = CON tabla,
# discontinua = sin tabla)
# ----------------------------------------------------------------------
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
COL = {'1.': '#2a78d6', '2.': '#eb6834', '3.': '#1baf7a', '4.': '#eda100'}
TXT, TXT2, GRID = '#0b0b0b', '#52514e', '#e4e3df'
fig, ax = plt.subplots(3, 1, figsize=(12, 13), sharex=True, gridspec_kw={'height_ratios': [3, 1.4, 3]})
for c in CART:
    col = COL[c[:2]]; ls = '-' if 'CON' in c else (0, (4, 2.5))
    ax[0].plot(F, A[c]/1000, color=col, lw=1.8, ls=ls, label=c)
    ax[1].plot(F, (A[c]/np.maximum.accumulate(A[c]) - 1)*100, color=col, lw=1.3, ls=ls)
    ax[2].plot(F, C[c]/1000, color=col, lw=1.8, ls=ls)
ax[0].set_title('A) 400.000 € invertidos el 31-12-2000, sin aportaciones ni retiradas (miles de €)',
                loc='left', fontsize=11, color=TXT)
ax[1].set_title('B) Caída desde máximo de A (%)', loc='left', fontsize=11, color=TXT)
ax[2].set_title('C) Empezando en 2001: 400.000 € + 4.000 €/mes 5 años, después retirando el 3,5% anual (miles de €)',
                loc='left', fontsize=11, color=TXT)
ax[2].axvspan(F[0], F[min(i for i, d in enumerate(F) if d.year == 2006)], color='#f2f1ec', zorder=0)
ax[2].text(F[40], 30, 'aportando', fontsize=9, color=TXT2)
ax[2].text(F[1400], 30, 'retirando el 3,5% anual', fontsize=9, color=TXT2)
ax[0].set_ylim(0, None); ax[2].set_ylim(0, None)
for a in ax:
    a.grid(color=GRID, lw=0.8); a.spines[['top', 'right']].set_visible(False)
    a.spines[['left', 'bottom']].set_color('#b5b4ae'); a.tick_params(colors=TXT2, labelsize=9)
ax[0].legend(ncol=2, fontsize=9, frameon=False, loc='upper left', labelcolor=TXT)
fig.text(0.01, 0.005, 'Línea continua = con tabla de drawdown; discontinua = sin tabla. RVD = MSCI World, '
         'RVDE = MSCI ACWI. Índices MSCI netos en EUR; costes e impuestos de rebalanceo incluidos.',
         fontsize=8.5, color=TXT2)
fig.tight_layout(rect=(0, 0.015, 1, 1)); fig.savefig(os.path.join(RAIZ, 'evolucion_escenarios.png'), dpi=130)
print("\nGrafico guardado en evolucion_escenarios.png")
