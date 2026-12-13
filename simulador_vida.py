# -*- coding: utf-8 -*-
"""
========================================================================
SIMULADOR DE CICLO DE VIDA: acumulacion + retiradas + impuestos
========================================================================
Misma mecanica de rebalanceo que motor.py (reset / parcial, polvora), y ademas:
  - APORTACIONES mensuales (en euros reales) durante 'meses_dca' -> al mas infraponderado
  - RETIRADAS mensuales despues, en euros REALES (indexadas con el IPC),
    sacadas del bloque mas sobreponderado
  - IMPUESTOS: al VENDER un activo NO traspasable para rebalancear se paga
    TIPO_IMPUESTO sobre la plusvalia (coste medio). Los traspasos entre fondos
    no tributan. Las retiradas NO se gravan aqui (tributarian en todas las
    carteras; simplificacion)
  - TER por periodo (sirve para datos diarios o mensuales)
Con retiro=0 y sin no_traspasables reproduce exactamente motor.simular.
========================================================================
"""
import numpy as np
import motor as M

TIPO_IMPUESTO = 0.21      # media aproximada de la base del ahorro (19-28%)

def objetivo_sv(w_base, nombres, dd, polvora):
    if polvora != 'escalones_dev': return M.objetivo(w_base, nombres, dd, polvora)
    w = w_base.copy(); paso = min(int(round(-dd*1e6)) // 50_000, 8) if dd < 0 else 0
    w[nombres.index('Cash')] -= 0.02 * paso; w[nombres.index('RV_Desarrollada')] += 0.02 * paso
    return w

def simular_vida(pesos, bandas, X, ddref, es_mes, ipc, regla='parcial', polvora='escalones',
                 dca=0.0, meses_dca=60, retiro_anual_real=0.0, retiro_pct=0.0, ter=None, no_traspasables=(),
                 v0=408_000.0, pasos_ano=252, banda_cash_reset=False, es_anio=None):
    """X: matriz (T x n) de indices de rentabilidad total en el orden de 'pesos'.
       ipc: indice de precios en cada paso (para indexar las retiradas)."""
    nombres = list(pesos); nA = len(nombres)
    R = X[1:] / X[:-1]
    w_base = np.array([pesos[k] for k in nombres], float)
    if 'Cash' in nombres:
        ic = nombres.index('Cash'); otros = np.arange(nA) != ic
        w_base[otros] *= (100 - w_base[ic]) / w_base[otros].sum()
    w_base /= w_base.sum()
    if isinstance(bandas, dict):
        bnd = np.array([np.inf if bandas.get(k) is None else bandas[k] for k in nombres])
    else:
        bnd = np.full(nA, np.inf if bandas is None else bandas)
        if 'Cash' in nombres and not banda_cash_reset: bnd[nombres.index('Cash')] = np.inf
    ter = np.zeros(nA) if ter is None else np.array([ter.get(k, 0.0) for k in nombres])
    coste = (1 - ter) ** (1 / pasos_ano)
    nt = np.array([k in no_traspasables for k in nombres])

    T = len(X)
    vals = w_base * v0; base = vals.copy()            # base fiscal (coste medio)
    V = np.empty(T); V[0] = v0; nav = np.empty(T); nav[0] = 1.0
    impuestos = 0.0; ops = 0; meses = 0; ruina = None; retirado_real = 0.0; retiros = []; paso_prev = 0
    tgt_cache = {}

    def vender(k, x):
        """Vende x de k; devuelve el impuesto (y actualiza base)."""
        nonlocal impuestos
        if x <= 0 or vals[k] <= 0: return 0.0
        frac = min(x / vals[k], 1.0); b = base[k] * frac; base[k] -= b
        imp = TIPO_IMPUESTO * max(x - b, 0.0) if nt[k] else 0.0
        impuestos += imp
        return imp

    for t in range(1, T):
        vals = vals * R[t-1] * coste
        antes = vals.sum()
        nav[t] = nav[t-1] * antes / V[t-1] if V[t-1] > 0 else nav[t-1]
        if ruina is not None:
            V[t] = 0.0; vals[:] = 0; continue
        dd = ddref[t]
        clave = round(dd, 4) if polvora == 'interp' else (min(int(round(-dd*1e6)) // 50_000, 8) if dd < 0 else 0)
        tgt = tgt_cache.get(clave)
        if tgt is None: tgt = tgt_cache[clave] = objetivo_sv(w_base, nombres, dd, polvora)
        # Tabla 'escalones_dev': al cruzar un escalon NUEVO se pasa YA el cash a desarrollada
        if polvora == 'escalones_dev':
            paso = clave
            if paso > paso_prev:
                ic_, id_ = nombres.index('Cash'), nombres.index('RV_Desarrollada')
                x = min(0.02 * (paso - paso_prev) * vals.sum(), vals[ic_])
                if x > 0:
                    b = base[ic_] * x / vals[ic_]; base[ic_] -= b; base[id_] += b    # traspaso
                    vals[ic_] -= x; vals[id_] += x; ops += 1
            paso_prev = paso
        flujo_hoy = 0.0
        if es_mes[t]:
            meses += 1
            if meses <= meses_dca and dca:
                a = dca * ipc[t] / ipc[0]                                  # aportacion en euros reales
                k = np.argmin((vals/antes - tgt) / tgt); vals[k] += a; base[k] += a
            elif meses > meses_dca and (retiro_anual_real or retiro_pct):
                if retiro_pct: W = antes * retiro_pct / 12                # % del patrimonio actual
                else: W = retiro_anual_real / 12 * ipc[t] / ipc[0]       # euros nominales del mes
                retiros.append(W / (ipc[t] / ipc[0]))                    # en euros reales
                if W >= antes:
                    ruina = t; V[t] = 0.0; vals[:] = 0; continue
                while W > 1e-9:                                      # del mas sobreponderado
                    tot = vals.sum(); k = np.argmax((vals/tot - tgt) / tgt)
                    x = min(W, vals[k])
                    base[k] -= base[k] * (x / vals[k]) if vals[k] > 0 else 0   # sin impuesto (igual en todas)
                    vals[k] -= x; W -= x
                flujo_hoy = 1
        tot = vals.sum()
        if tot <= 0: V[t] = 0.0; continue
        dev = (vals/tot - tgt) / tgt
        if (es_anio[t] if regla == 'anual' else np.any(np.abs(dev) > bnd)):
            if regla in ('reset', 'anual'):
                imp = 0.0
                for k in range(nA):
                    exceso = vals[k] - tgt[k]*tot
                    if exceso > 0: imp += vender(k, exceso)
                    else: base[k] += -exceso
                tot -= imp; vals = tgt * tot; ops += 1
            else:
                for _ in range(30):
                    tot = vals.sum(); dev = (vals/tot - tgt) / tgt
                    fuera = np.where(np.abs(dev) > bnd)[0]
                    if len(fuera) == 0: break
                    i = fuera[np.argmax(np.abs(dev[fuera]))]
                    A = abs(vals[i] - tgt[i]*tot)
                    if dev[i] > 0:
                        imp = vender(i, A); vals[i] -= A; A -= imp
                        for k in np.argsort(dev):
                            if k == i or dev[k] >= 0 or A <= 1e-9: continue
                            x = min(tgt[k]*tot - vals[k], A); vals[k] += x; base[k] += x; A -= x; ops += 1
                        vals[i] += A; base[i] += A
                    else:
                        for k in np.argsort(-dev):
                            if k == i or dev[k] <= 0 or A <= 1e-9: continue
                            x = min(vals[k] - tgt[k]*tot, A); imp = vender(k, x)
                            vals[k] -= x; vals[i] += x - imp; base[i] += x - imp; A -= x; ops += 1
        V[t] = vals.sum()
    return dict(V=V, nav=nav, ruina=ruina, impuestos=impuestos, ops=ops, retiros=np.array(retiros))

def gasto_sostenible(pesos, bandas, X, ddref, es_mes, ipc, lo=0.0, hi=200_000.0, iters=14, **kw):
    """Maximo gasto anual REAL que no agota la cartera en todo el periodo (busqueda binaria)."""
    for _ in range(iters):
        m = (lo + hi) / 2
        r = simular_vida(pesos, bandas, X, ddref, es_mes, ipc, retiro_anual_real=m, **kw)
        if r['ruina'] is None: lo = m
        else: hi = m
    return lo

def gasto_perpetuo(pesos, bandas, X, ddref, es_mes, ipc, meses_dca=60, lo=0.0, hi=200_000.0, iters=14, **kw):
    """Maximo gasto anual REAL que deja, al final, al menos el patrimonio real que habia al jubilarse."""
    def conserva(m):
        r = simular_vida(pesos, bandas, X, ddref, es_mes, ipc, retiro_anual_real=m, meses_dca=meses_dca, **kw)
        if r['ruina'] is not None: return False, r
        real = r['V'] / (ipc / ipc[0]); ij = np.where(es_mes)[0][meses_dca]      # mes de la jubilacion
        return real[-1] >= real[ij], r
    for _ in range(iters):
        m = (lo + hi) / 2
        if conserva(m)[0]: lo = m
        else: hi = m
    return lo
