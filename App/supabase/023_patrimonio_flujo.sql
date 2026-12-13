-- 023 (8-dic-2026): patrimonio() devuelve tambien 'flujo' (todo el dinero que entra o sale de cada fecha, traspasos
-- incluidos) y, con con_operaciones, las fechas de todas las operaciones. Los traspasos entre fondos tienen
-- sus dos patas en dias distintos y, contando solo las aportaciones 'normales', el dinero en transito
-- parecia una perdida y su llegada una ganancia, lo que inflaba la TWR de toda la cartera.
drop function if exists public.patrimonio(boolean);
create function public.patrimonio(con_operaciones boolean default false)
returns table (fecha date, valor numeric, aportado numeric, flujo numeric)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if auth.uid() is not null and not public.es_miembro() then raise exception 'sin acceso'; end if;
  if auth.uid() is null and coalesce(auth.role(), '') in ('anon', 'authenticated') then raise exception 'sin acceso'; end if;
  return query
  with lim as (select min(o.fecha) as ini from operaciones o),
  dias as (
    select (date_trunc('month', m) + interval '1 month - 1 day')::date as fecha
    from lim, generate_series(date_trunc('month', lim.ini), date_trunc('month', current_date) - interval '1 month', interval '1 month') m
    union select current_date
    union select distinct o.fecha from operaciones o where con_operaciones and o.motivo not in ('split', 'contrasplit')
  ),
  pos as (select o.activo_id, o.titular_id from operaciones o group by 1, 2),
  val as (
    select d.fecha, sum(q.cantidad * coalesce(
             (select public.a_eur(pr.precio, pr.moneda, pr.fecha) from precios pr where pr.activo_id = p.activo_id and pr.fecha <= d.fecha
               order by pr.fecha desc limit 1),
             (select o.importe_eur / nullif(o.cantidad, 0) / public.ajuste_split(o.activo_id, o.fecha, d.fecha) from operaciones o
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
                         from operaciones o where o.motivo = 'normal' and o.fecha <= d.fecha), 0), 2),
         round(coalesce((select sum(case when o.tipo = 'compra' then o.importe_eur else -o.importe_eur end)
                         from operaciones o where o.motivo not in ('split', 'contrasplit') and o.fecha <= d.fecha), 0), 2)
  from dias d left join val v on v.fecha = d.fecha
  order by d.fecha;
end $$;

revoke execute on function public.patrimonio(boolean) from public, anon;
grant execute on function public.patrimonio(boolean) to authenticated;
