# -*- coding: utf-8 -*-
"""
========================================================================
REPETICION de la prueba A (EUR 2008-2026) con MSCI ACWI como bolsa
========================================================================
Hasta ahora 'RV_Desarrollada' era el SP500 (SPY) en euros. Desde 2008 el
SP500 batio mucho al mundo (ACWI ~10,5% vs SPY ~14,1% anual en EUR), asi que
las CP con 25-40% de "bolsa" salian favorecidas. Aqui se sustituye por el
ETF iShares MSCI ACWI (rentabilidad total, Yahoo; desde 2008-03-28; los
3 primeros meses de 2008 se empalman con SPY) en TODAS las carteras,
incluida la pata desarrollada de tu sistema (tu fondo real es MSCI World).
========================================================================
"""
import json, os
from datetime import datetime, timezone
import numpy as np
import motor as M
import datos_eur as DE

RAIZ = os.path.dirname(os.path.abspath(__file__))
r = json.load(open(os.path.join(RAIZ, 'datos_eur', 'yh_ACWI.json')))['chart']['result'][0]
acwi = {datetime.fromtimestamp(t, timezone.utc).date(): v
        for t, v in zip(r['timestamp'], r['indicators']['adjclose'][0]['adjclose']) if v}
f, cols, dd, mes = M.datos('EUR')
a = DE._asof(acwi, f) / DE._asof(DE._ecb('eurusd.csv'), f)
i = int(np.argmax(~np.isnan(a)))
spy = cols['RV_Desarrollada']
serie = spy.copy(); serie[i:] = spy[i] * a[i:] / a[i]                     # empalme
cols['RV_Desarrollada'] = serie
dd[:] = np.array([serie[t] / serie[max(0, t-252):t+1].max() - 1 for t in range(len(f))])
yrs = (f[-1]-f[0]).days/365.25
print(f"Bolsa ahora = MSCI ACWI en EUR: CAGR {(serie[-1]/serie[0])**(1/yrs)-1:.2%} "
      f"(antes SPY {(spy[-1]/spy[0])**(1/yrs)-1:.2%}), {f[0]} a {f[-1]}\n")

src = open(os.path.join(RAIZ, 'analisis_cp_bolsa.py'), encoding='utf-8').read()
parte_a = src.split('# B) marco/euro mensual')[0].rsplit('# ====', 1)[0]
ns = {'__file__': os.path.join(RAIZ, 'analisis_cp_bolsa.py')}
exec(parte_a.replace("{'RV_Desarrollada': .0009, 'Oro': .0040}", "{'RV_Desarrollada': .0032, 'Oro': .0040}"), ns)
