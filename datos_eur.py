# -*- coding: utf-8 -*-
"""
========================================================================
CAPA 1: SERIES EN EUROS
========================================================================
Construye, sobre las mismas fechas que datos_precios.csv, series de
RENTABILIDAD TOTAL en EUR para cada bloque. Fuentes (carpeta datos_eur/):

  eurusd.csv   BCE, tipo de referencia USD por EUR (diario)
  eonia.csv    BCE, EONIA (hasta 2019-09) -> cash en EUR
  estr.csv     BCE, EUR STR (desde 2019-10) -> cash en EUR
  yc7y.csv     BCE, curva de deuda publica zona euro (todas las calificaciones),
               tipo cupon cero a 7 anos  -> bono gobierno euro sintetico
  yc20y.csv    idem a 20 anos            -> bono largo euro (para la CP "fiel")
  yh_IBCI.AS.json  iShares EUR Inflation Linked Govt Bond (acumulacion, EUR)
  yh_EUNH.DE.json  iShares Core EUR Govt Bond: SOLO para validar el sintetico

Tratamiento por bloque (ver TRATAMIENTO): los activos de riesgo se toman
SIN CUBRIR (precio USD / EURUSD); renta fija y cash son NATIVOS en EUR.
========================================================================
"""
import csv, json, io, contextlib, os
from datetime import date, datetime, timezone
import numpy as np

with contextlib.redirect_stdout(io.StringIO()):
    import backtest as B

DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'datos_eur')

# ----------------------------------------------------------------------
# ASUNCIONES  <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<
# ----------------------------------------------------------------------
# 'sin_cubrir': rentabilidad total USD convertida a EUR
# 'nativo'    : serie propia en EUR (ver construir())
TRATAMIENTO = {'RV_Desarrollada': 'sin_cubrir', 'RV_Emergentes': 'sin_cubrir',
               'Small_Caps': 'sin_cubrir', 'Value': 'sin_cubrir', 'Oro': 'sin_cubrir',
               'Plata': 'sin_cubrir', 'Infraestructura': 'sin_cubrir', 'REIT': 'sin_cubrir',
               'Commodities': 'sin_cubrir',   # OJO: confirmar clase del GSQuartix
               'Bonos_Inflacion': 'nativo', 'Bonos_MediaDur': 'nativo', 'Cash': 'nativo'}
DURACION_BONO_EUR = 7.0      # el sintetico es un cupon cero a 7 anos rodado a diario
DURACION_BONO_LARGO = 20.0

# ----------------------------------------------------------------------
def _ecb(nombre):
    out = {}
    for r in csv.DictReader(open(os.path.join(DIR, nombre))):
        if r['OBS_VALUE']: out[date.fromisoformat(r['TIME_PERIOD'])] = float(r['OBS_VALUE'])
    return out

def _yahoo(nombre):
    r = json.load(open(os.path.join(DIR, nombre)))['chart']['result'][0]
    adj = r['indicators'].get('adjclose', [{}])[0].get('adjclose') or r['indicators']['quote'][0]['close']
    return {datetime.fromtimestamp(t, timezone.utc).date(): v
            for t, v in zip(r['timestamp'], adj) if v is not None}

def _asof(serie, fechas):
    """Valor de la serie en cada fecha (ultimo dato disponible, sin mirar al futuro)."""
    ks = sorted(serie); vs = [serie[k] for k in ks]
    idx = np.searchsorted(np.array(ks), np.array(fechas), side='right') - 1
    return np.array([vs[i] if i >= 0 else np.nan for i in idx])

def _bono_sintetico(y_pct, fechas, T):
    """Cupon cero de vencimiento constante T: devengo + efecto precio por cambio de tipo."""
    y = y_pct / 100.0; idx = np.ones(len(fechas))
    for t in range(1, len(fechas)):
        dt = (fechas[t] - fechas[t-1]).days / 365.25
        idx[t] = idx[t-1] * np.exp(y[t-1]*dt - T*(y[t] - y[t-1]))
    return idx

def _cash_eur(fechas):
    eonia, estr = _ecb('eonia.csv'), _ecb('estr.csv')
    tipo = {**{k: v for k, v in eonia.items() if k < date(2019, 10, 1)}, **estr}
    r = _asof(tipo, fechas) / 100.0; idx = np.ones(len(fechas))
    for t in range(1, len(fechas)):
        idx[t] = idx[t-1] * (1 + r[t-1] * (fechas[t] - fechas[t-1]).days / 360)   # base ACT/360
    return idx

def construir(divisa='EUR'):
    """Devuelve (fechas, TR, nombres). divisa='USD' reproduce backtest.py tal cual."""
    fechas, P = B.alinear(B.NAMES)
    TR = B.total_return(fechas, P, B.NAMES)
    if divisa == 'USD': return fechas, TR, list(B.NAMES)
    fx = _asof(_ecb('eurusd.csv'), fechas)                 # USD por 1 EUR
    TRe = TR.copy()
    for j, n in enumerate(B.NAMES):
        if TRATAMIENTO[n] == 'sin_cubrir':
            TRe[:, j] = TR[:, j] / fx
    j = B.NAMES.index
    TRe[:, j('Cash')] = _cash_eur(fechas)
    TRe[:, j('Bonos_MediaDur')] = _bono_sintetico(_asof(_ecb('yc7y.csv'), fechas), fechas, DURACION_BONO_EUR)
    ibci = _asof(_yahoo('yh_IBCI.AS.json'), fechas)
    TRe[:, j('Bonos_Inflacion')] = ibci
    # IBCI empieza el 2008-01-02: se recortan todas las series a partir de ahi
    ok = ~np.isnan(TRe).any(axis=1)
    fechas = [d for d, k in zip(fechas, ok) if k]; TRe = TRe[ok]
    return fechas, TRe / TRe[0], list(B.NAMES)

def bono_largo_eur(fechas):
    return _bono_sintetico(_asof(_ecb('yc20y.csv'), fechas), fechas, DURACION_BONO_LARGO)

# ----------------------------------------------------------------------
if __name__ == '__main__':
    f, T, N = construir('EUR'); fu, Tu, _ = construir('USD')
    yrs = (f[-1] - f[0]).days / 365.25
    print(f"Series EUR: {f[0]} a {f[-1]} ({yrs:.1f} anos)\n")
    print(f"{'Bloque':<18}{'CAGR EUR':>10}{'CAGR USD':>10}{'MaxDD EUR':>11}{'Vol EUR':>9}")
    i0 = fu.index(f[0])
    for k, n in enumerate(N):
        s = T[:, k]; su = Tu[i0:, k]
        c = (s[-1]/s[0])**(1/yrs) - 1; cu = (su[-1]/su[0])**(1/yrs) - 1
        dd = (s/np.maximum.accumulate(s) - 1).min(); v = np.diff(np.log(s)).std()*np.sqrt(252)
        print(f"{n:<18}{c:>10.2%}{cu:>10.2%}{dd:>11.1%}{v:>9.1%}")
    bl = bono_largo_eur(f); print(f"{'Bono largo EUR 20a':<18}{(bl[-1])**(1/yrs)-1:>10.2%}"
                                  f"{'':>10}{(bl/np.maximum.accumulate(bl)-1).min():>11.1%}")
    # Validacion del bono sintetico frente a un ETF real (iShares Core EUR Govt, desde 2009)
    eunh = _asof(_yahoo('yh_EUNH.DE.json'), f); ok = ~np.isnan(eunh); a = np.argmax(ok)
    s1 = T[a:, N.index('Bonos_MediaDur')]; s2 = eunh[a:]; y2 = (f[-1] - f[a]).days/365.25
    r1, r2 = np.diff(np.log(s1)), np.diff(np.log(s2))
    w1 = np.log(s1[::5]); w2 = np.log(s2[::5])
    print(f"\nValidacion bono sintetico 7a vs ETF EUNH ({f[a]} a {f[-1]}):")
    print(f"  CAGR sintetico {(s1[-1]/s1[0])**(1/y2)-1:.2%} | ETF {(s2[-1]/s2[0])**(1/y2)-1:.2%}"
          f" | correlacion semanal {np.corrcoef(np.diff(w1), np.diff(w2))[0,1]:.2f}")
