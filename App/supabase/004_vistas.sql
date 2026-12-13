-- Vistas y funciones de lectura para la app (respetan RLS: security_invoker).

create or replace view public.ultimo_precio with (security_invoker = true) as
select distinct on (activo_id) activo_id, fecha, precio
from public.precios order by activo_id, fecha desc;

-- Valor diario de la cartera por pata desde una fecha.
-- Precio: el ultimo conocido ese dia; si el activo no tiene cotizacion, el de su ultima orden.
drop function if exists public.evolucion(date);
create or replace function public.evolucion(desde date)
returns table (fecha date, pata text, en_sistema boolean, valor numeric)
language sql stable security invoker set search_path = public as $$
  with dias as (
    select d::date as fecha from generate_series(desde, current_date, interval '1 day') d
    where extract(isodow from d) < 6 or d::date = current_date
  ),
  pos as (
    select o.activo_id, o.titular_id from operaciones o group by 1, 2
  )
  select d.fecha, a.pata::text, a.en_sistema, round(sum(q.cantidad * coalesce(
           (select pr.precio from precios pr where pr.activo_id = p.activo_id and pr.fecha <= d.fecha
             order by pr.fecha desc limit 1),
           (select o.importe_eur / nullif(o.cantidad, 0) from operaciones o
             where o.activo_id = p.activo_id and o.fecha <= d.fecha and o.motivo <> 'split'
             order by o.fecha desc, o.id desc limit 1))), 2) as valor
  from dias d cross join pos p
  join activos a on a.id = p.activo_id
  cross join lateral (
    select sum(case when o.tipo = 'compra' then o.cantidad else -o.cantidad end) as cantidad
    from operaciones o where o.activo_id = p.activo_id and o.titular_id = p.titular_id and o.fecha <= d.fecha
  ) q
  where q.cantidad > 0.0001
  group by 1, 2, 3
  order by 1
$$;

-- Flujos de dinero nuevo (compras y ventas que no son traspasos ni splits) para la rentabilidad.
create or replace view public.flujos with (security_invoker = true) as
select fecha, sum(case when tipo = 'compra' then importe_eur else -importe_eur end) as neto
from public.operaciones where motivo = 'normal' group by fecha;
