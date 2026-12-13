-- 022 (8-dic-2026): splits en la valoracion de respaldo. Sin serie de precios, la posicion se valora con el
-- precio de la ultima operacion; tras un split (NVIDIA 10:1 en 2024, Netflix 10:1 en 2025) ese precio
-- es el de antes del split y multiplicaba el valor por 10. Ahora se divide por el factor de los splits posteriores.

create or replace view public.split_factores as
select distinct on (s.activo_id, s.fecha) s.activo_id, s.fecha, (q.antes + s.delta) / q.antes as factor
from (select activo_id, titular_id, fecha, sum(case when tipo = 'compra' then cantidad else -cantidad end) as delta
      from public.operaciones where motivo in ('split', 'contrasplit') group by 1, 2, 3) s
cross join lateral (select sum(case when o.tipo = 'compra' then o.cantidad else -o.cantidad end) as antes
                    from public.operaciones o where o.activo_id = s.activo_id and o.titular_id = s.titular_id
                      and o.fecha < s.fecha) q
where q.antes > 0 and q.antes + s.delta > 0
order by s.activo_id, s.fecha, q.antes desc;
revoke all on public.split_factores from anon, authenticated;

-- Producto de los factores de split entre f0 (excluida) y f1 (incluida)
create or replace function public.ajuste_split(a bigint, f0 date, f1 date) returns numeric
language sql stable set search_path = public as $$
  select coalesce(exp(sum(ln(factor))), 1) from public.split_factores where activo_id = a and fecha > f0 and fecha <= f1
$$;

create or replace function public.evolucion(desde date)
returns table (fecha date, pata text, en_sistema boolean, valor numeric)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if auth.uid() is not null and not public.es_miembro() then raise exception 'sin acceso'; end if;
  if auth.uid() is null and coalesce(auth.role(), '') in ('anon', 'authenticated') then raise exception 'sin acceso'; end if;
  return query
  with dias as (
    select d::date as fecha from generate_series(desde, current_date, interval '1 day') d
    where extract(isodow from d) < 6 or d::date = current_date
  ),
  pos as (select o.activo_id, o.titular_id from operaciones o group by 1, 2)
  select d.fecha, a.pata::text, a.en_sistema, round(sum(q.cantidad * coalesce(
           (select public.a_eur(pr.precio, pr.moneda, pr.fecha) from precios pr where pr.activo_id = p.activo_id and pr.fecha <= d.fecha
             order by pr.fecha desc limit 1),
           (select o.importe_eur / nullif(o.cantidad, 0) / public.ajuste_split(o.activo_id, o.fecha, d.fecha) from operaciones o
             where o.activo_id = p.activo_id and o.fecha <= d.fecha and o.motivo not in ('split', 'contrasplit')
             order by o.fecha desc, o.id desc limit 1))), 2) as valor
  from dias d cross join pos p
  join activos a on a.id = p.activo_id
  cross join lateral (
    select sum(case when o.tipo = 'compra' then o.cantidad else -o.cantidad end) as cantidad
    from operaciones o where o.activo_id = p.activo_id and o.titular_id = p.titular_id and o.fecha <= d.fecha
  ) q
  where q.cantidad > 0.0001
  group by 1, 2, 3
  order by 1;
end $$;

create or replace function public.patrimonio(con_operaciones boolean default false)
returns table (fecha date, valor numeric, aportado numeric)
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
    union select distinct o.fecha from operaciones o where con_operaciones and o.motivo = 'normal'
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
                         from operaciones o where o.motivo = 'normal' and o.fecha <= d.fecha), 0), 2)
  from dias d left join val v on v.fecha = d.fecha
  order by d.fecha;
end $$;
