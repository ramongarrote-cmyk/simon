-- 007: fuera Urbanitae (decision 7-dic-2026) y serie mensual de patrimonio frente a dinero aportado.

delete from public.dividendos where activo_id in (select id from public.activos where nombre = 'Urbanitae');
delete from public.operaciones where activo_id in (select id from public.activos where nombre = 'Urbanitae');
delete from public.alias_activos where activo_id in (select id from public.activos where nombre = 'Urbanitae');
delete from public.precios where activo_id in (select id from public.activos where nombre = 'Urbanitae');
delete from public.instrumento_pata where activo_id in (select id from public.activos where nombre = 'Urbanitae');
delete from public.activos where nombre = 'Urbanitae';

-- Valor de la cartera (todas las posiciones) y dinero aportado neto acumulado,
-- a fin de cada mes desde la primera orden y hoy.
-- Aportado = compras - ventas que no son traspasos ni splits (dinero "fresco" que entra o sale).
create or replace function public.patrimonio()
returns table (fecha date, valor numeric, aportado numeric)
language sql stable security invoker set search_path = public as $$
  with lim as (select min(fecha) as ini from operaciones),
  dias as (
    select (date_trunc('month', m) + interval '1 month - 1 day')::date as fecha
    from lim, generate_series(date_trunc('month', lim.ini), date_trunc('month', current_date) - interval '1 month', interval '1 month') m
    union select current_date
  ),
  pos as (select activo_id, titular_id from operaciones group by 1, 2),
  val as (
    select d.fecha, sum(q.cantidad * coalesce(
             (select pr.precio from precios pr where pr.activo_id = p.activo_id and pr.fecha <= d.fecha
               order by pr.fecha desc limit 1),
             (select o.importe_eur / nullif(o.cantidad, 0) from operaciones o
               where o.activo_id = p.activo_id and o.fecha <= d.fecha and o.motivo not in ('split', 'contrasplit')
               order by o.fecha desc, o.id desc limit 1))) as valor
    from dias d cross join pos p
    cross join lateral (
      select sum(case when o.tipo = 'compra' then o.cantidad else -o.cantidad end) as cantidad
      from operaciones o where o.activo_id = p.activo_id and o.titular_id = p.titular_id and o.fecha <= d.fecha
    ) q
    where q.cantidad > 0.0001
    group by d.fecha
  )
  select d.fecha, round(coalesce(v.valor, 0), 2),
         round(coalesce((select sum(case when o.tipo = 'compra' then o.importe_eur else -o.importe_eur end)
                         from operaciones o where o.motivo = 'normal' and o.fecha <= d.fecha), 0), 2)
  from dias d left join val v using (fecha)
  order by d.fecha
$$;

grant execute on function public.patrimonio() to authenticated;
