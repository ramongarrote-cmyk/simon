# -*- coding: utf-8 -*-
"""
========================================================================
BACKTEST AUDITABLE - Sistema de Ramon vs Cartera Permanente vs SP500
========================================================================
Reproduce TODOS los numeros que aparecieron en el analisis.
Todo esta comentado y cada ASUNCION es una variable que puedes cambiar.

Como ejecutarlo:
    python backtest.py

Requiere: numpy  (pip install numpy)
Lee: datos_precios.csv  (debe estar en la misma carpeta)

NOTA DE HONESTIDAD: estos datos son PRECIOS (sin dividendos reinvertidos),
descargados con STOCKHISTORY (ETFs USA de distribucion). Para estimar la
rentabilidad TOTAL se SUMA un rendimiento por dividendo aproximado (ver
DIVIDENDOS abajo). Esos dividendos son una ESTIMACION mia, no un dato real:
cambialos y mira como afecta.
========================================================================
"""
import csv, numpy as np
from datetime import date

# ----------------------------------------------------------------------
# 1. CARGA DE DATOS
# ----------------------------------------------------------------------
NAMES=['RV_Desarrollada','RV_Emergentes','Small_Caps','Value','Oro','Plata',
       'Infraestructura','REIT','Commodities','Bonos_Inflacion','Bonos_MediaDur','Cash']

def load():
    rows=list(csv.reader(open('datos_precios.csv')))
    hdr=rows[0]
    data={n:{} for n in NAMES}
    dates_all=[]
    for r in rows[1:]:
        d=date.fromisoformat(r[0]); dates_all.append(d)
        for i,n in enumerate(NAMES):
            v=r[i+1]
            if v!='': data[n][d]=float(v)
    return data

DATA=load()

# ----------------------------------------------------------------------
# 2. ASUNCIONES QUE PUEDES CAMBIAR  <<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<
# ----------------------------------------------------------------------
# Pesos objetivo de TU sistema (metales 7% = oro 5 + plata 2; cash tactico 20)
PESOS_SISTEMA={'RV_Desarrollada':18,'RV_Emergentes':7,'Small_Caps':6,'Value':6,
               'Oro':5,'Plata':2,'Infraestructura':7,'REIT':5,'Commodities':7,
               'Bonos_Inflacion':7,'Bonos_MediaDur':3,'Cash':20}

# Rendimiento por dividendo anual ESTIMADO de cada ETF (para pasar de precio a total return)
# Cambia estos numeros si quieres: son MI estimacion, no un dato exacto.
DIVIDENDOS={'RV_Desarrollada':0.018,'RV_Emergentes':0.025,'Small_Caps':0.013,'Value':0.021,
            'Oro':0.0,'Plata':0.0,'Infraestructura':0.031,'REIT':0.037,'Commodities':0.0,
            'Bonos_Inflacion':0.025,'Bonos_MediaDur':0.028,'Cash':0.022}

USAR_DIVIDENDOS=True   # True = rentabilidad total estimada; False = solo precio

# Tabla de drawdown (polvora seca): drawdown del equity de referencia -> % cash objetivo
DD_PUNTOS =[0,-0.05,-0.10,-0.15,-0.20,-0.25,-0.30,-0.35,-0.40]
CASH_PUNTOS=[0.20,0.18,0.16,0.14,0.12,0.10,0.08,0.06,0.04]

# ----------------------------------------------------------------------
# 3. UTILIDADES
# ----------------------------------------------------------------------
def alinear(nombres):
    """Devuelve (fechas, matriz_precios) con las fechas comunes a todos los 'nombres'."""
    com=set(DATA[nombres[0]].keys())
    for n in nombres[1:]: com&=set(DATA[n].keys())
    ds=sorted(com)
    P=np.array([[DATA[n][d] for n in nombres] for d in ds])
    return ds, P

def total_return(ds, P, nombres):
    """Convierte precios en serie de rentabilidad total sumando el dividendo diario."""
    if not USAR_DIVIDENDOS: return P.copy()
    dy=np.array([DIVIDENDOS[n] for n in nombres])/252.0
    TR=np.ones_like(P)
    for t in range(1,len(ds)):
        TR[t]=TR[t-1]*(1+(P[t]/P[t-1]-1)+dy)
    return TR

def stats(pv, yrs, V0):
    cagr=(pv[-1]/V0)**(1/yrs)-1
    peak=np.maximum.accumulate(pv); mdd=((pv-peak)/peak).min()
    vol=np.diff(np.log(pv)).std()*np.sqrt(252)
    return cagr, mdd, vol

# ----------------------------------------------------------------------
# 4. MOTOR DE REBALANCEO
# ----------------------------------------------------------------------
def simular(nombres, pesos, banda=None, lag=0, polvora=False, V0=100000.0):
    """
    nombres: lista de activos
    pesos  : dict de pesos (se normaliza a 1)
    banda  : None = no rebalancear. Si no, banda relativa (0.10 = +-10%).
    lag    : dias de retardo entre que salta el rebalanceo y se ejecuta.
    polvora: True = aplica la tabla de drawdown (despliega cash hacia RV en caidas).
    """
    ds, P = alinear(nombres)
    TR = total_return(ds, P, nombres)
    N=len(ds); yrs=(ds[-1]-ds[0]).days/365.25
    w_base=np.array([pesos[n] for n in nombres],float); w_base/=w_base.sum()
    iCASH = nombres.index('Cash') if 'Cash' in nombres else None
    iDEV  = nombres.index('RV_Desarrollada') if 'RV_Desarrollada' in nombres else 0
    iEM   = nombres.index('RV_Emergentes') if 'RV_Emergentes' in nombres else iDEV

    # drawdown del equity de referencia (para la polvora seca)
    ref=TR[:,iDEV]; hi=np.array([ref[max(0,t-252):t+1].max() for t in range(N)]); ddref=ref/hi-1
    def cash_obj(dd):
        if dd>=0: return CASH_PUNTOS[0]
        if dd<=DD_PUNTOS[-1]: return CASH_PUNTOS[-1]
        return np.interp(dd, DD_PUNTOS[::-1], CASH_PUNTOS[::-1])
    def objetivo(dd):
        if not polvora: return w_base
        w=w_base.copy(); c=cash_obj(dd); dep=w_base[iCASH]-c; w[iCASH]=c
        if dd>-0.20: w[iDEV]+=dep*2/3; w[iEM]+=dep/3
        else: w[iDEV]+=dep
        return w

    units=w_base*V0/TR[0]; pv=np.zeros(N); ops=0; pend=None
    for t in range(N):
        if pend is not None and t>=pend:   # ejecutar orden con retardo
            tot=(units*TR[t]).sum(); tgt=objetivo(ddref[t]); units=(tgt*tot)/TR[t]; pend=None; ops+=1
        vals=units*TR[t]; tot=vals.sum(); pv[t]=tot
        if banda is not None and pend is None:
            tgt=objetivo(ddref[t]); dev=((vals/tot)-tgt)/tgt
            if np.any(np.abs(dev)>banda):
                pend=min(t+lag, N-1)
                if lag==0:
                    units=(tgt*tot)/TR[t]; pend=None; ops+=1
    c,m,v=stats(pv,yrs,V0)
    return {'cagr':c,'mdd':m,'vol':v,'ops_ano':ops/yrs,'final':pv[-1],'yrs':yrs,'n':N,
            'ini':ds[0],'fin':ds[-1],'pv':pv,'dates':ds}

# ----------------------------------------------------------------------
# 5. ANALISIS (reproduce los numeros del chat)
# ----------------------------------------------------------------------
def pct(x): return f"{x*100:6.2f}%"

print("="*70)
print("A) BARRIDO DE BANDAS - frecuencia y rentabilidad (tu cartera 12 activos)")
print("="*70)
print(f"{'Banda':<8}{'CAGR':<9}{'MaxDD':<9}{'Ops/ano':<9}{'Final(100k)'}")
r=simular(NAMES, PESOS_SISTEMA, banda=None)
print(f"{'No reb.':<8}{pct(r['cagr'])}  {pct(r['mdd'])}  {'0':>6}   {r['final']:>11,.0f}")
for b in [0.05,0.07,0.09,0.11,0.13,0.15]:
    r=simular(NAMES, PESOS_SISTEMA, banda=b)
    print(f"{int(b*100):>3}%    {pct(r['cagr'])}  {pct(r['mdd'])}  {r['ops_ano']:>6.1f}   {r['final']:>11,.0f}")
print(f"(Periodo {r['ini']} a {r['fin']}, {r['yrs']:.1f} anos, dividendos={'SI' if USAR_DIVIDENDOS else 'NO'})")

print("\n"+"="*70)
print("B) DESCOMPOSICION: rebalanceo solo vs + polvora seca (banda 10%)")
print("="*70)
for lbl,kw in [('1. No rebalancear',dict(banda=None)),
               ('2. Solo rebalanceo 10%',dict(banda=0.10)),
               ('3. Rebalanceo 10% + polvora',dict(banda=0.10,polvora=True))]:
    r=simular(NAMES, PESOS_SISTEMA, **kw)
    print(f"{lbl:<30}CAGR {pct(r['cagr'])}  MaxDD {pct(r['mdd'])}  Final {r['final']:>11,.0f}")

print("\n"+"="*70)
print("C) TU SISTEMA (10%+polvora) vs CARTERA PERMANENTE vs SP500")
print("="*70)
r_sys=simular(NAMES, PESOS_SISTEMA, banda=0.10, polvora=True)
# Cartera Permanente 25/25/25/25 (bonos = IEF intermedio, OJO: la clasica usa largo plazo TLT)
PP_N=['RV_Desarrollada','Bonos_MediaDur','Oro','Cash']
PP_W={'RV_Desarrollada':25,'Bonos_MediaDur':25,'Oro':25,'Cash':25}
r_pp=simular(PP_N, PP_W, banda=0.35)   # banda ancha ~ rebalanceo tipo Browne
# SP500 solo
ds,P=alinear(['RV_Desarrollada']); TR=total_return(ds,P,['RV_Desarrollada'])
spx=100000*TR[:,0]/TR[0,0]; yrs=(ds[-1]-ds[0]).days/365.25
c,m,v=stats(spx,yrs,100000)
print(f"{'Tu sistema':<24}CAGR {pct(r_sys['cagr'])}  MaxDD {pct(r_sys['mdd'])}  Vol {pct(r_sys['vol'])}  Final {r_sys['final']:>11,.0f}")
print(f"{'Cartera Permanente':<24}CAGR {pct(r_pp['cagr'])}  MaxDD {pct(r_pp['mdd'])}  Vol {pct(r_pp['vol'])}  Final {r_pp['final']:>11,.0f}")
print(f"{'SP500 solo':<24}CAGR {pct(c)}  MaxDD {pct(m)}  Vol {pct(v)}  Final {spx[-1]:>11,.0f}")
print("\nRECUERDA: la Cartera Permanente clasica usa BONOS DE LARGO PLAZO (TLT 20+a).")
print("Aqui uso IEF (7-10a) como proxy -> subestima algo su comportamiento 2008-2020.")
print("Descarga TLT y cambia 'Bonos_MediaDur' por el en PP_N para la version fiel.")

print("\n"+"="*70)
print("D) EFECTO DEL RETARDO DE EJECUCION (tu sistema, banda 10%+polvora)")
print("="*70)
for lag in [0,3,5,8]:
    r=simular(NAMES, PESOS_SISTEMA, banda=0.10, polvora=True, lag=lag)
    print(f"  lag {lag} dias:  CAGR {pct(r['cagr'])}  Final {r['final']:>11,.0f}")

print("\nFIN. Cambia las ASUNCIONES (seccion 2) y vuelve a ejecutar para ver el efecto.")
