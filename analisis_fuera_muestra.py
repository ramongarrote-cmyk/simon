# -*- coding: utf-8 -*-
"""
========================================================================
PRUEBA 1: FUERA DE MUESTRA 1972-2007 (datos mensuales, USD)
========================================================================
Tu sistema real (pesos, bandas, regla parcial, polvora en escalones) contra
la Cartera Permanente y un 60/40, en un periodo que NO se uso para disenarlo
y que incluye el escenario para el que esta pensado: inflacion alta (70s).

Sin aportaciones ni TER: es un test de la ESTRATEGIA, no de tu bolsillo.
Bandas revisadas a fin de mes (no a diario): no hay datos diarios.
Ver limitaciones de proxys en datos_largos.py (EM = USA, TIPS = letras...).

Ejecutar: python analisis_fuera_muestra.py
========================================================================
"""
import numpy as np
import motor as M
import datos_largos as DL

# --- inyectar las series mensuales en el motor ---
f, cols = DL.construir()
ref = cols['RV_Desarrollada']
dd = np.array([ref[t] / ref[max(0, t-12):t+1].max() - 1 for t in range(len(f))])   # max 12 meses
M._cache['LARGO'] = (f, cols, dd, np.ones(len(f), bool))

CP_L = {'RV_Desarrollada': 25, 'Bono_Largo': 25, 'Oro': 25, 'Cash': 25}
CP_7 = {'RV_Desarrollada': 25, 'Bonos_MediaDur': 25, 'Oro': 25, 'Cash': 25}
CARTERAS = {
    'Tu sistema real':     dict(pesos=M.PESOS_REALES, bandas=M.BANDAS_REALES, regla='parcial', polvora='escalones'),
    'Sistema sin polvora': dict(pesos=M.PESOS_REALES, bandas=M.BANDAS_REALES, regla='parcial', polvora=None),
    'CP clasica (20a)':    dict(pesos=CP_L, bandas=0.35, regla='reset', polvora=None, banda_cash_reset=True),
    'CP bonos 7a':         dict(pesos=CP_7, bandas=0.35, regla='reset', polvora=None, banda_cash_reset=True),
    '60/40':               dict(pesos={'RV_Desarrollada': 60, 'Bonos_MediaDur': 40}, bandas=0.10,
                                regla='reset', polvora=None),
}

def idx(aaaamm):
    y, m = int(aaaamm[:4]), int(aaaamm[5:7])
    return next(i for i, d in enumerate(f) if d.year == y and d.month == m)

def correr(cfg, i0, i1):
    c = dict(cfg); p = c.pop('pesos'); b = c.pop('bandas')
    return M.simular(p, b, divisa='LARGO', i0=i0, i1=i1, v0=100.0, **c)

def met(r, i0, i1):
    nav = r['nav']; ret = nav[1:] / nav[:-1] - 1
    rf = cols['Cash'][i0+1:i1+1] / cols['Cash'][i0:i1] - 1
    yrs = (i1 - i0) / 12
    vol = ret.std() * np.sqrt(12)
    return dict(cagr=nav[-1]**(1/yrs) - 1, vol=vol,
                sharpe=(ret - rf).mean() * 12 / vol,
                mdd=(nav / np.maximum.accumulate(nav) - 1).min(),
                ops=r['ops'] / yrs)

def pct(x): return f"{x*100:6.1f}%"

TRAMOS = [('FUERA DE MUESTRA 1972-2007', '1972-01', '2007-12'),
          ('  70s: estanflacion 1972-1981', '1972-01', '1981-12'),
          ('  80s-90s: desinflacion 1982-1999', '1982-01', '1999-12'),
          ('  2000-2007: .com + boom materias primas', '2000-01', '2007-12'),
          ('CONTROL: mismos proxys 2008-2025', '2008-01', '2025-12'),
          ('TODO 1972-2025', '1972-01', '2025-12')]

for titulo, a, b in TRAMOS:
    i0, i1 = idx(a) - 1, idx(b)
    print("=" * 84); print(titulo); print("=" * 84)
    print(f"{'':<22}{'CAGR':>8}{'Vol':>8}{'Sharpe':>8}{'MaxDD':>9}{'Ops/a':>7}")
    for k, cfg in CARTERAS.items():
        m = met(correr(cfg, i0, i1), i0, i1)
        print(f"{k:<22}{pct(m['cagr']):>8}{pct(m['vol']):>8}{m['sharpe']:>8.2f}{pct(m['mdd']):>9}{m['ops']:>7.1f}")
    print()

# --- Ventanas moviles de 10 anos: ¿en que % gana tu sistema en Sharpe? ---
for titulo, a, b in [('1972-2007 (fuera de muestra)', '1972-01', '2007-12'),
                     ('1972-2025 (todo)', '1972-01', '2025-12')]:
    ia, ib = idx(a) - 1, idx(b)
    res = {k: [] for k in CARTERAS}
    for i0 in range(ia, ib - 120 + 1):
        for k, cfg in CARTERAS.items():
            res[k].append(met(correr(cfg, i0, i0 + 120), i0, i0 + 120))
    n = len(res['Tu sistema real'])
    print("=" * 84)
    print(f"VENTANAS DE 10 ANOS {titulo}: {n} inicios (~{(ib-ia)/120:.1f} independientes)")
    print("=" * 84)
    print(f"{'':<22}{'Sharpe peor':>12}{'mediana':>9}{'CAGR peor':>11}{'mediana':>9}{'MaxDD peor':>12}")
    for k in CARTERAS:
        s = np.array([x['sharpe'] for x in res[k]]); c = np.array([x['cagr'] for x in res[k]])
        d = np.array([x['mdd'] for x in res[k]])
        print(f"{k:<22}{s.min():>12.2f}{np.median(s):>9.2f}{pct(c.min()):>11}{pct(np.median(c)):>9}{pct(d.min()):>12}")
    print("  % de ventanas en que TU SISTEMA gana en Sharpe a:")
    for rival in ['CP clasica (20a)', 'CP bonos 7a', '60/40', 'Sistema sin polvora']:
        p = np.mean([x['sharpe'] > y['sharpe'] for x, y in zip(res['Tu sistema real'], res[rival])])
        pc = np.mean([x['cagr'] > y['cagr'] for x, y in zip(res['Tu sistema real'], res[rival])])
        print(f"    {rival:<22} Sharpe {p:4.0%}   (CAGR {pc:4.0%})")
    print()

# --- Diagnostico: ¿diversifican tus bloques cuando cae la bolsa? (1972-2007) ---
i0, i1 = idx('1972-01') - 1, idx('2007-12')
r = {k: cols[k][i0+1:i1+1] / cols[k][i0:i1] - 1 for k in
     ['RV_Desarrollada', 'Small_Caps', 'Value', 'Infraestructura', 'REIT', 'Metales', 'Oro',
      'Commodities', 'Bonos_MediaDur', 'Bono_Largo', 'Cash']}
malo = r['RV_Desarrollada'] < np.quantile(r['RV_Desarrollada'], 0.10)
print("=" * 84)
print("1972-2007: rentabilidad media en el 10% de PEORES MESES de la bolsa, y correlacion con la bolsa")
print("=" * 84)
for k, x in r.items():
    print(f"  {k:<18}{pct(x[malo].mean()):>8}   corr {np.corrcoef(x, r['RV_Desarrollada'])[0,1]:5.2f}")
