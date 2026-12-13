# -*- coding: utf-8 -*-
"""
CP 30/25/25/20 (RV/Oro/RF/Cash) vista por un inversor en EUR, diario 1972-2026:
  Europea  : bonos Bund 10a y cash aleman 3m, en marco/euro (riesgo de divisa solo en bolsa y oro)
  Americana: bonos Tesoro 20a y letras USA, en dolares SIN cubrir, convertidos a marco/euro
Bolsa USA y oro iguales en ambas. Rebalanceo anual, sin polvora, sin costes ni impuestos.
OJO: distinta duracion de bonos (10a frente a 20a), y FX marco/dolar mensual interpolado hasta 1998.
"""
import os
from datetime import date
import numpy as np
import simulador_vida as SV
RAIZ = os.path.dirname(os.path.abspath(__file__))
ns = {'__file__': os.path.join(RAIZ, 'analisis_cp_diario.py')}
exec(open(ns['__file__'], encoding='utf-8').read().split('# CARTERAS')[0], ns)
F, n, conv = ns['F'], ns['n'], ns['conv']
E = ns['SERIES']['EUR diario 1972-2026 (marco/euro)']; U = ns['SERIES']['USD diario 1972-2026']
base = {'RV_Desarrollada': E['RV_Desarrollada'], 'Oro': E['Oro']}
EU = base | {'Bono_Largo': E['Bono_Largo'], 'Cash': E['Cash']}
US = base | {'Bono_Largo': U['Bono_Largo']*conv, 'Cash': U['Cash']*conv}
ref = base['RV_Desarrollada']; dd = np.array([ref[t]/ref[max(0, t-252):t+1].max()-1 for t in range(n)])
anio = np.array([t > 0 and F[t].year != F[t-1].year for t in range(n)])
P = {'RV_Desarrollada': 30, 'Oro': 25, 'Bono_Largo': 25, 'Cash': 20}
def corre(c, i0, i1):
    sl = slice(i0, i1+1); X = np.column_stack([c[k][sl]/c[k][i0] for k in P])
    return SV.simular_vida(P, None, X, dd[sl], np.zeros(i1-i0+1, bool), np.ones(i1-i0+1), regla='anual',
                           polvora=None, es_anio=anio[sl], v0=100_000.0)['V']
Fa = np.array(F); ix = lambda d: min(int(np.searchsorted(Fa, d)), n-1)
c0 = E['Cash']
for nom, a, b in [('1972-2026', F[0], F[-1]), ('1972-1984 dolar fuerte al final', date(1972,1,3), date(1985,2,28)),
                  ('1985-2001', date(1985,3,1), date(2001,12,31)), ('2002-2007 dolar debil', date(2002,1,2), date(2007,12,31)),
                  ('2008-2026', date(2008,1,2), F[-1])]:
    i, j = ix(a), ix(b); y = (F[j]-F[i]).days/365.25; print(nom)
    for lab, c in (('Europea', EU), ('Americana', US)):
        V = corre(c, i, j); r = V[1:]/V[:-1]-1; rc = c0[i+1:j+1]/c0[i:j]-1; v = r.std()*252**.5
        an = {F[i].year: V[0]}
        for d, x in zip(F[i:j+1], V): an[d.year] = x
        ys = sorted(an)
        print(f"  {lab:<10} CAGR {(V[-1]/V[0])**(1/y)-1:6.2%}  vol {v:5.1%}  Sharpe {(r-rc).mean()*252/v:5.2f}  MaxDD {(V/np.maximum.accumulate(V)-1).min():6.1%}  peor ano {min(an[q]/an[q-1]-1 for q in ys[1:]):6.1%}")
s = U['Cash']*conv
print("\nPata cash sola (en EUR): vol anual letras USA", f"{np.diff(np.log(s[::5])).std()*52**.5:.1%}", "| cash aleman", f"{np.diff(np.log(E['Cash'][::5])).std()*52**.5:.1%}")
print("Peor caida de la pata cash USA en EUR:", f"{(s/np.maximum.accumulate(s)-1).min():.1%}")
