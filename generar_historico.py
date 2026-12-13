# -*- coding: utf-8 -*-
"""
Genera App/movil/src/lib/historico.ts: rentabilidades MENSUALES simples en EUR
de las cuatro patas de la proyeccion (modo "Repitiendo la historia"):

  RV   MSCI World Net Total Return en EUR (MSCI)
  ORO  GC=F hasta 2004-11-18, despues GLD; en EUR (BCE)
  RF   cupon cero a 20 anos rodado a diario (Bund 20a hasta 2004-09, despues curva BCE)
  CASH EONIA hasta 2019-09, despues EUR STR

Son exactamente las series de analisis_bateria_msci.py (las mismas con las que
se calcularon HIPOTESIS_DEFECTO de src/lib/analisis.ts). Sin costes ni impuestos.
Desde 2001-01 hasta el ultimo mes completo disponible.

Uso:  python generar_historico.py
"""
import contextlib, io, os
from datetime import date, timedelta
import numpy as np

RAIZ = os.path.dirname(os.path.abspath(__file__))
SALIDA = os.path.join(RAIZ, 'App', 'movil', 'src', 'lib', 'historico.ts')

# Bloque DATOS de analisis_bateria_msci.py (sin las carteras)
src = open(os.path.join(RAIZ, 'analisis_bateria_msci.py'), encoding='utf-8').read()
ns = {'__file__': os.path.join(RAIZ, 'analisis_bateria_msci.py')}
with contextlib.redirect_stdout(io.StringIO()):
    exec(src.split('# CARTERAS')[0].rsplit('# ----', 1)[0], ns)
F = ns['F']
SERIES = {'RV': ns['world'], 'ORO': ns['oro'], 'RF': ns['rf'], 'CASH': ns['cash']}


def ultimo_habil(a, m):
    d = date(a + (m == 12), m % 12 + 1, 1) - timedelta(days=1)
    while d.weekday() >= 5: d -= timedelta(days=1)
    return d


# Indice del ultimo dia de cada mes en el calendario F
fin = {}
for i, d in enumerate(F): fin[(d.year, d.month)] = i
meses = sorted(fin)
if F[-1] < ultimo_habil(F[-1].year, F[-1].month):      # el ultimo mes aun no ha terminado
    meses = meses[:-1]
assert (2000, 12) in fin, 'Hace falta el cierre de diciembre de 2000'
meses = [m for m in meses if m >= (2000, 12)]
idx = [fin[m] for m in meses]

rent = {k: [s[idx[j]] / s[idx[j - 1]] - 1 for j in range(1, len(idx))] for k, s in SERIES.items()}
desde = f'{meses[1][0]}-{meses[1][1]:02d}'; hasta = f'{meses[-1][0]}-{meses[-1][1]:02d}'
n = len(rent['RV'])


def fmt(x):
    return f'{float(f"{x:.4g}"):g}'


print(f'{desde} a {hasta}: {n} meses')
print(f"{'Pata':<6}{'Anualizada':>12}{'Volatilidad':>13}")
for k, r in rent.items():
    r = np.array(r)
    cagr = np.prod(1 + r) ** (12 / n) - 1; vol = r.std(ddof=1) * np.sqrt(12)
    print(f'{k:<6}{cagr:>12.2%}{vol:>13.2%}')

with open(SALIDA, 'w', encoding='utf-8', newline='\n') as f:
    f.write(f'// Generado por generar_historico.py (raiz del proyecto) el {date.today().isoformat()}. No editar a mano.\n')
    f.write('// Rentabilidades MENSUALES simples en EUR, con rentas reinvertidas, sin costes ni impuestos:\n')
    f.write('// RV = MSCI World NR EUR; ORO = GC=F/GLD en EUR; RF = cupon cero 20 anos euro; CASH = EONIA/EUR STR.\n')
    f.write('export type PataHistorico = \'RV\' | \'ORO\' | \'RF\' | \'CASH\';\n\n')
    f.write('export const HISTORICO_MENSUAL: Record<PataHistorico, number[]> & { desde: string; hasta: string } = {\n')
    f.write(f"  desde: '{desde}',\n  hasta: '{hasta}',\n")
    for k, r in rent.items():
        f.write(f'  {k}: [')
        for j in range(0, n, 12):
            f.write('\n    ' + ', '.join(fmt(x) for x in r[j:j + 12]) + ',')
        f.write('\n  ],\n')
    f.write('};\n')
print(f'Escrito {SALIDA}')
