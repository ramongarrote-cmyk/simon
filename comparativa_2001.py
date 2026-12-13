# -*- coding: utf-8 -*-
"""
COMPARATIVA DESDE 2001 (todas las carteras empiezan el mismo dia): 100.000 EUR,
sin aportaciones ni retiradas, EUR diario 29-12-2000 -> hoy.

Datos reales donde existen; sustitutos minimos SOLO antes de que exista el
ETF real de cada bloque del sistema original (rentabilidades empalmadas):
  Infraestructura  hasta 2007-12-12: 50% XLU + 30% Dow Jones Transport (+1,5%
                   div. estimado) + 20% XLE   (corr. semanal con IGF 0,88)
  REIT             hasta 2004-09-29: IYR      (corr. con VNQ 1,00)
  Commodities      hasta 2006-02-06: S&P GSCI (corr. con DBC 0,93)
  Plata            hasta 2006-04-28: futuro SI=F (corr. con SLV 0,98)
  Oro              hasta 2004-11-18: futuro GC=F (corr. con GLD 0,97)
  Ligados inflacion euro hasta 2008-01-02: bono nominal euro 7a (no existia
                   ETF de ligados euro)
Sin sustituto: MSCI World/ACWI/EM (EUR, MSCI), small caps IWM y value IWD
(desde 2000), bonos a partir de curvas oficiales (Bundesbank/BCE), EONIA/EUR STR.
ETFs con dividendos reinvertidos (Yahoo adjclose), convertidos a EUR (BCE).
Con TER, sin impuestos.
"""
import csv, json, os
from datetime import date, datetime, timezone
import numpy as np
import motor as M
import simulador_vida as SV
import datos_eur as DE

RAIZ = os.path.dirname(os.path.abspath(__file__)); D = os.path.join(RAIZ, 'datos_eur')
src = open(os.path.join(RAIZ, 'analisis_bateria_msci.py'), encoding='utf-8').read()
ns = {'__file__': os.path.join(RAIZ, 'analisis_bateria_msci.py')}
exec(src.split('# CARTERAS')[0].rsplit('# ----', 1)[0], ns)
F, n, Fa, world, acwi, fx, oro_cp, rf20, cash, dd, anio, bb, E = (ns[x] for x in
    ('F', 'n', 'Fa', 'world', 'acwi', 'fx', 'oro', 'rf', 'cash', 'dd', 'anio', 'bb', 'E'))
em = DE._asof(E, F); em = em / em[0]
asof = DE._asof

def yh(t, campo='adj'):
    r = json.load(open(os.path.join(D, f'yh2_{t}.json')))['chart']['result'][0]
    v = r['indicators']['adjclose'][0]['adjclose'] if campo == 'adj' else r['indicators']['quote'][0]['close']
    return {datetime.fromtimestamp(s, timezone.utc).date(): x for s, x in zip(r['timestamp'], v) if x}

def ret(serie):                                         # rentabilidades diarias sobre el calendario F
    s = asof(serie, F); r = np.zeros(n); r[1:] = s[1:] / s[:-1] - 1
    return np.nan_to_num(r)

def empalme(r_antes, r_real, inicio_real):
    return np.where(Fa > inicio_real, r_real, r_antes)

def en_eur(r_usd):                                      # rentabilidad USD -> EUR
    q = np.ones(n); q[1:] = fx[:-1] / fx[1:]
    return (1 + r_usd) * q - 1

def idx(r): return np.cumprod(1 + r)

# --- bloques del sistema ---
g = json.load(open(os.path.join(RAIZ, 'datos_largos', 'yh_GC.json')))['chart']['result'][0]
gc = {datetime.fromtimestamp(s, timezone.utc).date(): v for s, v in zip(g['timestamp'], g['indicators']['quote'][0]['close']) if v}
r_oro = empalme(ret(gc), ret(yh('GLD')), date(2004, 11, 18))
r_plata = empalme(ret(yh('SI=F')), ret(yh('SLV')), date(2006, 4, 28))
r_djt = ret(yh('^DJT')) + 0.015/252
r_infra_proxy = 0.5*ret(yh('XLU')) + 0.3*r_djt + 0.2*ret(yh('XLE'))
y7 = np.where(Fa < date(2004, 9, 6), asof(bb('bb_bund_R07XX.csv'), F), asof(DE._ecb('yc7y.csv'), F))
bono7 = DE._bono_sintetico(y7, F, 7.0); r_b7 = np.zeros(n); r_b7[1:] = bono7[1:]/bono7[:-1] - 1
ibci = json.load(open(os.path.join(D, 'yh_IBCI.AS.json')))['chart']['result'][0]
ibci = {datetime.fromtimestamp(s, timezone.utc).date(): v for s, v in zip(ibci['timestamp'], ibci['indicators']['quote'][0]['close']) if v}
COLS = {
    'RV_Desarrollada': world,
    'RV_Emergentes': em,
    'Small_Caps': idx(en_eur(ret(yh('IWM')))),
    'Value': idx(en_eur(ret(yh('IWD')))),
    'Metales': idx(en_eur(5/7*r_oro + 2/7*r_plata)),
    'Infraestructura': idx(en_eur(empalme(r_infra_proxy, ret(yh('IGF')), date(2007, 12, 12)))),
    'REIT': idx(en_eur(empalme(ret(yh('IYR')), ret(yh('VNQ')), date(2004, 9, 29)))),
    'Commodities': idx(en_eur(empalme(ret(yh('^SPGSCI')), ret(yh('DBC')), date(2006, 2, 6)))),
    'Bonos_Inflacion': idx(empalme(r_b7, ret(ibci), date(2008, 1, 2))),
    'Bonos_MediaDur': bono7,
    'Cash': cash,
}
yrs = (F[-1]-F[0]).days/365.25
print(f"Periodo {F[0]} a {F[-1]} ({yrs:.1f} anos). Bloques del sistema (EUR):")
for k, s in COLS.items():
    print(f"  {k:<16} CAGR {(s[-1]/s[0])**(1/yrs)-1:6.2%}  MaxDD {(s/np.maximum.accumulate(s)-1).min():6.1%}")

mes = np.zeros(n, bool); ipc = np.ones(n)
def sim(P, cols_, **kw):
    X = np.column_stack([cols_[k]/cols_[k][0] for k in P])
    return SV.simular_vida(P, kw.pop('bandas', None), X, dd, mes, ipc, v0=100_000.0, **kw)['V']

res = {}
ter_sis = {k: max(0.0, M.TER_FONDO[k] - (0.0 if k in ('RV_Desarrollada', 'RV_Emergentes', 'Bonos_MediaDur', 'Cash')
                                         else M.TER_PROXY[k])) for k in M.PESOS_REALES}
res['sistema'] = sim(M.PESOS_REALES, COLS, bandas=M.BANDAS_REALES, regla='parcial', polvora='escalones', ter=ter_sis)
for nom, bolsa, ter_rv in [('world', world, .0012), ('acwi', acwi, .0020)]:
    cp = {'RV_Desarrollada': bolsa, 'Bono_Largo': rf20, 'Oro': oro_cp, 'Cash': cash}
    P = {'RV_Desarrollada': 25, 'Bono_Largo': 25, 'Oro': 25, 'Cash': 25}
    ter = {'RV_Desarrollada': ter_rv, 'Bono_Largo': .0012, 'Oro': .0012 - .0040, 'Cash': .0010}
    res[f'cp_{nom}'] = sim(P, cp, regla='anual', polvora=None, es_anio=anio, ter=ter)
    res[f'cp_{nom}_polvora'] = sim(P, cp, regla='anual', polvora='escalones_dev', es_anio=anio, ter=ter)

NOMBRES = {'sistema': 'Sistema original', 'cp_world': 'CP MSCI World sin pólvora', 'cp_acwi': 'CP MSCI ACWI sin pólvora',
           'cp_world_polvora': 'CP MSCI World con pólvora', 'cp_acwi_polvora': 'CP MSCI ACWI con pólvora'}
ORDEN = list(NOMBRES)
semana = [i for i in range(n) if i == 0 or i == n-1 or F[i].isocalendar()[1] != F[i-1].isocalendar()[1]]
print(f"\n{'':<28}{'CAGR':>8}{'MaxDD':>9}{'Vol':>8}{'Sharpe':>8}{'Peor ano':>10}{'Final':>12}")
filas = []
for o, k in enumerate(ORDEN, 1):
    V = res[k]; r = V[1:]/V[:-1]-1; rc = cash[1:]/cash[:-1]-1; vol = r.std()*np.sqrt(252)
    anual = {F[0].year: V[0]}                               # 29-12-2000 = cierre de 2000
    for d_, x in zip(F, V): anual[d_.year] = x
    ys = sorted(anual)
    m = dict(cagr=(V[-1]/V[0])**(1/yrs)-1, max_dd=(V/np.maximum.accumulate(V)-1).min(), volatilidad=vol,
             sharpe=(r-rc).mean()*252/vol, peor_ano=min(anual[a]/anual[a-1]-1 for a in ys[1:]), valor_final=V[-1])
    filas.append([k, o, NOMBRES[k], round(m['cagr'], 4), round(m['max_dd'], 4), round(m['volatilidad'], 4),
                  round(m['sharpe'], 2), round(m['peor_ano'], 4), round(m['valor_final'])])
    print(f"{NOMBRES[k]:<28}{m['cagr']:8.2%}{m['max_dd']:9.1%}{vol:8.1%}{m['sharpe']:8.2f}{m['peor_ano']:10.1%}{V[-1]:11,.0f}")

OUT = os.path.join(RAIZ, 'comparativa_2001'); os.makedirs(OUT, exist_ok=True)
with open(os.path.join(OUT, 'evolucion.csv'), 'w', newline='', encoding='utf-8') as fh:
    w = csv.writer(fh); w.writerow(['fecha'] + ORDEN)
    for i in semana: w.writerow([str(F[i])] + [round(float(res[k][i])) for k in ORDEN])
with open(os.path.join(OUT, 'metricas.csv'), 'w', newline='', encoding='utf-8') as fh:
    w = csv.writer(fh); w.writerow(['id', 'orden', 'cartera', 'cagr', 'max_dd', 'volatilidad', 'sharpe', 'peor_ano', 'valor_final'])
    w.writerows(filas)
print(f"\nGuardado en {OUT}")
