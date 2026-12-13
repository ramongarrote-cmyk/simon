# -*- coding: utf-8 -*-
"""
COMPARATIVA FINAL (para compartir): 100.000 EUR invertidos, sin aportaciones
ni retiradas, EUR diario 2008-01 -> 2026-10 (periodo comun con datos de todos
los bloques del sistema original).

 1. Sistema original: 11 bloques, bandas 15/20% con rebalanceo parcial y tabla
    de polvora seca (2/3 desarrollada, 1/3 emergentes hasta -20%).
 2. CP 25/25/25/25 MSCI World, rebalanceo anual, sin polvora
 3. CP 25/25/25/25 MSCI ACWI,  rebalanceo anual, sin polvora
 4. CP 25/25/25/25 MSCI World, rebalanceo anual, con polvora (cash -> bolsa al
    cruzar cada escalon de -5%; se repone en el rebalanceo anual)
 5. CP 25/25/25/25 MSCI ACWI,  rebalanceo anual, con polvora

Datos: MSCI World/ACWI/EM netos en EUR (MSCI); bonos CP = deuda zona euro 20a
(curva BCE, proxy del Vanguard 20+ Year Euro Treasury); oro = GLD en EUR; cash =
EONIA/EUR STR. Bloques del sistema sin indice MSCI disponible: ETFs USA en EUR
(small IWM, value IWD, infraestructura IGF, REIT VNQ, commodities DBC, plata SLV,
ligados a la inflacion IBCI). Con TER; SIN impuestos.
Salida: comparativa_amigo.json (metricas + serie semanal) para la pagina web.
"""
import json, os
from datetime import date
import numpy as np
import motor as M
import simulador_vida as SV
import datos_eur as DE

RAIZ = os.path.dirname(os.path.abspath(__file__)); D = os.path.join(RAIZ, 'datos_eur')
f, cols, _, _ = M.datos('EUR'); n = len(f)
def msci(nombre):
    lv = json.load(open(os.path.join(D, f'msci_{nombre}.json')))['indexes']['INDEX_LEVELS']
    s = DE._asof({date(x['calc_date']//10000, x['calc_date']//100 % 100, x['calc_date'] % 100): x['level_eod'] for x in lv}, f)
    return s / s[0]
world, acwi, em = msci('world'), msci('acwi'), msci('em')
C = dict(cols); C['RV_Desarrollada'] = world; C['RV_Emergentes'] = em
dd = np.array([world[t]/world[max(0, t-252):t+1].max() - 1 for t in range(n)])          # ref. MSCI World
anio = np.array([t > 0 and f[t].year != f[t-1].year for t in range(n)])
mes = np.zeros(n, bool); ipc = np.ones(n)

def sim(P, cols_, **kw):
    X = np.column_stack([cols_[k] for k in P])
    return SV.simular_vida(P, kw.pop('bandas', None), X, dd, mes, ipc, v0=100_000.0, **kw)['V']

res = {}
# 1. Sistema original (TER: fondos reales estimados; proxies MSCI sin coste, ETFs USA con el suyo)
ter_sis = {k: max(0.0, M.TER_FONDO[k] - (0.0 if k in ('RV_Desarrollada', 'RV_Emergentes') else M.TER_PROXY[k]))
           for k in M.PESOS_REALES}
res['1. Sistema original'] = sim(M.PESOS_REALES, C, bandas=M.BANDAS_REALES, regla='parcial',
                                 polvora='escalones', ter=ter_sis)
# 2-5. CP 25/25/25/25
for i, (nom, bolsa, ter_rv) in enumerate([('MSCI World', world, .0012), ('MSCI ACWI', acwi, .0020)]):
    cp = {'RV_Desarrollada': bolsa, 'Bono_Largo': cols['Bono_Largo'], 'Oro': cols['Oro'], 'Cash': cols['Cash']}
    P = {'RV_Desarrollada': 25, 'Bono_Largo': 25, 'Oro': 25, 'Cash': 25}
    ter = {'RV_Desarrollada': ter_rv, 'Bono_Largo': .0012, 'Oro': .0012 - .0040, 'Cash': .0010}
    res[f"{2+i}. CP {nom}, sin pólvora"] = sim(P, cp, regla='anual', polvora=None, es_anio=anio, ter=ter)
    res[f"{4+i}. CP {nom}, con pólvora"] = sim(P, cp, regla='anual', polvora='escalones_dev', es_anio=anio, ter=ter)
orden = ['1. Sistema original', '2. CP MSCI World, sin pólvora', '3. CP MSCI ACWI, sin pólvora',
         '4. CP MSCI World, con pólvora', '5. CP MSCI ACWI, con pólvora']

yrs = (f[-1] - f[0]).days / 365.25
cash = cols['Cash']
out = {'inicio': str(f[0]), 'fin': str(f[-1]), 'anos': round(yrs, 1), 'series': {}, 'metricas': {}}
print(f"{f[0]} a {f[-1]} ({yrs:.1f} anos), 100.000 EUR, sin flujos\n")
print(f"{'':<34}{'CAGR':>8}{'MaxDD':>9}{'Vol':>8}{'Sharpe':>8}{'Peor ano':>10}{'Final':>12}")
semana = [i for i in range(n) if i == 0 or i == n-1 or f[i].isocalendar()[1] != f[i-1].isocalendar()[1]]
for c in orden:
    V = res[c]; r = V[1:]/V[:-1] - 1; rc = cash[1:]/cash[:-1] - 1; vol = r.std()*np.sqrt(252)
    anual = {f[0].year - 1: V[0]}                       # punto de partida = cierre del ano anterior
    for d, x in zip(f, V): anual[d.year] = x
    ys = sorted(anual)
    m = dict(cagr=(V[-1]/V[0])**(1/yrs) - 1, mdd=float((V/np.maximum.accumulate(V) - 1).min()), vol=vol,
             sharpe=(r - rc).mean()*252/vol, peor=min(anual[a]/anual[a-1] - 1 for a in ys[1:]), final=float(V[-1]))
    out['metricas'][c] = {k: round(float(v), 4) for k, v in m.items()}
    out['series'][c] = [round(float(V[i])) for i in semana]
    print(f"{c:<34}{m['cagr']:8.2%}{m['mdd']:9.1%}{vol:8.1%}{m['sharpe']:8.2f}{m['peor']:10.1%}{V[-1]:11,.0f}")
out['fechas'] = [str(f[i]) for i in semana]
json.dump(out, open(os.path.join(RAIZ, 'comparativa_amigo.json'), 'w', encoding='utf-8'), ensure_ascii=False)
print("\nGuardado comparativa_amigo.json")
