# -*- coding: utf-8 -*-
"""
========================================================================
ANALISIS 1+2: VENTANAS MOVILES y COMPARACION A IGUAL RIESGO
========================================================================
Reutiliza datos y ASUNCIONES de backtest.py (seccion 2: dividendos, tabla
de drawdown, pesos). Si cambias algo alli, este script lo hereda.

1) Ventanas moviles: en vez de UN unico camino (dic-2007 -> hoy), lanza el
   backtest empezando cada mes, con ventanas de 5 y 10 anos.
   OJO: las ventanas SE SOLAPAN. 10 anos dentro de 18,8 de datos son ~2
   observaciones independientes, no 100. Esto mide SENSIBILIDAD A LA FECHA
   DE INICIO, no una distribucion de futuros.

2) Igual riesgo: cada cartera se diluye con cash (BIL) hasta tener la MISMA
   volatilidad que la Cartera Permanente en esa ventana. Asi comparamos
   rentabilidad por unidad de riesgo, no carteras con riesgos distintos.
   (Mezcla con rebalanceo diario: idealizacion, sirve para comparar.)

Ejecutar:  python analisis_ventanas.py      (tarda ~1 minuto)
========================================================================
"""
import io, contextlib
import numpy as np

with contextlib.redirect_stdout(io.StringIO()):   # silencia la salida de backtest.py
    import backtest as B

# ----------------------------------------------------------------------
# 1. DATOS COMUNES (mismas fechas para todas las carteras -> comparables)
# ----------------------------------------------------------------------
FECHAS, P = B.alinear(B.NAMES)
TR = B.total_return(FECHAS, P, B.NAMES)
N = len(FECHAS)
iCASH = B.NAMES.index('Cash')

# Drawdown del indice de referencia vs su maximo de 52 semanas (calculado
# sobre TODO el historico, para que una ventana tenga su ano previo)
_ref = TR[:, B.NAMES.index('RV_Desarrollada')]
DDREF = np.array([_ref[t] / _ref[max(0, t-252):t+1].max() - 1 for t in range(N)])

# ----------------------------------------------------------------------
# 2. CARTERAS A COMPARAR  <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<
# ----------------------------------------------------------------------
PP_W = {'RV_Desarrollada': 25, 'Bonos_MediaDur': 25, 'Oro': 25, 'Cash': 25}
CARTERAS = {
    # nombre: (pesos, banda, polvora)
    'Sistema (15%+polvora)': (B.PESOS_SISTEMA, 0.15, True),
    'Sistema sin polvora':   (B.PESOS_SISTEMA, 0.15, False),
    'Cartera Permanente':    (PP_W, 0.35, False),
    '60/40 SPY/IEF':         ({'RV_Desarrollada': 60, 'Bonos_MediaDur': 40}, 0.10, False),
    'SP500':                 ({'RV_Desarrollada': 100}, None, False),
}
REFERENCIA_RIESGO = 'Cartera Permanente'   # todas se llevan a la vol de esta
VENTANAS_ANOS = [5, 10]

# ----------------------------------------------------------------------
# 3. MOTOR (misma logica que simular() de backtest.py, lag=0, pero sobre un
#    tramo [i0, i1] del historico)
# ----------------------------------------------------------------------
def simular_tramo(pesos, banda, polvora, i0, i1):
    nombres = list(pesos)
    cols = [B.NAMES.index(n) for n in nombres]
    X = TR[i0:i1+1, cols]
    dd = DDREF[i0:i1+1]
    w_base = np.array([pesos[n] for n in nombres], float); w_base /= w_base.sum()
    ic = nombres.index('Cash') if 'Cash' in nombres else None
    idev = nombres.index('RV_Desarrollada')
    iem = nombres.index('RV_Emergentes') if 'RV_Emergentes' in nombres else idev

    def objetivo(d):
        if not polvora: return w_base
        c = B.CASH_PUNTOS[0] if d >= 0 else (B.CASH_PUNTOS[-1] if d <= B.DD_PUNTOS[-1]
            else np.interp(d, B.DD_PUNTOS[::-1], B.CASH_PUNTOS[::-1]))
        w = w_base.copy(); dep = w_base[ic] - c; w[ic] = c
        if d > -0.20: w[idev] += dep*2/3; w[iem] += dep/3
        else: w[idev] += dep
        return w

    units = w_base / X[0]; pv = np.empty(len(X))
    for t in range(len(X)):
        vals = units * X[t]; tot = vals.sum(); pv[t] = tot
        if banda is not None:
            tgt = objetivo(dd[t])
            if np.any(np.abs((vals/tot - tgt) / tgt) > banda):
                units = tgt * tot / X[t]
    return pv

def metricas(pv, anos):
    cagr = (pv[-1]/pv[0])**(1/anos) - 1
    mdd = (pv / np.maximum.accumulate(pv) - 1).min()
    vol = np.diff(np.log(pv)).std() * np.sqrt(252)
    return cagr, mdd, vol

def diluir(pv, cash, vol_obj):
    """Mezcla cartera + cash (rebalanceo diario) para tener volatilidad vol_obj."""
    rp = pv[1:]/pv[:-1] - 1; rc = cash[1:]/cash[:-1] - 1
    vol_p = np.diff(np.log(pv)).std() * np.sqrt(252)
    x = vol_obj / vol_p                      # x>1 implicaria apalancarse
    return np.concatenate([[1.0], np.cumprod(1 + x*rp + (1-x)*rc)]), x

# ----------------------------------------------------------------------
# 4. VENTANAS MOVILES (inicio el primer dia habil de cada mes)
# ----------------------------------------------------------------------
inicios_mes = [i for i in range(1, N) if FECHAS[i].month != FECHAS[i-1].month]
if FECHAS[0].day <= 15: inicios_mes = [0] + inicios_mes

def fin_de(i0, anos):
    f = FECHAS[i0]; objetivo_fecha = f.replace(year=f.year + anos)
    j = np.searchsorted(np.array(FECHAS), objetivo_fecha)
    return j if j < N else None

resultados = {}   # (anos) -> lista de dicts por ventana
for anos in VENTANAS_ANOS:
    filas = []
    for i0 in inicios_mes:
        i1 = fin_de(i0, anos)
        if i1 is None: break
        yrs = (FECHAS[i1] - FECHAS[i0]).days / 365.25
        cash = TR[i0:i1+1, iCASH] / TR[i0, iCASH]
        cash_cagr = (cash[-1])**(1/yrs) - 1
        pvs = {k: simular_tramo(*v, i0, i1) for k, v in CARTERAS.items()}
        vol_ref = metricas(pvs[REFERENCIA_RIESGO], yrs)[2]
        fila = {'inicio': FECHAS[i0]}
        for k, pv in pvs.items():
            c, m, v = metricas(pv, yrs)
            pvd, x = diluir(pv, cash, vol_ref)
            cd, md, _ = metricas(pvd, yrs)
            fila[k] = dict(cagr=c, mdd=m, vol=v, sharpe=(c - cash_cagr)/v,
                           calmar=c/-m, cagr_ir=cd, mdd_ir=md, x=x)
        filas.append(fila)
    resultados[anos] = filas

# ----------------------------------------------------------------------
# 5. INFORME
# ----------------------------------------------------------------------
def pct(x): return f"{x*100:6.1f}%"

for anos, filas in resultados.items():
    n = len(filas)
    print("=" * 92)
    print(f"VENTANAS DE {anos} ANOS: {n} inicios mensuales, de {filas[0]['inicio']} a {filas[-1]['inicio']}"
          f"  (~{(FECHAS[-1]-FECHAS[0]).days/365.25/anos:.1f} ventanas independientes)")
    print("=" * 92)
    print(f"{'':<24}{'--------- CAGR ---------':>26}{'--- MaxDD ---':>16}{'Vol':>8}{'Sharpe':>8}"
          f"{'CAGR a igual riesgo':>22}")
    print(f"{'':<24}{'peor':>8}{'mediana':>9}{'mejor':>9}{'peor':>8}{'mediana':>8}{'med':>8}{'med':>8}"
          f"{'peor':>8}{'mediana':>8}{'x':>6}")
    for k in CARTERAS:
        g = lambda c: np.array([f[k][c] for f in filas])
        c, m, v, s, ci, x = g('cagr'), g('mdd'), g('vol'), g('sharpe'), g('cagr_ir'), g('x')
        print(f"{k:<24}{pct(c.min()):>8}{pct(np.median(c)):>9}{pct(c.max()):>9}"
              f"{pct(m.min()):>8}{pct(np.median(m)):>8}{pct(np.median(v)):>8}{np.median(s):>8.2f}"
              f"{pct(ci.min()):>8}{pct(np.median(ci)):>8}{np.median(x):>6.2f}")

    # Duelos directos ventana a ventana
    print("\n  % de ventanas en que el SISTEMA (15%+polvora) gana a...")
    s = 'Sistema (15%+polvora)'
    for rival in ['Cartera Permanente', '60/40 SPY/IEF', 'Sistema sin polvora']:
        gana_cagr = np.mean([f[s]['cagr'] > f[rival]['cagr'] for f in filas])
        gana_ir = np.mean([f[s]['cagr_ir'] > f[rival]['cagr_ir'] for f in filas])
        gana_dd = np.mean([f[s]['mdd'] > f[rival]['mdd'] for f in filas])
        print(f"    {rival:<22} en CAGR: {gana_cagr:5.0%}   a igual riesgo: {gana_ir:5.0%}"
              f"   en MaxDD (menos caida): {gana_dd:5.0%}")

    # Dependencia de la fecha de inicio: por ano de inicio
    print(f"\n  CAGR mediano por ano de inicio (ventanas de {anos} anos):")
    print(f"    {'Inicio':<8}" + "".join(f"{k[:18]:>20}" for k in CARTERAS))
    for y in sorted({f['inicio'].year for f in filas}):
        sub = [f for f in filas if f['inicio'].year == y]
        print(f"    {y:<8}" + "".join(f"{pct(np.median([f[k]['cagr'] for f in sub])):>20}" for k in CARTERAS))
    print()

# ----------------------------------------------------------------------
# 6. GRAFICO: CAGR por fecha de inicio (bruto y a igual riesgo)
# ----------------------------------------------------------------------
try:
    import matplotlib; matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    colores = {'Sistema (15%+polvora)': '#2a6fdb', 'Sistema sin polvora': '#8fb3ee',
               'Cartera Permanente': '#e0812d', '60/40 SPY/IEF': '#3a9e6b', 'SP500': '#9a9a9a'}
    fig, ejes = plt.subplots(len(VENTANAS_ANOS), 2, figsize=(13, 4.2*len(VENTANAS_ANOS)), sharex='row')
    for fila_ax, anos in zip(np.atleast_2d(ejes), VENTANAS_ANOS):
        filas = resultados[anos]; xs = [f['inicio'] for f in filas]
        for ax, clave, titulo in [(fila_ax[0], 'cagr', 'CAGR bruto'),
                                  (fila_ax[1], 'cagr_ir', 'CAGR a igual riesgo (vol de la CP)')]:
            for k in CARTERAS:
                ax.plot(xs, [f[k][clave]*100 for f in filas], color=colores[k], lw=2 if 'Sistema (' in k or 'Perm' in k else 1.2, label=k)
            ax.axhline(0, color='#444', lw=0.8)
            ax.set_title(f"{titulo} - ventanas de {anos} anos", fontsize=11, loc='left')
            ax.set_ylabel('% anual'); ax.grid(alpha=0.25); ax.spines[['top', 'right']].set_visible(False)
        fila_ax[1].set_ylim(fila_ax[0].get_ylim())  # misma escala en ambos paneles
    np.atleast_2d(ejes)[0, 0].legend(fontsize=8, frameon=False)
    fig.supxlabel('Fecha de inicio de la ventana')
    fig.tight_layout(); fig.savefig('ventanas_moviles.png', dpi=130)
    print("Grafico guardado en ventanas_moviles.png")
except ImportError:
    print("(sin matplotlib: no hay grafico)")
