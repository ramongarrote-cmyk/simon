# -*- coding: utf-8 -*-
"""
Grafico A rediseñado: 400.000 EUR invertidos el 31-12-2000, sin flujos.
Un panel por cartera (misma escala); en cada uno solo dos lineas:
gris = sin tabla, azul = con tabla. La zona entre ambas se sombrea
(azul si la tabla va por delante, naranja si va por detras).
Datos a fin de mes para que las lineas no se emborronen.
"""
import os
import numpy as np

RAIZ = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(RAIZ, 'analisis_bateria_msci.py'), encoding='utf-8').read()
ns = {'__file__': os.path.join(RAIZ, 'analisis_bateria_msci.py')}
exec(src.split('# 1) ESTRATEGIA PURA')[0].rsplit('# ----', 1)[0], ns)
F, n, CART, correr = ns['F'], ns['n'], ns['CART'], ns['correr']

A = {c: correr(c, v0=400_000.0)['V'] for c in CART}
fin_mes = [i for i in range(n) if i == n-1 or F[i+1].month != F[i].month]
fm = [F[i] for i in fin_mes]

import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
import matplotlib.dates as mdates
AZUL, GRIS, TXT, TXT2, REJ = '#2a78d6', '#8a8986', '#0b0b0b', '#52514e', '#e9e8e4'
POS, NEG = '#cfe0f6', '#fbd8c8'                       # tintes: tabla por delante / por detras
TITULOS = {'1.': '1. MSCI World · 25/25/25/25', '2.': '2. MSCI World · 30/25/25/20',
           '3.': '3. MSCI ACWI · 25/25/25/25', '4.': '4. MSCI ACWI · 30/25/25/20'}
fig, axs = plt.subplots(2, 2, figsize=(13, 8.5), sharex=True, sharey=True)
for ax, p in zip(axs.flat, TITULOS):
    sin = A[f"{[c for c in CART if c.startswith(p)][0]}"][fin_mes] / 1000
    con = A[[c for c in CART if c.startswith(p) and 'CON' in c][0]][fin_mes] / 1000
    ax.fill_between(fm, sin, con, where=con >= sin, color=POS, lw=0, interpolate=True)
    ax.fill_between(fm, sin, con, where=con < sin, color=NEG, lw=0, interpolate=True)
    ax.plot(fm, sin, color=GRIS, lw=1.4, label='sin tabla')
    ax.plot(fm, con, color=AZUL, lw=1.4, label='con tabla')
    for y, col, dy in ((con[-1], AZUL, 6), (sin[-1], GRIS, -14)):           # valor final, a la derecha
        ax.annotate(f"{y:,.0f}k".replace(',', '.'), (fm[-1], y), xytext=(4, dy), textcoords='offset points',
                    fontsize=9, color=TXT, va='center')
    i08 = max(i for i, d in enumerate(fm) if d.year == 2008)
    ax.annotate(f"2008: {con[i08]-sin[i08]:+.0f}k", (fm[i08], min(con[i08], sin[i08])), xytext=(0, -22),
                textcoords='offset points', fontsize=8.5, color=TXT2, ha='center')
    ax.set_title(TITULOS[p], loc='left', fontsize=11, color=TXT)
    ax.set_ylim(0, 2400); ax.grid(color=REJ, lw=0.8); ax.set_axisbelow(True)
    ax.spines[['top', 'right']].set_visible(False); ax.spines[['left', 'bottom']].set_color('#b5b4ae')
    ax.tick_params(colors=TXT2, labelsize=9)
    ax.xaxis.set_major_locator(mdates.YearLocator(5)); ax.xaxis.set_major_formatter(mdates.DateFormatter('%Y'))
    ax.set_xlim(fm[0], fm[-1].replace(year=fm[-1].year + 2))
for ax in axs[:, 0]: ax.set_ylabel('miles de €', color=TXT2, fontsize=9)
h = [plt.Line2D([], [], color=GRIS, lw=1.6), plt.Line2D([], [], color=AZUL, lw=1.6),
     plt.Rectangle((0, 0), 1, 1, color=POS), plt.Rectangle((0, 0), 1, 1, color=NEG)]
fig.legend(h, ['sin tabla de drawdown', 'con tabla de drawdown', 'la tabla va por delante', 'la tabla va por detrás'],
           ncol=4, frameon=False, fontsize=9.5, loc='upper center', bbox_to_anchor=(0.5, 0.955), labelcolor=TXT)
fig.suptitle('400.000 € invertidos el 31-12-2000, sin aportaciones ni retiradas', x=0.01, y=0.995, ha='left',
             fontsize=13, color=TXT)
fig.text(0.01, 0.005, 'Índices MSCI netos en EUR, valores a fin de mes; rebalanceo anual; costes e impuestos de '
         'rebalanceo incluidos. Misma escala en los cuatro paneles.', fontsize=8.5, color=TXT2)
fig.tight_layout(rect=(0, 0.02, 1, 0.93))
fig.savefig(os.path.join(RAIZ, 'evolucion_escenarios_A.png'), dpi=140)
print("Guardado evolucion_escenarios_A.png")
