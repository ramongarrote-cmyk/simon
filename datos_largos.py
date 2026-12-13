# -*- coding: utf-8 -*-
"""
========================================================================
SERIES LARGAS MENSUALES (USD, rentabilidad total) 1972 -> 2025
========================================================================
Para probar el sistema FUERA DE MUESTRA (1972-2007: estanflacion de los 70,
desinflacion 80-90, burbuja .com, boom de materias primas 2000-07).

Fuentes (carpeta datos_largos/):
  Kenneth French Data Library : mercado USA, RF (letras), small (Lo 30 por
                                tamano), value (Hi 30 por B/M), utilities
  FRED                        : rentabilidad Tesoro 7a, 20a (30a tapa el hueco 87-93)
  FTSE Nareit                 : Equity REITs, rentabilidad total
  Banco Mundial (Pink Sheet)  : oro, plata, indice total de materias primas

PROXYS Y LIMITACIONES (leer antes de creerse nada):
  - RV desarrollada = mercado USA (no hay MSCI World mensual gratuito antes de 1997)
  - Emergentes      = NO HAY DATOS antes de 1988/1997 -> se usa mercado USA
  - Infraestructura = utilities USA (lo mas parecido con historico)
  - Commodities     = indice SPOT del Banco Mundial + letras (colateral); SIN
                      roll yield -> frágil, sobre todo en los 70 y en 2005-07
  - Bonos inflacion = NO EXISTIAN antes de 1997 -> se usan letras (RF)
  - Bonos           = bono sintetico a la par desde el tipo de FRED
  - Oro: la propiedad privada en EEUU se legalizo en 1975; precio de mercado
    libre desde 1971-73. Gran parte del "milagro" de la CP en los 70 es el oro.
========================================================================
"""
import csv, os
from datetime import date
import numpy as np
import pandas as pd

DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'datos_largos')

def _french(fichero, seccion, columna):
    """Lee la tabla mensual 'seccion' de un CSV de French; devuelve {YYYYMM: rent. decimal}."""
    lineas = open(os.path.join(DIR, fichero), encoding='latin-1').read().splitlines()
    k = 0
    if seccion:
        k = next(i for i, l in enumerate(lineas) if seccion in l) + 1
    else:
        k = next(i for i, l in enumerate(lineas) if l.strip().startswith(','))
    cab = [c.strip() for c in lineas[k].split(',')]
    j = cab.index(columna); out = {}
    for l in lineas[k+1:]:
        p = [c.strip() for c in l.split(',')]
        if len(p) < 2 or not p[0].isdigit() or len(p[0]) != 6: break
        v = float(p[j]);  out[p[0]] = np.nan if v <= -99 else v / 100
    return out

def _bono_par(yld_pct, T):
    """Bono a la par de vencimiento T comprado cada mes y vendido al siguiente."""
    y = yld_pct / 100; r = np.full(len(y), np.nan)
    for t in range(1, len(y)):
        c, y1, n = y[t-1] / 2, y[t] / 2, int(round((T - 1/12) * 2))
        precio = c * (1 - (1+y1)**-n) / y1 + (1+y1)**-n if y1 > 0 else 1.0
        r[t] = precio - 1 + y[t-1] / 12      # cambio de precio + devengo del cupon
    return r

def construir(inicio='1972-01', fin='2025-12'):
    meses = pd.period_range(inicio, fin, freq='M')
    clave = [f"{m.year}{m.month:02d}" for m in meses]
    S = {}
    ff = _french('F-F_Research_Data_Factors.csv', None, 'Mkt-RF')
    rf = _french('F-F_Research_Data_Factors.csv', None, 'RF')
    S['Cash'] = np.array([rf[k] for k in clave])
    S['RV_Desarrollada'] = np.array([ff[k] + rf[k] for k in clave])
    S['RV_Emergentes'] = S['RV_Desarrollada'].copy()                         # sin datos
    sm = _french('Portfolios_Formed_on_ME.csv', 'Average Value Weight Returns -- Monthly', 'Lo 30')
    va = _french('Portfolios_Formed_on_BE-ME.csv', 'Value Weight Returns -- Monthly', 'Hi 30')
    ut = _french('12_Industry_Portfolios.csv', 'Average Value Weighted Returns -- Monthly', 'Utils')
    S['Small_Caps'] = np.array([sm[k] for k in clave])
    S['Value'] = np.array([va[k] for k in clave])
    S['Infraestructura'] = np.array([ut[k] for k in clave])
    # REIT
    v = pd.read_excel(os.path.join(DIR, 'nareit.xls'), sheet_name='Index Data', header=None)
    reit = {f"{d.year}{d.month:02d}": x for d, x in zip(pd.to_datetime(v[0], errors='coerce'), v[29])
            if pd.notna(d) and pd.notna(x)}
    S['REIT'] = np.array([reit[k] / 100 for k in clave])
    # Banco Mundial
    w = pd.read_excel(os.path.join(DIR, 'cmo.xlsx'), sheet_name='Monthly Prices', header=None)
    wi = pd.read_excel(os.path.join(DIR, 'cmo.xlsx'), sheet_name='Monthly Indices', header=None)
    def wb(df, col):
        d = {str(a).replace('M', ''): b for a, b in zip(df[0], df[col]) if isinstance(a, str) and 'M' in a[4:5]}
        prev = [f"{(m-1).year}{(m-1).month:02d}" for m in meses]
        return np.array([float(d[k]) / float(d[p]) - 1 for k, p in zip(clave, prev)])
    oro, plata = wb(w, 69), wb(w, 71)
    S['Metales'] = 5/7*oro + 2/7*plata
    S['Oro'] = oro
    S['Commodities'] = wb(wi, 1) + S['Cash']          # spot + colateral (sin roll)
    # Bonos
    fr = pd.read_csv(os.path.join(DIR, 'fred.csv'))
    fr['k'] = fr['observation_date'].str[:7].str.replace('-', '')
    fr = fr.set_index('k')
    largo = fr['GS20'].fillna(fr['GS30'])
    pre = [f"{(m-1).year}{(m-1).month:02d}" for m in [meses[0]]]
    ks = pre + clave
    S['Bonos_MediaDur'] = _bono_par(fr.loc[ks, 'GS7'].values, 7)[1:]
    S['Bono_Largo'] = _bono_par(largo.loc[ks].values, 20)[1:]
    S['Bonos_Inflacion'] = S['Cash'].copy()                                   # sin datos
    # rentabilidades -> indices
    fechas = [date(m.year, m.month, 1) for m in meses]
    m0 = meses[0] - 1
    fechas = [date(m0.year, m0.month, 1)] + fechas    # punto base (mes anterior al primero)
    cols = {n: np.concatenate([[1.0], np.cumprod(1 + r)]) for n, r in S.items()}
    for n, s in cols.items():
        assert not np.isnan(s).any(), n
    return fechas, cols

if __name__ == '__main__':
    f, c = construir()
    yrs = (len(f) - 1) / 12
    print(f"{f[1]} a {f[-1]}  ({yrs:.0f} anos)")
    for n, s in c.items():
        r = np.diff(np.log(s))
        print(f"  {n:<16} CAGR {(s[-1])**(1/yrs)-1:6.2%}  vol {r.std()*np.sqrt(12):6.1%}"
              f"  MaxDD {(s/np.maximum.accumulate(s)-1).min():6.1%}")
