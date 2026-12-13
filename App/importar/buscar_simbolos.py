"""
Busca el simbolo de Yahoo Finance de cada activo que ha tenido Ramon y lo valida contra sus ordenes:
el cierre de Yahoo en la fecha de cada orden debe parecerse al precio de la orden (en su moneda).
Salida: salida/simbolos.csv (activo, simbolo, moneda, error mediano, ordenes comparadas, candidatos probados).
"""
import json
import os
import time
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

import pandas as pd

from fifo import APP, cargar

UA = {'User-Agent': 'Mozilla/5.0'}
SALIDA = os.path.join(os.path.dirname(__file__), 'salida', 'simbolos.csv')


def get(url):
    for intento in range(3):
        try:
            return json.loads(urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30).read())
        except Exception:
            time.sleep(2 + intento * 3)
    return None


def buscar(q):
    r = get('https://query1.finance.yahoo.com/v1/finance/search?' + urllib.parse.urlencode({'q': q, 'quotesCount': 8, 'newsCount': 0}))
    return [x['symbol'] for x in (r or {}).get('quotes', []) if x.get('symbol')]


def historico(sim, ini, fin):
    p1 = int(datetime(ini.year, ini.month, ini.day, tzinfo=timezone.utc).timestamp()) - 10 * 86400
    p2 = int(datetime(fin.year, fin.month, fin.day, tzinfo=timezone.utc).timestamp()) + 10 * 86400
    r = get(f'https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(sim)}?interval=1d&period1={p1}&period2={p2}')
    try:
        res = r['chart']['result'][0]
        c = res['indicators']['quote'][0]['close']
        s = pd.Series(c, index=[datetime.fromtimestamp(t, timezone.utc).date() for t in res['timestamp']]).dropna()
        return s, res['meta'].get('currency')
    except Exception:
        return None, None


def error(serie, ordenes):
    """Error relativo mediano entre el precio de la orden y el cierre de Yahoo de ese dia (o el anterior)."""
    errs = []
    for f, p in ordenes:
        prev = serie[serie.index <= f]
        if not len(prev) or p <= 0:
            continue
        y = prev.iloc[-1]
        if y > 0:
            for k in (1, 100):  # GBp/peniques
                errs.append(abs(y / k / p - 1))
    if not errs:
        return None
    # para cada orden se queda con la mejor escala; aqui basta la mediana de los errores minimos
    pares = [min(errs[i], errs[i + 1]) for i in range(0, len(errs), 2)]
    return float(pd.Series(pares).median())


def consultas(nombre, valores):
    vistos, qs = set(), []
    base = [nombre] + list(valores)
    for v in base:
        v = str(v)
        for limpio in (v, v.replace('AC ', '').replace('.', ' ').strip(), v.split('/')[-1].strip(), v.split(' / ')[0].strip()):
            limpio = limpio.strip()
            if limpio and limpio.lower() not in vistos:
                vistos.add(limpio.lower()); qs.append(limpio)
    return qs[:6]


def main():
    o = cargar()
    raw = pd.read_excel(os.path.join(APP, 'cuentas.xlsx'), sheet_name='Ordenes')
    raw.columns = [str(c) for c in raw.columns]
    raw['fila_excel'] = raw.index + 2
    o = o.merge(raw[['fila_excel', 'Precio', 'Moneda']], on='fila_excel', how='left')
    o = o[(o.activo != 'Urbanitae') & o.Precio.notna()]
    rev = pd.read_excel(os.path.join(APP, 'revision_activos.xlsx'))
    rev.columns = ['orig', 'nom', 'tipo', 'pata', 'sis', 'trasp', 'isin', 'sim', 'n', 'pri', 'ult', 'neto', 'mon', 'plat', 'aviso', 'corr']
    isin = {r['nom']: str(r['isin']).strip() for _, r in rev.iterrows() if pd.notna(r['isin'])}
    sim_conocido = {r['nom']: str(r['sim']).rstrip('?') for _, r in rev.iterrows() if pd.notna(r['sim'])}

    hechos = pd.read_csv(SALIDA) if os.path.exists(SALIDA) else pd.DataFrame(columns=['activo'])
    filas = hechos.to_dict('records')
    ya = set(hechos.activo)
    for nombre, g in o.groupby('activo'):
        if nombre in ya:
            continue
        ordenes = [(f, float(p)) for f, p in zip(g.fecha, g.Precio) if float(p) > 0]
        ini, fin = g.fecha.min(), g.fecha.max()
        cands = []
        if nombre in sim_conocido:
            cands.append(sim_conocido[nombre])
        if nombre in isin:
            cands += buscar(isin[nombre])
        for q in consultas(nombre, g.Valor.unique()):
            cands += buscar(q)
        cands = list(dict.fromkeys(cands))[:12]
        mejor = (None, None, 9.9)
        for c in cands:
            s, mon = historico(c, ini, fin)
            if s is None or not len(s):
                continue
            e = error(s, ordenes)
            if e is not None and e < mejor[2]:
                mejor = (c, mon, e)
            if mejor[2] < 0.01:
                break
            time.sleep(0.3)
        filas.append(dict(activo=nombre, simbolo=mejor[0], moneda=mejor[1], error=round(mejor[2], 4),
                          ordenes=len(ordenes), desde=ini, hasta=fin, candidatos=' '.join(cands)))
        print(f'{nombre[:40]:40} {str(mejor[0]):14} {str(mejor[1]):4} err {mejor[2]:.3f}  ({len(cands)} cand.)', flush=True)
        pd.DataFrame(filas).to_csv(SALIDA, index=False)


if __name__ == '__main__':
    main()
