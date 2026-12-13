"""
Genera supabase/014_cuentas.sql: tabla de cuentas (plataforma + titular de la cuenta) y la cuenta de cada operacion.

Origen del capital (titular_id: Ramon privativo / Ganancial) y titular de la cuenta son cosas distintas.
Reglas (Ramon, 7-dic-2026):
- MyInvestor: "Ramon" -> cuenta de Ramon (herencia, privativo); resto -> cuenta de Leo con Ramon de 2o titular (ganancial).
- XTB y Trade Republic: una cuenta cada uno; "Leo" -> la de Leo, resto -> la de Ramon.
- Revolut: las compras de iShares Core MSCI World (DCA para los sobrinos) son de la cuenta de Ramon.
- Indexa: cuenta de Ramon. Interactive Brokers: una cuenta (titular supuesto Ramon).
- Ordenes sin plataforma (2017-2024), estimadas por fecha y comision:
    antes de 28-jun-2017 -> Santander; hasta 23-feb-2018 Santander si cobra 40/45 EUR o >0,25 %, si no Bankinter;
    hasta jun-2023 -> Bankinter; desde jul-2023 -> Bankinter si cobra 20 (ventas de salida), si no XTB Ramon.
- Filas sin orden en el Excel (splits, derechos, canjes): la cuenta de la operacion anterior del mismo activo;
  la renuncia de Sniace es de Bankinter (certificado de Bankinter).
"""
import os
from datetime import date

import pandas as pd

from fifo import APP, cargar

CUENTAS = [  # nombre, plataforma, titular, cotitular, origen por defecto (1 Ramon privativo, 3 ganancial), notas
    ('MyInvestor Ramón', 'MyInvestor', 'Ramón', None, 1, 'Herencia: capital privativo de Ramón'),
    ('MyInvestor Leo y Ramón', 'MyInvestor', 'Leo', 'Ramón', 3, None),
    ('XTB Ramón', 'XTB', 'Ramón', None, 3, None),
    ('XTB Leo', 'XTB', 'Leo', None, 3, None),
    ('Trade Republic Ramón', 'Trade Republic', 'Ramón', None, 3, None),
    ('Trade Republic Leo', 'Trade Republic', 'Leo', None, 3, None),
    ('Revolut Ramón', 'Revolut', 'Ramón', None, 3, 'DCA de iShares Core MSCI World para los sobrinos'),
    ('Revolut Leo', 'Revolut', 'Leo', None, 3, None),
    ('Indexa Ramón', 'Indexa Capital', 'Ramón', None, 3, 'Plan de pensiones'),
    ('Interactive Brokers', 'Interactive brokers', 'Ramón', None, 3, 'Titular supuesto: Ramón'),
    ('Santander', 'Banco Santander', 'Ramón', None, 3, 'Titular supuesto: Ramón. Órdenes sin plataforma asignadas por comisión'),
    ('Bankinter', 'Bankinter', 'Ramón', None, 3, 'Titular supuesto: Ramón. Órdenes sin plataforma asignadas por comisión'),
]


def cuenta(r):
    """Devuelve (cuenta, estimada)."""
    plat = str(r.Plataforma).strip() if pd.notna(r.Plataforma) else None
    lr = str(r['Leo/Ramon']).strip()
    if r.activo == 'iShares Core MSCI World':
        return 'Revolut Ramón', False
    if plat == 'MyInvestor':
        return ('MyInvestor Ramón' if lr == 'Ramon' else 'MyInvestor Leo y Ramón'), False
    if plat == 'XTB':
        return ('XTB Leo' if lr == 'Leo' else 'XTB Ramón'), False
    if plat == 'Trade Republic':
        return ('Trade Republic Leo' if lr == 'Leo' else 'Trade Republic Ramón'), False
    if plat == 'Revolut':
        return ('Revolut Leo' if lr == 'Leo' else 'Revolut Ramón'), False
    if plat == 'Indexa Capital':
        return 'Indexa Ramón', False
    if plat == 'Interactive brokers':
        return 'Interactive Brokers', False
    if plat:
        return None, False
    f, g = r.fecha, (0.0 if pd.isna(r.Gastos) else float(r.Gastos))
    imp = abs(float(r.importe)) if pd.notna(r.importe) else 0.0
    if f < date(2017, 6, 28):
        return 'Santander', True
    if f <= date(2018, 2, 23):
        return ('Santander' if g in (40.0, 45.0) or (imp and g / imp > 0.0025) else 'Bankinter'), True
    if f < date(2023, 7, 1):
        return 'Bankinter', True
    return ('Bankinter' if round(g, 2) == 20.0 else 'XTB Ramón'), True


def q(v):
    return 'null' if v is None else "'" + str(v).replace("'", "''") + "'"


def main():
    o = cargar()
    raw = pd.read_excel(os.path.join(APP, 'cuentas.xlsx'), sheet_name='Ordenes')
    raw.columns = [str(c) for c in raw.columns]
    raw['fila_excel'] = raw.index + 2
    o = o.merge(raw[['fila_excel', 'Plataforma', 'Gastos', 'Leo/Ramon']], on='fila_excel', how='left')
    o = o[o.activo != 'Urbanitae']
    filas = []
    for _, r in o.iterrows():
        c, est = cuenta(r)
        if c:
            filas.append((r.fecha.isoformat(), r.activo, 'compra' if r.Op == 'AD' else 'venta', round(float(r.cantidad), 4), c, est))
    print(pd.Series([f[4] for f in filas]).value_counts().to_string())

    sql = ["-- 014: cuentas (plataforma + titular de la cuenta). Generado por importar/asignar_cuentas.py.",
           "-- titular_id de operaciones sigue siendo el ORIGEN del capital (Ramon privativo / Ganancial).",
           "insert into public.plataformas (nombre) select x from (values ('Banco Santander'), ('Bankinter')) v(x)",
           "  where not exists (select 1 from public.plataformas p where p.nombre = v.x);",
           """create table if not exists public.cuentas (
  id serial primary key,
  nombre text not null unique,
  plataforma_id integer references public.plataformas(id),
  titular text not null check (titular in ('Ramón', 'Leo')),
  cotitular text check (cotitular in ('Ramón', 'Leo')),
  origen_defecto integer not null references public.titulares(id),
  activa boolean not null default true,
  notas text
);
alter table public.cuentas enable row level security;
drop policy if exists miembros_todo on public.cuentas;
create policy miembros_todo on public.cuentas for all to authenticated using (public.es_miembro()) with check (public.es_miembro());
grant select, insert, update, delete on public.cuentas to authenticated;
grant usage, select on sequence public.cuentas_id_seq to authenticated;
alter table public.operaciones add column if not exists cuenta_id integer references public.cuentas(id);
alter table public.operaciones add column if not exists cuenta_estimada boolean not null default false;"""]
    vals = ',\n'.join(f"({q(n)}, (select id from public.plataformas where nombre = {q(p)}), {q(t)}, {q(c)}, {o_}, {q(nt)})"
                      for n, p, t, c, o_, nt in CUENTAS)
    sql.append(f"""insert into public.cuentas (nombre, plataforma_id, titular, cotitular, origen_defecto, notas) values
{vals}
on conflict (nombre) do update set plataforma_id = excluded.plataforma_id, titular = excluded.titular,
  cotitular = excluded.cotitular, origen_defecto = excluded.origen_defecto, notas = excluded.notas;""")
    vals = ',\n'.join(f"('{f}', {q(a)}, '{t}', {c}, {q(cu)}, {'true' if e else 'false'})" for f, a, t, c, cu, e in filas)
    sql.append(f"""-- Cuenta de cada orden del Excel (se casa por fecha, activo, tipo y cantidad)
with m(fecha, activo, tipo, cantidad, cuenta, estimada) as (values
{vals})
update public.operaciones o set cuenta_id = c.id, cuenta_estimada = m.estimada
from m join public.activos a on a.nombre = m.activo join public.cuentas c on c.nombre = m.cuenta
where o.fecha = m.fecha::date and o.activo_id = a.id and o.tipo = m.tipo and round(o.cantidad, 4) = m.cantidad
  and o.motivo in ('normal', 'traspaso');""")
    sql.append("""-- Renuncia de Sniace: Bankinter (certificado)
update public.operaciones set cuenta_id = (select id from public.cuentas where nombre = 'Bankinter'), cuenta_estimada = false
where cuenta_id is null and notas ilike '%renuncia%';
-- Resto (splits, derechos, canjes): la cuenta de la operacion anterior del mismo activo y origen
update public.operaciones o set cuenta_estimada = true, cuenta_id = (
  select p.cuenta_id from public.operaciones p
  where p.activo_id = o.activo_id and p.titular_id = o.titular_id and p.cuenta_id is not null and p.fecha <= o.fecha
  order by p.fecha desc, p.id desc limit 1)
where o.cuenta_id is null;
-- Lo que aun quede (activos sin historia previa): por fecha
update public.operaciones o set cuenta_estimada = true, cuenta_id = (select id from public.cuentas where nombre =
  case when o.fecha < '2017-06-28' then 'Santander' when o.fecha < '2023-07-01' then 'Bankinter' else 'XTB Ramón' end)
where o.cuenta_id is null;
-- La plataforma de cada operacion pasa a ser la de su cuenta
update public.operaciones o set plataforma_id = c.plataforma_id from public.cuentas c
where c.id = o.cuenta_id and o.plataforma_id is distinct from c.plataforma_id;

select c.nombre, count(o.id) as operaciones, sum(case when o.cuenta_estimada then 1 else 0 end) as estimadas,
       min(o.fecha) as desde, max(o.fecha) as hasta
from public.cuentas c left join public.operaciones o on o.cuenta_id = c.id group by c.nombre order by min(o.fecha);""")
    ruta = os.path.join(APP, 'supabase', '014_cuentas.sql')
    open(ruta, 'w', encoding='utf-8').write('\n'.join(sql) + '\n')
    print('escrito', ruta, len(filas), 'filas')


if __name__ == '__main__':
    main()
