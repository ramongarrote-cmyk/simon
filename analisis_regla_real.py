# -*- coding: utf-8 -*-
"""
========================================================================
ANALISIS 3+4: TU REGLA REAL + EUROS
========================================================================
A) CASCADA: del backtest original a tu sistema real, cambio a cambio, para
   ver que efecto tiene cada uno (mismo periodo 2008-2026, 408k inicial).
B) VENTANAS MOVILES de 10 anos = 5 anos aportando 4.000 EUR/mes + 5 anos sin
   aportar, empezando cada mes. Tu sistema real vs CP (fondo) vs 60/40.
   Recuerda: ~1,9 ventanas independientes. Mide sensibilidad a la fecha.

Ejecutar: python analisis_regla_real.py     (tarda unos minutos)
========================================================================
"""
import numpy as np
import motor as M
from motor import PESOS_REALES, BANDAS_REALES

B = M.DE.B
f_eur = M.datos('EUR')[0]; f_usd = M.datos('USD')[0]
i0_usd = f_usd.index(f_eur[0])            # mismo inicio en ambas divisas

def eur(x): return f"{x/1000:7.0f}k"
def pct(x): return f"{x*100:6.1f}%"

# ----------------------------------------------------------------------
# CARTERAS DE COMPARACION (todas en EUR, con aportaciones y TER)
# ----------------------------------------------------------------------
TER_SIS = M.ter_extra(PESOS_REALES)
CP = {'RV_Desarrollada': 25, 'Bonos_MediaDur': 25, 'Oro': 25, 'Cash': 25}
CP_L = {'RV_Desarrollada': 25, 'Bono_Largo': 25, 'Oro': 25, 'Cash': 25}
_ter_cp = M.TER_CP_FONDO - (0.0009 + 0.0040) / 4          # menos lo que ya llevan SPY y GLD
TER_CP = {n: _ter_cp for n in CP_L} | {'Bonos_MediaDur': _ter_cp}
P6040 = {'RV_Desarrollada': 60, 'Bonos_MediaDur': 40}
TER_6040 = {'RV_Desarrollada': M.TER_INDEXADO - 0.0009, 'Bonos_MediaDur': M.TER_INDEXADO}

def config(nombre, **kw):
    base = dict(divisa='EUR', dca=M.DCA_MES)
    return nombre, base | kw

CARTERAS = [
    config('Tu sistema real', pesos=PESOS_REALES, bandas=BANDAS_REALES, regla='parcial',
           polvora='escalones', ter=TER_SIS),
    config('Sistema sin polvora', pesos=PESOS_REALES, bandas=BANDAS_REALES, regla='parcial',
           polvora=None, ter=TER_SIS),
    config('CP fondo (bonos 7a)', pesos=CP, bandas=0.35, regla='reset', polvora=None,
           ter=TER_CP, banda_cash_reset=True),
    config('CP fondo (bonos 20a)', pesos=CP_L, bandas=0.35, regla='reset', polvora=None,
           ter=TER_CP, banda_cash_reset=True),
    config('60/40 indexado', pesos=P6040, bandas=0.10, regla='reset', polvora=None, ter=TER_6040),
]

def correr(cfg, i0=0, i1=None):
    cfg = dict(cfg); pesos = cfg.pop('pesos'); bandas = cfg.pop('bandas')
    return M.simular(pesos, bandas, i0=i0, i1=i1, **cfg)

# ----------------------------------------------------------------------
# A) CASCADA
# ----------------------------------------------------------------------
print("=" * 100)
print(f"A) CASCADA: del backtest original a tu sistema real  ({f_eur[0]} a {f_eur[-1]}, inicio 408k)")
print("=" * 100)
pasos = [
    ("0. Backtest original (USD, pesos briefing, reset 15%)",
     dict(pesos=B.PESOS_SISTEMA, bandas=0.15, divisa='USD', regla='reset', polvora='interp',
          banda_cash_reset=True, cash_exacto=False)),
    ("1. + pesos y bandas reales (India en EM)",
     dict(pesos=PESOS_REALES, bandas=BANDAS_REALES, divisa='USD', regla='reset', polvora='interp')),
    ("2. + regla parcial y tabla en escalones",
     dict(pesos=PESOS_REALES, bandas=BANDAS_REALES, divisa='USD', regla='parcial', polvora='escalones')),
    ("3. + aportaciones 4.000/mes x 5 anos",
     dict(pesos=PESOS_REALES, bandas=BANDAS_REALES, divisa='USD', regla='parcial', polvora='escalones',
          dca=M.DCA_MES)),
    ("4. + en euros (RF y cash nativos EUR)",
     dict(pesos=PESOS_REALES, bandas=BANDAS_REALES, divisa='EUR', regla='parcial', polvora='escalones',
          dca=M.DCA_MES)),
    ("5. + TER de tus fondos (estimados) = TU SISTEMA",
     dict(pesos=PESOS_REALES, bandas=BANDAS_REALES, divisa='EUR', regla='parcial', polvora='escalones',
          dca=M.DCA_MES, ter=TER_SIS)),
]
print(f"{'':<52}{'TWR':>7}{'MaxDD':>8}{'Vol':>7}{'Ops/a':>7}{'Final':>9}{'Peor caida EUR':>16}")
for lbl, cfg in pasos:
    i0 = i0_usd if cfg['divisa'] == 'USD' else 0
    m = M.metricas(correr(cfg, i0=i0))
    print(f"{lbl:<52}{pct(m['twr'])}{pct(m['mdd']):>8}{pct(m['vol']):>7}{m['ops_ano']:>7.1f}"
          f"{eur(m['final']):>9}{eur(m['perdida_eur']):>16}")

print(f"\nComparacion, mismo periodo, EUR, aportaciones y TER:")
print(f"{'':<52}{'TWR':>7}{'MaxDD':>8}{'Vol':>7}{'Ops/a':>7}{'Final':>9}{'Peor caida EUR':>16}{'TIR':>7}")
for lbl, cfg in CARTERAS:
    m = M.metricas(correr(cfg))
    print(f"{lbl:<52}{pct(m['twr'])}{pct(m['mdd']):>8}{pct(m['vol']):>7}{m['ops_ano']:>7.1f}"
          f"{eur(m['final']):>9}{eur(m['perdida_eur']):>16}{pct(m['tir']):>7}")

# ----------------------------------------------------------------------
# B) VENTANAS MOVILES 10 ANOS (5 aportando + 5 sin aportar)
# ----------------------------------------------------------------------
ANOS = 10
f = f_eur; N = len(f); fa = np.array(f)
cash_eur = M.datos('EUR')[1]['Cash']
inicios = [i for i in range(N) if i == 0 or f[i].month != f[i-1].month]
res = {lbl: [] for lbl, _ in CARTERAS}; fechas_ini = []
for i0 in inicios:
    fin = f[i0].replace(year=f[i0].year + ANOS); i1 = int(np.searchsorted(fa, fin))
    if i1 >= N: break
    fin5 = f[i0].replace(year=f[i0].year + 5); i5 = int(np.searchsorted(fa, fin5)) - i0
    fechas_ini.append(f[i0])
    navs = {}
    for lbl, cfg in CARTERAS:
        r = correr(cfg, i0=i0, i1=i1); m = M.metricas(r)
        V = r['V']; pico = np.maximum.accumulate(V)
        m['perdida_fase2'] = (V[i5:] - pico[i5:]).min()
        m['V5'] = V[i5]
        res[lbl].append(m); navs[lbl] = r['nav']
    # igual riesgo: diluir con cash EUR hasta la vol de la CP (bonos 7a)
    c = cash_eur[i0:i1+1]; rc = c[1:]/c[:-1] - 1; yrs = (f[i1]-f[i0]).days/365.25
    vref = res['CP fondo (bonos 7a)'][-1]['vol']
    for lbl in navs:
        nv = navs[lbl]; rp = nv[1:]/nv[:-1] - 1; x = vref / res[lbl][-1]['vol']
        res[lbl][-1]['twr_ir'] = np.prod(1 + x*rp + (1-x)*rc)**(1/yrs) - 1

print("\n" + "=" * 100)
print(f"B) VENTANAS DE {ANOS} ANOS (5 aportando 4.000/mes + 5 sin aportar), {len(fechas_ini)} inicios "
      f"de {fechas_ini[0]} a {fechas_ini[-1]}  (~1,9 independientes)")
print("   Aportado total en cada ventana: 408k + 240k = 648k")
print("=" * 100)
g = lambda lbl, k: np.array([m[k] for m in res[lbl]])
print(f"{'':<24}{'---- TWR ----':>16}{'-- MaxDD --':>16}{'-- Peor caida EUR --':>22}{'-- Final EUR --':>18}"
      f"{'TWR ig.':>9}{'Ops':>6}{'Metal':>7}")
print(f"{'':<24}{'peor':>8}{'med':>8}{'peor':>8}{'med':>8}{'peor':>11}{'fase2 peor':>11}{'peor':>9}{'med':>9}"
      f"{'riesgo':>9}{'/ano':>6}{'k/ano':>7}")
for lbl, _ in CARTERAS:
    print(f"{lbl:<24}{pct(g(lbl,'twr').min()):>8}{pct(np.median(g(lbl,'twr'))):>8}"
          f"{pct(g(lbl,'mdd').min()):>8}{pct(np.median(g(lbl,'mdd'))):>8}"
          f"{eur(g(lbl,'perdida_eur').min()):>11}{eur(g(lbl,'perdida_fase2').min()):>11}"
          f"{eur(g(lbl,'final').min()):>9}{eur(np.median(g(lbl,'final'))):>9}"
          f"{pct(np.median(g(lbl,'twr_ir'))):>9}{np.median(g(lbl,'ops_ano')):>6.1f}"
          f"{np.median(g(lbl,'metales_ano'))/1000:>7.1f}")

print("\n  % de ventanas en que TU SISTEMA REAL gana a...")
s = 'Tu sistema real'
for rival in ['CP fondo (bonos 7a)', 'CP fondo (bonos 20a)', '60/40 indexado', 'Sistema sin polvora']:
    a = lambda k, mayor=True: np.mean([(x[k] > y[k]) == mayor for x, y in zip(res[s], res[rival])])
    print(f"    {rival:<22} patrimonio final: {a('final'):4.0%}  | a igual riesgo: {a('twr_ir'):4.0%}"
          f"  | peor caida EUR menor: {a('perdida_eur'):4.0%}")

print(f"\n  Patrimonio final mediano por ano de inicio (k EUR):")
print(f"    {'Inicio':<8}" + "".join(f"{lbl[:20]:>22}" for lbl, _ in CARTERAS))
for y in sorted({d.year for d in fechas_ini}):
    idx = [k for k, d in enumerate(fechas_ini) if d.year == y]
    print(f"    {y:<8}" + "".join(f"{eur(np.median([res[lbl][k]['final'] for k in idx])):>22}" for lbl, _ in CARTERAS))

# ----------------------------------------------------------------------
# GRAFICO
# ----------------------------------------------------------------------
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
col = {'Tu sistema real': '#2a6fdb', 'Sistema sin polvora': '#8fb3ee', 'CP fondo (bonos 7a)': '#e0812d',
       'CP fondo (bonos 20a)': '#f2b77d', '60/40 indexado': '#3a9e6b'}
fig, ax = plt.subplots(1, 2, figsize=(13, 4.6))
for lbl, _ in CARTERAS:
    lw = 2.2 if lbl in ('Tu sistema real', 'CP fondo (bonos 7a)') else 1.2
    ax[0].plot(fechas_ini, g(lbl, 'final')/1000, color=col[lbl], lw=lw, label=lbl)
    ax[1].plot(fechas_ini, g(lbl, 'perdida_eur')/1000, color=col[lbl], lw=lw, label=lbl)
ax[0].axhline(648, color='#444', lw=0.8, ls='--'); ax[0].text(fechas_ini[0], 655, 'aportado: 648k', fontsize=8)
ax[0].set_ylim(0, None)
ax[0].set_title('Patrimonio a los 10 anos (k EUR)', loc='left', fontsize=11)
ax[1].set_title('Peor caida desde maximo, en EUR (k)', loc='left', fontsize=11)
ax[1].axhline(0, color='#444', lw=0.8)
for a in ax: a.grid(alpha=0.25); a.spines[['top', 'right']].set_visible(False)
ax[0].legend(fontsize=8, frameon=False)
fig.supxlabel('Fecha de inicio (5 anos aportando 4.000/mes + 5 sin aportar; 408k iniciales)')
fig.tight_layout(); fig.savefig('regla_real_eur.png', dpi=130)
print("\nGrafico guardado en regla_real_eur.png")
