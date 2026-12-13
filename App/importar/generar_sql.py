# -*- coding: utf-8 -*-
"""Genera los scripts SQL para cargar el Excel en Supabase (salida/carga_*.sql)."""
import os, re, uuid, unicodedata
from datetime import date
from collections import Counter
import pandas as pd
import fifo

AQUI = fifo.AQUI; APP = fifo.APP; OUT = os.path.join(AQUI, 'salida'); os.makedirs(OUT, exist_ok=True)
TIT_ID = {'Ramón': 1, 'Leo': 2, 'Ganancial': 3}

def q(v):
    if v is None or (isinstance(v, float) and pd.isna(v)) or (not isinstance(v, str) and pd.isna(v)):
        return 'null'
    if isinstance(v, bool): return 'true' if v else 'false'
    if hasattr(v, 'item'): v = v.item()
    if isinstance(v, int): return str(v)
    if isinstance(v, float): return str(int(v)) if v.is_integer() and abs(v) < 1e15 else repr(round(v, 10))
    if isinstance(v, date): return f"'{v.isoformat()}'"
    return "'" + str(v).replace("'", "''") + "'"

def clave(s):
    s = unicodedata.normalize('NFKD', str(s)).encode('ascii', 'ignore').decode().upper()
    s = re.sub(r'^[A-Z0-9.]+/', '', s)            # 'ITX/INDITEX' -> 'INDITEX'
    s = re.sub(r'^(AC|DC)\s+', '', s)
    s = re.sub(r'[^A-Z0-9 ]', ' ', s)
    return [w for w in s.split() if w not in ('INC', 'SA', 'S', 'A', 'CORP', 'CO', 'THE', 'CLASS', 'PLC', 'NV', 'SE', 'AG')]

# ---------------------------------------------------------------- datos
o = fifo.extras(fifo.cargar())
crudo = pd.read_excel(fifo.EXCEL, sheet_name='Ordenes'); crudo.columns = [str(c).strip() for c in crudo.columns]
crudo['fila_excel'] = crudo.index + 2
o = o.merge(crudo[['fila_excel', 'Plataforma', 'Precio', 'Moneda', 'Liquido', 'Gastos', 'Retencion']], on='fila_excel', how='left')
par = fifo.emparejar_traspasos(o)
R, A, avisos, _ = fifo.fifo(o)
assert not avisos, avisos

rev = pd.read_excel(os.path.join(APP, 'revision_activos.xlsx'))
rev.columns = ['orig', 'nom', 'tipo', 'pata', 'sis', 'trasp', 'isin', 'sim', 'n', 'pri', 'ult', 'neto', 'mon', 'plat', 'aviso', 'corr']
attr = rev.drop_duplicates('nom').set_index('nom')

# ---------------------------------------------------------------- activos
abiertos = set(A.activo)
activos = []
for nom in sorted(o.activo.unique()):
    a = attr.loc[nom] if nom in attr.index else None
    tipo = 'crowdfunding' if nom == 'Urbanitae' else (str(a.tipo).replace(' (derechos)', '') if a is not None else 'otro')
    mon = Counter(o[o.activo == nom].Moneda.dropna()).most_common(1)
    activos.append(dict(
        nombre=nom, isin=None if a is None or pd.isna(a['isin']) else str(a['isin']).strip(), simbolo_precio=None if a is None or pd.isna(a.sim) else str(a.sim).rstrip('?'),
        fuente_precio='yahoo' if a is not None and not pd.isna(a.sim) else 'manual',
        moneda=mon[0][0] if mon else 'EUR', tipo=tipo,
        pata=None if a is None else a.pata, en_sistema=a is not None and str(a.sis) == 'SI',
        traspasable=a is not None and str(a.trasp) == 'SI', vigente=nom in abiertos,
        notas=None if a is None or str(a.sis) in ('SI', 'NO') else str(a.sis)))
ID = {a['nombre']: i + 1 for i, a in enumerate(activos)}
alias = {str(v): o[o.Valor == v].activo.iloc[0] for v in o.Valor.unique() if str(v) != o[o.Valor == v].activo.iloc[0]}

plats = sorted(p for p in o.Plataforma.dropna().unique() if str(p).strip())
PID = {p: i + 1 for i, p in enumerate(plats)}

# ---------------------------------------------------------------- operaciones
tid = {}
for v, c in par.items():
    tid[v] = tid[c] = str(uuid.uuid4())
ops = []
for i, r in o.sort_values(['fecha', 'fila_excel'], key=lambda s: s.astype(str)).iterrows():
    mon = r.Moneda if isinstance(r.Moneda, str) and r.Moneda.strip() else 'EUR'
    liq = r.Liquido if pd.notna(r.Liquido) else None
    tc = (liq / r.importe) if (liq and r.importe and mon != 'EUR') else 1.0
    precio = r.Precio if pd.notna(r.Precio) else (r.importe / r.cantidad if r.cantidad else 0)
    nota = None
    if r.fila_excel == 'extra': nota = r.Valor
    elif i in tid and i not in par and i not in par.values(): nota = None
    ops.append(dict(fecha=r.fecha, activo_id=ID[r.activo], titular_id=TIT_ID[r.titular],
                    plataforma_id=PID.get(r.Plataforma), tipo='compra' if r.Op == 'AD' else 'venta',
                    es_traspaso=i in tid, traspaso_id=tid.get(i), cantidad=r.cantidad, precio=max(float(precio), 0),
                    moneda=mon, tipo_cambio=tc, importe_eur=round(r.importe, 2),
                    gastos_eur=round(float(r.Gastos), 2) if pd.notna(r.Gastos) else 0,
                    retencion_eur=round(float(r.Retencion), 2) if pd.notna(r.Retencion) else 0,
                    notas=nota, origen='excel', motivo='traspaso' if i in tid else 'normal'))

# splits como pareja venta + compra (cantidad que se tenia ese dia, coste de los lotes)
for pat, f, k in fifo.SPLITS:
    nom = [a for a in ID if pat in a.upper()][0]
    pre = o[(o.activo == nom) & (o.fecha < f)]
    for tit in pre.titular.unique():
        sub = o[(o.activo == nom) & (o.titular == tit) & (o.fecha < f)]
        qty = sub[sub.Op == 'AD'].cantidad.sum() - sub[sub.Op == 'TR'].cantidad.sum()
        if qty <= fifo.TOL: continue
        coste = sum(l for l in [0])  # el coste exacto lo calcula la app con los lotes; aqui solo informativo
        u = str(uuid.uuid4())
        base = dict(fecha=f, activo_id=ID[nom], titular_id=TIT_ID[tit], plataforma_id=None, es_traspaso=False,
                    traspaso_id=u, moneda='EUR', tipo_cambio=1.0, importe_eur=0, gastos_eur=0, retencion_eur=0,
                    notas=f'split {k:g}x1', origen='excel', motivo='split')
        ops.append({**base, 'tipo': 'venta', 'cantidad': qty, 'precio': 0})
        ops.append({**base, 'tipo': 'compra', 'cantidad': qty * k, 'precio': 0})

# ---------------------------------------------------------------- dividendos
d = pd.read_excel(fifo.EXCEL, sheet_name='Dividendos'); d = d[d.Accion.notna() & d.Fecha.notna()]
claves = {nom: clave(nom) for nom in ID}
for a, n in alias.items(): claves.setdefault(n, clave(n))
def buscar(nombre):
    k = clave(nombre)
    if not k: return None
    cands = [n for n, c in claves.items() if c and c[0] == k[0]]
    cands += [n for v, n in alias.items() if clave(v) and clave(v)[0] == k[0]]
    cands = list(dict.fromkeys(cands))
    return cands[0] if len(cands) == 1 else (cands if cands else None)
MANUAL = {'SAN/BANCO SANTANDER': 'Banco Santander', 'CLN/CELLNEX TELECOM': 'Cellnex Telecom', 'V /VISA INC-CLASS A': 'Visa Inc-Class A',
          'HD /HOME DEPOT': 'Home Depot', 'Astra Zeneca': 'Astrazeneca', 'Essilor Luxotica': 'Essilorluxottica', '3m': 'Mmm',
          'ODFL': 'OLD DOMINION FREIGHT LINE', 'Merck': 'Merck & Co (EE. UU.)', 'Wallmart': 'Walmart'}
divs, sin = [], []
for _, r in d.iterrows():
    m = MANUAL.get(str(r.Accion).strip()) or buscar(r.Accion)
    if not isinstance(m, str):
        sin.append((r.Accion, m)); continue
    f = pd.Timestamp(r.Fecha).date()
    h = o[(o.activo == m) & (o.fecha <= f)]
    pos = {t: g[g.Op == 'AD'].cantidad.sum() - g[g.Op == 'TR'].cantidad.sum() for t, g in h.groupby('titular')}
    tit = max(pos, key=pos.get) if pos else 'Ramón'
    divs.append(dict(fecha=f, activo_id=ID[m], titular_id=TIT_ID[tit], bruto=r.Bruto, retencion=0 if pd.isna(r.Retencion) else r.Retencion,
                     gastos=0 if pd.isna(r.Gastos) else r.Gastos, liquido=r.Liquido if pd.notna(r.Liquido) else r.Bruto, moneda=r.Divisa or 'EUR', origen='excel'))

# ---------------------------------------------------------------- historico B-P
b = pd.read_excel(fifo.EXCEL, sheet_name='B-P'); b = b[pd.to_datetime(b.iloc[:, 0], errors='coerce').notna() & b.iloc[:, 1].notna()]
hist = {pd.Timestamp(f).date(): v for f, v in zip(b.iloc[:, 0], b.iloc[:, 1])}

# ---------------------------------------------------------------- SQL
def ins(tabla, filas, cols):
    out = []
    for i in range(0, len(filas), 300):
        vals = ',\n'.join('(' + ','.join(q(f[c]) for c in cols) + ')' for f in filas[i:i + 300])
        out.append(f"insert into public.{tabla} ({','.join(cols)}) values\n{vals};")
    return '\n'.join(out)

cab = open(os.path.join(APP, 'supabase', '002_splits.sql'), encoding='utf-8').read()
p1 = [cab, 'truncate public.operaciones, public.dividendos, public.alias_activos, public.instrumento_pata, public.historico_mensual restart identity;',
      'delete from public.activos; delete from public.plataformas;',
      "select setval(pg_get_serial_sequence('public.activos','id'), 1, false); select setval(pg_get_serial_sequence('public.plataformas','id'), 1, false);",
      ins('plataformas', [dict(id=PID[p], nombre=p) for p in plats], ['id', 'nombre']),
      ins('activos', [dict(id=ID[a['nombre']], **a) for a in activos],
          ['id', 'nombre', 'isin', 'simbolo_precio', 'fuente_precio', 'moneda', 'tipo', 'pata', 'en_sistema', 'traspasable', 'vigente', 'notas']),
      f"select setval(pg_get_serial_sequence('public.activos','id'), {len(activos)}); select setval(pg_get_serial_sequence('public.plataformas','id'), {max(len(plats),1)});",
      ins('alias_activos', [dict(alias=k, activo_id=ID[v]) for k, v in alias.items()], ['alias', 'activo_id']),
      ins('historico_mensual', [dict(fecha=k, beneficio_eur=round(float(v), 2)) for k, v in sorted(hist.items())], ['fecha', 'beneficio_eur']),
      ins('dividendos', divs, ['fecha', 'activo_id', 'titular_id', 'bruto', 'retencion', 'gastos', 'liquido', 'moneda', 'origen'])]
INSTR = [('RV', 'Ramón', 'iShares Developed World'), ('RV', 'Ganancial', 'Fidelity MSCI World'), ('ORO', 'Ganancial', 'Physical Gold'),
         ('RF', 'Ganancial', 'Vanguard 20+'), ('CASH', 'Ramón', 'Groupama'), ('CASH', 'Ganancial', 'Axa Tresor')]
p1.append(ins('instrumento_pata', [dict(pata=p, titular_id=TIT_ID[t], activo_id=[ID[a] for a in ID if a.startswith(n)][0]) for p, t, n in INSTR],
              ['pata', 'titular_id', 'activo_id']))
open(os.path.join(OUT, 'carga_1_catalogos.sql'), 'w', encoding='utf-8').write('\n\n'.join(p1))
cols = ['fecha', 'activo_id', 'titular_id', 'plataforma_id', 'tipo', 'es_traspaso', 'traspaso_id', 'cantidad', 'precio', 'moneda',
        'tipo_cambio', 'importe_eur', 'gastos_eur', 'retencion_eur', 'notas', 'origen', 'motivo']
ops.sort(key=lambda x: str(x['fecha']))
for n, i in enumerate(range(0, len(ops), 500), start=2):
    open(os.path.join(OUT, f'carga_{n}_operaciones.sql'), 'w', encoding='utf-8').write(ins('operaciones', ops[i:i + 500], cols))
print(f"activos {len(activos)}  alias {len(alias)}  plataformas {len(plats)}  operaciones {len(ops)}  dividendos {len(divs)}  historico {len(hist)}")
print("Dividendos sin asignar:", sin)
for f in sorted(os.listdir(OUT)):
    if f.startswith('carga'): print(f, os.path.getsize(os.path.join(OUT, f)))
