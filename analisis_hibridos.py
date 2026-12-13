# -*- coding: utf-8 -*-
"""
========================================================================
EXPERIMENTO PRE-REGISTRADO: 3 HIBRIDOS CP + SISTEMA (6-oct-2026)
========================================================================
Candidatos fijados ANTES de ver resultados. NO se retocan segun salgan.

                         H1 CP+polvora   H2 CP+crecimiento   H3 sistema depurado
  Bolsa desarrollada          25               30                 35*
  Bolsa emergentes             -               10                 10*
  Bonos largos                25               20                  8
  Bonos ligados inflacion      -                -                  7
  Oro / Metales            25 oro           15 oro             12 metales (5:2)
  Commodities                  -                5                  8
  Cash (tabla polvora)        25               20                 20
  (*) "45 bolsa global" -> 35 desarrollada + 10 emergentes, mismo reparto que H2

Detalles de implementacion fijados antes de ejecutar:
  - Mecanica de TU sistema en los tres: regla parcial, bandas 15% bolsa/bonos,
    20% metales/commodities, cash sin banda, tabla de polvora en escalones
    (en H1, sin emergentes, lo liberado va todo a bolsa desarrollada).
  - TER (EUR): fondos indexados ~0,20% bolsa, 0,15% bonos largos, ETC oro 0,20%.

Se prueban en: (A) 1972-2025 mensual USD  y  (B) 2008-2026 diario EUR con
aportaciones (4.000/mes x 5 anos) y TER, frente a tu sistema real y la CP.
========================================================================
"""
import numpy as np
import motor as M
import datos_largos as DL

H1 = {'RV_Desarrollada': 25, 'Bono_Largo': 25, 'Oro': 25, 'Cash': 25}
H2 = {'RV_Desarrollada': 30, 'RV_Emergentes': 10, 'Bono_Largo': 20, 'Oro': 15, 'Commodities': 5, 'Cash': 20}
H3 = {'RV_Desarrollada': 35, 'RV_Emergentes': 10, 'Bono_Largo': 8, 'Bonos_Inflacion': 7,
      'Metales': 12, 'Commodities': 8, 'Cash': 20}
BANDAS_H = {'RV_Desarrollada': .15, 'RV_Emergentes': .15, 'Bono_Largo': .15, 'Bonos_Inflacion': .15,
            'Oro': .20, 'Metales': .20, 'Commodities': .20, 'Cash': None}
CP_L = {'RV_Desarrollada': 25, 'Bono_Largo': 25, 'Oro': 25, 'Cash': 25}

CARTERAS = {
    'Tu sistema real':  dict(pesos=M.PESOS_REALES, bandas=M.BANDAS_REALES, regla='parcial', polvora='escalones'),
    'CP clasica (20a)': dict(pesos=CP_L, bandas=0.35, regla='reset', polvora=None, banda_cash_reset=True),
    'H1 CP+polvora':    dict(pesos=H1, bandas=BANDAS_H, regla='parcial', polvora='escalones'),
    'H2 CP+crecim.':    dict(pesos=H2, bandas=BANDAS_H, regla='parcial', polvora='escalones'),
    'H3 sist.depurado': dict(pesos=H3, bandas=BANDAS_H, regla='parcial', polvora='escalones'),
}
HS = ['H1 CP+polvora', 'H2 CP+crecim.', 'H3 sist.depurado']

def pct(x): return f"{x*100:6.1f}%"
def eur(x): return f"{x/1000:6.0f}k"

def correr(cfg, divisa, i0, i1, **extra):
    c = dict(cfg); p = c.pop('pesos'); b = c.pop('bandas')
    return M.simular(p, b, divisa=divisa, i0=i0, i1=i1, **c, **extra)

# ======================================================================
# (A) 1972-2025 MENSUAL USD
# ======================================================================
f, cols = DL.construir()
ref = cols['RV_Desarrollada']
dd = np.array([ref[t] / ref[max(0, t-12):t+1].max() - 1 for t in range(len(f))])
M._cache['LARGO'] = (f, cols, dd, np.ones(len(f), bool))

def idx(a):
    y, m = int(a[:4]), int(a[5:7]); return next(i for i, d in enumerate(f) if d.year == y and d.month == m)

def met_m(r, i0, i1):
    nav = r['nav']; ret = nav[1:]/nav[:-1] - 1
    rf = cols['Cash'][i0+1:i1+1] / cols['Cash'][i0:i1] - 1
    yrs = (i1 - i0)/12; vol = ret.std()*np.sqrt(12)
    return dict(cagr=nav[-1]**(1/yrs) - 1, vol=vol, sharpe=(ret - rf).mean()*12/vol,
                mdd=(nav/np.maximum.accumulate(nav) - 1).min(), ops=r['ops']/yrs)

print("#" * 90); print("(A) 1972-2025, MENSUAL, USD (proxys: ver datos_largos.py)"); print("#" * 90)
TRAMOS = [('1972-2025 completo', '1972-01', '2025-12'), ('70s estanflacion', '1972-01', '1981-12'),
          ('1982-1999 desinflacion', '1982-01', '1999-12'), ('2000-2007', '2000-01', '2007-12'),
          ('2008-2025', '2008-01', '2025-12')]
print(f"{'Sharpe (CAGR / MaxDD)':<20}" + "".join(f"{t[0]:>26}" for t in TRAMOS[:3]))
filas = {}
for k, cfg in CARTERAS.items():
    filas[k] = []
    for _, a, b in TRAMOS:
        i0, i1 = idx(a) - 1, idx(b); filas[k].append(met_m(correr(cfg, 'LARGO', i0, i1, v0=100.0), i0, i1))
for bloque in (slice(0, 3), slice(3, 5)):
    if bloque.start: print(f"\n{'':<20}" + "".join(f"{t[0]:>26}" for t in TRAMOS[bloque]))
    for k in CARTERAS:
        print(f"{k:<20}" + "".join(f"{m['sharpe']:>9.2f} ({pct(m['cagr']).strip()}/{pct(m['mdd']).strip()})"
                                    .rjust(26) for m in filas[k][bloque]))

ia, ib = idx('1972-01') - 1, idx('2025-12')
res = {k: [] for k in CARTERAS}
for i0 in range(ia, ib - 120 + 1):
    for k, cfg in CARTERAS.items():
        res[k].append(met_m(correr(cfg, 'LARGO', i0, i0+120, v0=100.0), i0, i0+120))
print(f"\nVentanas de 10 anos 1972-2025: {len(res['CP clasica (20a)'])} inicios (~5,4 independientes)")
print(f"{'':<20}{'Sharpe peor':>12}{'mediana':>9}{'CAGR peor':>11}{'mediana':>9}{'MaxDD peor':>12}{'Ops/a':>7}")
for k in CARTERAS:
    g = lambda c: np.array([x[c] for x in res[k]])
    print(f"{k:<20}{g('sharpe').min():>12.2f}{np.median(g('sharpe')):>9.2f}{pct(g('cagr').min()):>11}"
          f"{pct(np.median(g('cagr'))):>9}{pct(g('mdd').min()):>12}{np.median(g('ops')):>7.1f}")
print("  % de ventanas en que cada hibrido gana en Sharpe (y en CAGR) a:")
for h in HS:
    s = "    " + f"{h:<18}"
    for rival in ['Tu sistema real', 'CP clasica (20a)']:
        ps = np.mean([x['sharpe'] > y['sharpe'] for x, y in zip(res[h], res[rival])])
        pc = np.mean([x['cagr'] > y['cagr'] for x, y in zip(res[h], res[rival])])
        s += f"  vs {rival}: {ps:4.0%} ({pc:4.0%})"
    print(s)

# ======================================================================
# (B) 2008-2026 DIARIO EUR, APORTACIONES Y TER
# ======================================================================
TER_H = {'RV_Desarrollada': .0020, 'RV_Emergentes': .0020, 'Bono_Largo': .0015, 'Bonos_Inflacion': .0010,
         'Oro': .0020, 'Metales': .0020, 'Commodities': .0045, 'Cash': .0015}
PROXY = M.TER_PROXY | {'Oro': .0040, 'Bono_Largo': 0.0}
ter_h = lambda p: {n: max(0.0, TER_H[n] - PROXY.get(n, 0.0)) for n in p}
_ter_cp = M.TER_CP_FONDO - (0.0009 + 0.0040)/4
TER = {'Tu sistema real': M.ter_extra(M.PESOS_REALES), 'CP clasica (20a)': {n: _ter_cp for n in CP_L},
       'H1 CP+polvora': ter_h(H1), 'H2 CP+crecim.': ter_h(H2), 'H3 sist.depurado': ter_h(H3)}

fe = M.datos('EUR')[0]; N = len(fe); fa = np.array(fe); cash_eur = M.datos('EUR')[1]['Cash']
print("\n" + "#" * 90)
print(f"(B) {fe[0]} a {fe[-1]}, DIARIO, EUR, 408k + 4.000/mes x 5 anos, con TER"); print("#" * 90)
print(f"{'':<20}{'TWR':>7}{'MaxDD':>8}{'Vol':>7}{'Final':>9}{'Peor caida EUR':>16}{'Ops/a':>7}")
for k, cfg in CARTERAS.items():
    m = M.metricas(correr(cfg, 'EUR', 0, None, dca=M.DCA_MES, ter=TER[k]))
    print(f"{k:<20}{pct(m['twr'])}{pct(m['mdd']):>8}{pct(m['vol']):>7}{eur(m['final']):>9}"
          f"{eur(m['perdida_eur']):>16}{m['ops_ano']:>7.1f}")

res = {k: [] for k in CARTERAS}; navs_all = []
inicios = [i for i in range(N) if i == 0 or fe[i].month != fe[i-1].month]
for i0 in inicios:
    i1 = int(np.searchsorted(fa, fe[i0].replace(year=fe[i0].year + 10)))
    if i1 >= N: break
    navs = {}
    for k, cfg in CARTERAS.items():
        r = correr(cfg, 'EUR', i0, i1, dca=M.DCA_MES, ter=TER[k]); m = M.metricas(r)
        res[k].append(m); navs[k] = r['nav']
    c = cash_eur[i0:i1+1]; rc = c[1:]/c[:-1] - 1; yrs = (fe[i1]-fe[i0]).days/365.25
    vref = res['CP clasica (20a)'][-1]['vol']
    for k, nv in navs.items():
        rp = nv[1:]/nv[:-1] - 1; x = vref / res[k][-1]['vol']
        res[k][-1]['twr_ir'] = np.prod(1 + x*rp + (1-x)*rc)**(1/yrs) - 1
print(f"\nVentanas de 10 anos (5 aportando + 5 sin aportar): {len(res['CP clasica (20a)'])} inicios (~1,9 indep.)")
print(f"{'':<20}{'Final peor':>11}{'mediana':>9}{'Peor caida EUR':>16}{'MaxDD peor':>12}{'TWR ig.riesgo':>15}")
for k in CARTERAS:
    g = lambda c: np.array([x[c] for x in res[k]])
    print(f"{k:<20}{eur(g('final').min()):>11}{eur(np.median(g('final'))):>9}{eur(g('perdida_eur').min()):>16}"
          f"{pct(g('mdd').min()):>12}{pct(np.median(g('twr_ir'))):>15}")
print("  % de ventanas en que cada hibrido gana en patrimonio final (y a igual riesgo) a:")
for h in HS:
    s = "    " + f"{h:<18}"
    for rival in ['Tu sistema real', 'CP clasica (20a)']:
        pf = np.mean([x['final'] > y['final'] for x, y in zip(res[h], res[rival])])
        pi = np.mean([x['twr_ir'] > y['twr_ir'] for x, y in zip(res[h], res[rival])])
        s += f"  vs {rival}: {pf:4.0%} ({pi:4.0%})"
    print(s)
