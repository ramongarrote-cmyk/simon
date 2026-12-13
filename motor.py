# -*- coding: utf-8 -*-
"""
========================================================================
MOTOR UNICO: capa de DIVISA (datos_eur.py) + capa de REGLAS (aqui)
========================================================================
Reglas disponibles (parametros de simular()):
  regla   = 'reset'   -> al saltar una banda, TODA la cartera vuelve a objetivo
                         (lo que hacia backtest.py)
            'parcial' -> TU regla: solo el activo que rebasa vuelve a objetivo,
                         contra los mas alejados en sentido opuesto (desviacion
                         relativa), uno tras otro hasta cubrir el importe
  polvora = None | 'interp' (backtest.py: tabla interpolada; con DD <= -20%
            todo a desarrollada, lo que DESHACE el extra de emergentes) |
            'escalones' (TU hoja: escalones de 5%; el extra de emergentes
            acumulado hasta -20% se mantiene)
  dca     = importe mensual (1er dia habil de cada mes) que va ENTERO al
            bloque mas infraponderado (desviacion relativa), sea el que sea
  ter     = coste anual EXTRA por bloque (fondo real - proxy), restado a diario
El cash NO tiene banda propia (como en tu hoja): solo se mueve por la tabla de
drawdown, por las aportaciones o como contrapartida de otro rebalanceo.
========================================================================
"""
import numpy as np
import datos_eur as DE

# ----------------------------------------------------------------------
# ASUNCIONES DE TU CARTERA REAL (de tu hoja, 6-oct-2026)  <<<<<<<<<<<<<<<<<
# ----------------------------------------------------------------------
# India (6%) va dentro de emergentes; oro+plata = 'Metales' (5:2). Fuera del
# backtest por falta de datos: Bitcoin (1,04%) y Urbanitae (1,68%).
PESOS_REALES = {'RV_Desarrollada': 18, 'RV_Emergentes': 13, 'Small_Caps': 6, 'Value': 6,
                'Metales': 7, 'Infraestructura': 6, 'REIT': 5.32, 'Commodities': 6,
                'Bonos_Inflacion': 7, 'Bonos_MediaDur': 3, 'Cash': 20}
BANDAS_REALES = {'RV_Desarrollada': .15, 'RV_Emergentes': .15, 'Small_Caps': .15, 'Value': .15,
                 'Metales': .20, 'Infraestructura': .20, 'REIT': .20, 'Commodities': .20,
                 'Bonos_Inflacion': .15, 'Bonos_MediaDur': .15, 'Cash': None}

# TER: ESTIMACIONES MIAS, NO DATOS. Corrigelas con las fichas de tus fondos.
TER_FONDO = {'RV_Desarrollada': .0020, 'RV_Emergentes': .0090,   # iShares EM ~0,2 + Ashoka ~1,8
             'Small_Caps': .0030, 'Value': .0180, 'Metales': .0020, 'Infraestructura': .0160,
             'REIT': .0025, 'Commodities': .0045, 'Bonos_Inflacion': .0010,
             'Bonos_MediaDur': .0012, 'Cash': .0015}
# TER que ya llevan dentro las series proxy (no se cobra dos veces)
TER_PROXY = {'RV_Desarrollada': .0009, 'RV_Emergentes': .0008, 'Small_Caps': .0019,
             'Value': .0019, 'Metales': .0043, 'Infraestructura': .0040, 'REIT': .0013,
             'Commodities': .0085, 'Bonos_Inflacion': .0009, 'Bonos_MediaDur': 0.0, 'Cash': 0.0}
TER_CP_FONDO = 0.0060       # MyInvestor Cartera Permanente
TER_INDEXADO = 0.0015       # para el 60/40 con fondos indexados

V0 = 408_000.0
DCA_MES = 4_000.0
MESES_DCA = 60

# ----------------------------------------------------------------------
# DATOS
# ----------------------------------------------------------------------
_cache = {}
def datos(divisa):
    """Matriz de rentabilidad total con bloques derivados: Metales (5:2) y Bono largo."""
    if divisa in _cache: return _cache[divisa]
    f, TR, N = DE.construir(divisa)
    cols = {n: TR[:, k] for k, n in enumerate(N)}
    ro, rp = np.diff(np.log(cols['Oro'])), np.diff(np.log(cols['Plata']))
    rm = np.log1p(5/7*np.expm1(ro) + 2/7*np.expm1(rp))        # mezcla rebalanceada a diario
    cols['Metales'] = np.exp(np.concatenate([[0], np.cumsum(rm)]))
    if divisa == 'EUR': cols['Bono_Largo'] = DE.bono_largo_eur(f)
    ref = cols['RV_Desarrollada']                              # referencia de la polvora
    dd = np.array([ref[t] / ref[max(0, t-252):t+1].max() - 1 for t in range(len(f))])
    mes = np.array([t == 0 or f[t].month != f[t-1].month for t in range(len(f))])
    _cache[divisa] = (f, cols, dd, mes)
    return _cache[divisa]

# ----------------------------------------------------------------------
# OBJETIVO SEGUN DRAWDOWN
# ----------------------------------------------------------------------
def objetivo(w_base, nombres, dd, polvora):
    if polvora is None or 'Cash' not in nombres: return w_base
    w = w_base.copy(); ic = nombres.index('Cash')
    idev = nombres.index('RV_Desarrollada'); iem = nombres.index('RV_Emergentes') if 'RV_Emergentes' in nombres else idev
    if polvora == 'interp':                   # replica exacta de backtest.py
        c = DE.B.CASH_PUNTOS[0] if dd >= 0 else (DE.B.CASH_PUNTOS[-1] if dd <= DE.B.DD_PUNTOS[-1]
            else np.interp(dd, DE.B.DD_PUNTOS[::-1], DE.B.CASH_PUNTOS[::-1]))
        dep = w_base[ic] - c; w[ic] = c
        if dd > -0.20: w[idev] += dep*2/3; w[iem] += dep/3
        else: w[idev] += dep
    else:                                     # 'escalones' (tu hoja)
        escalon = min(int(round(-dd*1e6)) // 50_000, 8) if dd < 0 else 0   # cada -5%, max -40%
        dep = 0.02 * escalon
        dep20 = min(dep, 0.08)                # lo liberado hasta -20% va 2/3 - 1/3
        w[ic] = w_base[ic] - dep
        w[iem] += dep20/3; w[idev] += dep - dep20/3
    return w

# ----------------------------------------------------------------------
# SIMULADOR
# ----------------------------------------------------------------------
def simular(pesos, bandas, divisa='EUR', regla='parcial', polvora='escalones', dca=0.0,
            meses_dca=MESES_DCA, ter=None, i0=0, i1=None, v0=V0, banda_cash_reset=False, cash_exacto=True):
    f, cols, ddref, es_mes = datos(divisa)
    i1 = len(f) - 1 if i1 is None else i1
    nombres = list(pesos)
    X = np.column_stack([cols[n][i0:i1+1] for n in nombres])
    R = X[1:] / X[:-1]                                         # rentabilidad diaria bruta
    w_base = np.array([pesos[n] for n in nombres], float)
    if cash_exacto and 'Cash' in nombres:                      # cash = su % exacto del total
        ic = nombres.index('Cash'); otros = np.arange(len(nombres)) != ic
        w_base[otros] *= (100 - w_base[ic]) / w_base[otros].sum()
    w_base /= w_base.sum()
    if isinstance(bandas, dict):
        bnd = np.array([np.inf if bandas.get(n) is None else bandas[n] for n in nombres])
    else:
        bnd = np.full(len(nombres), np.inf if bandas is None else bandas)
        if 'Cash' in nombres and not banda_cash_reset: bnd[nombres.index('Cash')] = np.inf
    ter = np.zeros(len(nombres)) if ter is None else np.array([ter.get(n, 0.0) for n in nombres])
    coste_dia = (1 - ter) ** (1/252)
    iMET = nombres.index('Metales') if 'Metales' in nombres else None

    n = i1 - i0 + 1
    vals = w_base * v0
    V = np.empty(n); nav = np.empty(n); V[0] = v0; nav[0] = 1.0
    flujos = [(f[i0], -v0)]; ops = 0; venta_metales = 0.0; aportes = 0
    tgt_cache = {}
    for t in range(1, n):
        vals = vals * R[t-1] * coste_dia
        antes = vals.sum()
        nav[t] = nav[t-1] * antes / V[t-1]
        dd = ddref[i0+t]
        clave = round(dd, 4) if polvora == 'interp' else (min(int(round(-dd*1e6)) // 50_000, 8) if dd < 0 else 0)
        tgt = tgt_cache.get(clave)
        if tgt is None: tgt = tgt_cache[clave] = objetivo(w_base, nombres, dd, polvora)
        # Aportacion mensual -> al mas infraponderado (desviacion relativa)
        if dca and es_mes[i0+t] and aportes < meses_dca:
            dev = (vals/antes - tgt) / tgt
            vals[np.argmin(dev)] += dca; aportes += 1
            flujos.append((f[i0+t], -dca))
        tot = vals.sum()
        dev = (vals/tot - tgt) / tgt
        if np.any(np.abs(dev) > bnd):
            if regla == 'reset':
                nuevo = tgt * tot
                if iMET is not None and vals[iMET] > nuevo[iMET]: venta_metales += vals[iMET] - nuevo[iMET]
                vals = nuevo; ops += 1
            else:
                for _ in range(30):
                    dev = (vals/tot - tgt) / tgt
                    fuera = np.where(np.abs(dev) > bnd)[0]
                    if len(fuera) == 0: break
                    i = fuera[np.argmax(np.abs(dev[fuera]))]
                    A = abs(vals[i] - tgt[i]*tot)
                    if dev[i] > 0:                            # vendo exceso, compro infraponderados
                        if i == iMET: venta_metales += A
                        vals[i] -= A
                        for k in np.argsort(dev):
                            if k == i or dev[k] >= 0 or A <= 1e-9: continue
                            x = min(tgt[k]*tot - vals[k], A); vals[k] += x; A -= x; ops += 1
                        vals[i] += A                          # sobrante (no deberia haber)
                    else:                                     # compro, vendo sobreponderados
                        for k in np.argsort(-dev):
                            if k == i or dev[k] <= 0 or A <= 1e-9: continue
                            x = min(vals[k] - tgt[k]*tot, A)
                            if k == iMET: venta_metales += x
                            vals[k] -= x; vals[i] += x; A -= x; ops += 1
        V[t] = vals.sum()
    flujos.append((f[i1], V[-1]))
    return dict(V=V, nav=nav, fechas=f[i0:i1+1], ops=ops, venta_metales=venta_metales,
                flujos=flujos, aportado=v0 + aportes*dca)

# ----------------------------------------------------------------------
# METRICAS
# ----------------------------------------------------------------------
def tir(flujos):
    t0 = flujos[0][0]; ts = np.array([(d - t0).days/365.25 for d, _ in flujos]); cf = np.array([c for _, c in flujos])
    lo, hi = -0.9, 1.0
    for _ in range(100):
        m = (lo + hi)/2
        if (cf / (1+m)**ts).sum() > 0: lo = m
        else: hi = m
    return m

def metricas(r):
    yrs = (r['fechas'][-1] - r['fechas'][0]).days / 365.25
    nav, V = r['nav'], r['V']
    return dict(twr=nav[-1]**(1/yrs) - 1,
                mdd=(nav/np.maximum.accumulate(nav) - 1).min(),
                vol=np.diff(np.log(nav)).std()*np.sqrt(252),
                perdida_eur=(V - np.maximum.accumulate(V)).min(),
                final=V[-1], aportado=r['aportado'], tir=tir(r['flujos']),
                ops_ano=r['ops']/yrs, metales_ano=r['venta_metales']/yrs)

def ter_extra(pesos, divisa='EUR'):
    out = {}
    for n in pesos:
        proxy = TER_PROXY.get(n, 0.0)
        if divisa == 'USD' and n == 'Bonos_Inflacion': proxy = .0019    # TIP
        if divisa == 'USD' and n == 'Bonos_MediaDur': proxy = .0015     # IEF
        if divisa == 'USD' and n == 'Cash': proxy = .0014               # BIL
        out[n] = max(0.0, TER_FONDO.get(n, 0.0) - proxy)
    return out
