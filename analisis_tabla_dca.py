# -*- coding: utf-8 -*-
"""
Tabla de drawdown con recarga por DCA (propuesta de Ramon, 11-dic-2026). Reglas PRE-REGISTRADAS:

  A) 30/25/25/20 (RV/Oro/RF/Cash) estatica. DCA mensual a la pata mas infraponderada; rebalanceo anual.
  B) 30/25/20/25 + tabla 25 -> 9: por cada -5 % del MSCI World frente a su maximo de 52 semanas el
     objetivo de cash baja 2 pt (max. 8 escalones, -40 %). Al cruzar un escalon NUEVO se traspasa ya
     ese cash a RV. Recarga: el DCA va a la pata mas infraponderada frente al objetivo DINAMICO (el que
     marca la tabla ese dia) y el rebalanceo anual lleva a ese mismo objetivo dinamico.
  C) Igual que B con tabla 25 -> 4 (2,625 pt por escalon).
  D) Igual que B pero el rebalanceo anual vuelve al 25 % FIJO (control: deshace la tabla).

Situacion de Ramon: 410.000 EUR, 4.000 EUR/mes durante 60 meses y despues nada. Oro no traspasable
(21 % sobre la plusvalia al venderlo); fondos de RV, RF y monetario traspasables (sin impuestos).
Datos: EUR diario 2001-2026 (MSCI World EUR, oro EUR, Vanguard 20+ real desde 2018 y sintetico antes,
monetario) y largos mensuales 1972-2026 (USD con Tesoro 20a; EUR marco/euro con Bund 10a).
"""
import os
from datetime import date
import numpy as np

RAIZ = os.path.dirname(os.path.abspath(__file__))
TIPO = 0.21
V0, DCA, MESES_DCA = 410_000.0, 4_000.0, 60
ORDEN = ['RV', 'Oro', 'RF', 'Cash']

CASOS = {
    'A 30/25/25/20 estatica':        dict(base=(30, 25, 25, 20), paso=0.0,     reb='dinamico'),
    'B 25->9, reb. dinamico':        dict(base=(30, 25, 20, 25), paso=0.02,    reb='dinamico'),
    'C 25->4, reb. dinamico':        dict(base=(30, 25, 20, 25), paso=0.02625, reb='dinamico'),
    'D 25->9, reb. al 25 fijo':      dict(base=(30, 25, 20, 25), paso=0.02,    reb='fijo'),
}

def simular(X, dd, es_mes, es_anio, ter, pa, base, paso, reb, v0=V0, dca=DCA, meses_dca=MESES_DCA):
    """X: (T x 4) indices en el orden ORDEN. Devuelve valor, nav (TWR), impuestos, despliegues, peso de cash."""
    w0 = np.array(base, float) / 100
    coste = (1 - np.array([ter[k] for k in ORDEN])) ** (1 / pa)
    R = X[1:] / X[:-1]; T = len(X)
    vals = w0 * v0; bas = vals.copy()
    V = np.empty(T); V[0] = v0; nav = np.empty(T); nav[0] = 1.0; wc = np.empty(T); wc[0] = w0[3]
    imp_tot = 0.0; despl = 0; meses = 0; ant = 0; aport = 0.0

    def objetivo(e):
        w = w0.copy(); w[3] -= paso * e; w[0] += paso * e; return w

    for t in range(1, T):
        vals = vals * R[t-1] * coste
        antes = vals.sum(); nav[t] = nav[t-1] * antes / V[t-1]
        e = min(int(round(-dd[t] * 1e6)) // 50_000, 8) if (paso and dd[t] < 0) else 0
        if e > ant:                                         # escalon nuevo: cash -> RV ya, HASTA el objetivo de la tabla
            x = max(0.0, vals[3] - (w0[3] - paso * e) * antes)  # (si ya esta por debajo, no se despliega mas)
            if x > 0:
                b = bas[3] * x / vals[3]; bas[3] -= b; bas[0] += b; vals[3] -= x; vals[0] += x; despl += 1
        ant = e
        tgt = objetivo(e)
        if es_mes[t]:
            meses += 1
            if meses <= meses_dca:
                k = int(np.argmin((vals / vals.sum() - tgt) / tgt)); vals[k] += dca; bas[k] += dca; aport += dca
        if es_anio[t]:
            obj = tgt if reb == 'dinamico' else w0
            tot = vals.sum(); imp = 0.0
            for k in range(4):
                ex = vals[k] - obj[k] * tot
                if ex > 0:
                    fr = ex / vals[k]; b = bas[k] * fr; bas[k] -= b
                    if ORDEN[k] == 'Oro': imp += TIPO * max(ex - b, 0.0)
                else: bas[k] += -ex
            tot -= imp; imp_tot += imp; vals = obj * tot
        V[t] = vals.sum(); wc[t] = vals[3] / V[t]
    return dict(V=V, nav=nav, imp=imp_tot, despl=despl, wc=wc, aport=aport)

def metricas(r, f, cash, pa):
    nav, V = r['nav'], r['V']; y = (f[-1] - f[0]).days / 365.25
    rr = nav[1:] / nav[:-1] - 1; rc = cash[1:] / cash[:-1] - 1; vol = rr.std() * np.sqrt(pa)
    caida_eur = (V - np.maximum.accumulate(V)).min()
    return dict(twr=nav[-1] ** (1 / y) - 1, mdd=(nav / np.maximum.accumulate(nav) - 1).min(), vol=vol,
                sh=(rr - rc).mean() * pa / vol, fin=V[-1], caida=caida_eur, imp=r['imp'], despl=r['despl'],
                cmin=r['wc'].min(), bajo5=np.mean(r['wc'] < 0.05))

def bloque(titulo, cols, f, dd, es_mes, es_anio, cash, ter, pa, paso_vent):
    X = np.column_stack([cols[k] / cols[k][0] for k in ORDEN])
    print(f"\n{titulo}\n" + "=" * len(titulo))
    print(f"{'':<28}{'TWR':>7}{'Vol':>7}{'Sharpe':>7}{'MaxDD':>8}{'Final':>11}{'Peor caida EUR':>16}"
          f"{'Impuestos':>11}{'Despl.':>7}{'Cash min':>9}{'%t cash<5':>10}")
    res = {}
    for nom, c in CASOS.items():
        r = simular(X, dd, es_mes, es_anio, ter, pa, **c); m = metricas(r, f, cash, pa); res[nom] = r
        print(f"{nom:<28}{m['twr']:7.2%}{m['vol']:7.1%}{m['sh']:7.2f}{m['mdd']:8.1%}{m['fin']/1e3:9.0f}k"
              f"{m['caida']/1e3:14.0f}k{m['imp']/1e3:9.1f}k{m['despl']:7d}{m['cmin']:9.1%}{m['bajo5']:10.1%}")
    # ventanas de 10 anos: cada una empieza con 410k y 60 meses de DCA
    L = 10 * pa; ini = range(0, len(f) - L, paso_vent); fin = {k: [] for k in CASOS}; mdd = {k: [] for k in CASOS}
    for i in ini:
        sl = slice(i, i + L + 1)
        for nom, c in CASOS.items():
            r = simular(X[sl], dd[sl], es_mes[sl], es_anio[sl], ter, pa, **c)
            fin[nom].append(r['V'][-1]); mdd[nom].append((r['nav'] / np.maximum.accumulate(r['nav']) - 1).min())
    A = np.array(fin['A 30/25/25/20 estatica'])
    print(f"\nVentanas de 10 anos ({len(A)}): patrimonio final frente a A, y peor MaxDD")
    for nom in CASOS:
        x = np.array(fin[nom]); d = x / A - 1
        extra = '' if nom.startswith('A') else f"  gana a A {np.mean(d > 0):4.0%}  dif. mediana {np.median(d):+6.1%}  peor {d.min():+6.1%}  mejor {d.max():+6.1%}"
        print(f"  {nom:<28} final mediano {np.median(x)/1e3:6.0f}k  MaxDD peor {min(mdd[nom]):6.1%}{extra}")
    return res

# ---------------------------------------------------------------- EUR diario 2001-2026
nsA = {'__file__': os.path.join(RAIZ, 'analisis_rf20_real.py')}
exec(open(nsA['__file__'], encoding='utf-8').read().split("CAR = {")[0], nsA)
F, world, oro, cash, dd, anio = (nsA[x] for x in ('F', 'world', 'oro', 'cash', 'dd', 'anio'))
rf = nsA['rf_serie'](20, 0.0)
mes = np.array([t > 0 and F[t].month != F[t-1].month for t in range(len(F))])
ter_d = {'RV': .0012, 'Oro': .0012 - .0040, 'RF': 0.0, 'Cash': .0010}   # RF ya neta (NAV real / sintetico con TER)
resE = bloque(f"EUR diario {F[0]} a {F[-1]} (MSCI World EUR, oro EUR, Vanguard 20+, monetario)",
              {'RV': world, 'Oro': oro, 'RF': rf, 'Cash': cash}, F, dd, mes, anio, cash, ter_d, 252, 21)

fa = np.array(F)
print("\nEpisodios (TWR de la cartera):")
EP = [('2001-03', date(2000, 12, 29), date(2003, 3, 12)), ('2008', date(2007, 10, 31), date(2009, 3, 9)),
      ('rebote 09-10', date(2009, 3, 9), date(2010, 12, 31)), ('COVID', date(2020, 2, 19), date(2020, 3, 23)),
      ('2022', date(2021, 12, 31), date(2022, 10, 12)), ('2022-hoy', date(2021, 12, 31), F[-1])]
print(f"  {'':<28}" + "".join(f"{e[0]:>14}" for e in EP))
for nom, r in resE.items():
    print(f"  {nom:<28}" + "".join(f"{r['nav'][min(int(np.searchsorted(fa, b)), len(F)-1)]/r['nav'][int(np.searchsorted(fa, a))]-1:14.1%}" for _, a, b in EP))

# ---------------------------------------------------------------- largos mensuales 1972-2026
nsL = {'__file__': os.path.join(RAIZ, 'analisis_cp_largo.py')}
exec(open(nsL['__file__'], encoding='utf-8').read().split('# CARTERAS')[0], nsL)
fm = nsL['fechas_m']
ter_m = {'RV': .0012, 'Oro': .0012, 'RF': .0012, 'Cash': .0010}
for clave, nota in (('USD 1972-2026 (mensual)', 'bolsa USA, Tesoro 20a, oro, letras'),
                    ('EUR 1972-2026 (mensual, marco/euro)', 'bolsa USA en EUR, Bund 10a, oro EUR, interbancario DE')):
    S = nsL['SERIES'][clave]
    cols = {'RV': S['RV_Desarrollada'], 'Oro': S['Oro'], 'RF': S['Bono_Largo'], 'Cash': S['Cash']}
    cols = {k: np.concatenate([[1.0], np.cumprod(1 + v)]) for k, v in cols.items()}
    ref = cols['RV']; ddm = np.array([ref[t] / ref[max(0, t-12):t+1].max() - 1 for t in range(len(fm))])
    es_m = np.array([t > 0 for t in range(len(fm))]); es_a = np.array([t > 0 and d.month == 1 for t, d in enumerate(fm)])
    bloque(f"{clave}: {nota}", cols, fm, ddm, es_m, es_a, cols['Cash'], ter_m, 12, 1)
