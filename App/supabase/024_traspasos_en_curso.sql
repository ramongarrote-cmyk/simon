-- 024 (8-dic-2026): traspasos en curso. Entre la venta del fondo de origen y la compra del de destino el dinero no
-- estaba en ninguna posicion y la cartera "caia" (dientes de sierra en el beneficio acumulado). Ahora se cuenta
-- como parte de la cartera (en la pata de destino) y los traspasos con sus dos patas dejan de ser flujos.

create or replace view public.traspasos_pareados as
select traspaso_id from public.operaciones
where motivo = 'traspaso' and traspaso_id is not null
group by traspaso_id having bool_or(tipo = 'venta') and bool_or(tipo = 'compra');
revoke all on public.traspasos_pareados from anon, authenticated;

-- Dinero en transito en la fecha f, repartido entre las compras de destino aun pendientes
create or replace function public.transito(f date)
returns table (activo_id integer, valor numeric) language sql stable set search_path = public as $$
  with g as (
    select o.traspaso_id,
           sum(case when o.tipo = 'venta' and o.fecha <= f then o.importe_eur else 0 end)
         - sum(case when o.tipo = 'compra' and o.fecha <= f then o.importe_eur else 0 end) as pendiente,
           sum(case when o.tipo = 'compra' and o.fecha > f then o.importe_eur else 0 end) as por_comprar
    from operaciones o
    where o.motivo = 'traspaso' and o.traspaso_id in (select traspaso_id from traspasos_pareados)
    group by o.traspaso_id
    having bool_or(o.tipo = 'venta' and o.fecha <= f) and bool_or(o.tipo = 'compra' and o.fecha > f)
  )
  select c.activo_id, g.pendiente * c.importe_eur / nullif(g.por_comprar, 0)
  from g join operaciones c on c.traspaso_id = g.traspaso_id and c.tipo = 'compra' and c.fecha > f
  where g.pendiente > 0
$$;
revoke execute on function public.transito(date) from public, anon, authenticated;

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
  union all
  -- Dinero de un traspaso en curso (vendido el origen, sin comprar aun el destino): cuenta en la pata de destino
  select d.fecha, a.pata::text, a.en_sistema, round(sum(tr.valor), 2)
  from dias d cross join lateral public.transito(d.fecha) tr join activos a on a.id = tr.activo_id
  group by 1, 2, 3
  order by 1;
end $$;


create or replace function public.patrimonio(con_operaciones boolean default false)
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
  select d.fecha, round(coalesce(v.valor, 0) + coalesce((select sum(tr.valor) from public.transito(d.fecha) tr), 0), 2),
         round(coalesce((select sum(case when o.tipo = 'compra' then o.importe_eur else -o.importe_eur end)
                         from operaciones o where o.motivo = 'normal' and o.fecha <= d.fecha), 0), 2),
         round(coalesce((select sum(case when o.tipo = 'compra' then o.importe_eur else -o.importe_eur end)
                         from operaciones o where o.motivo not in ('split', 'contrasplit') and o.fecha <= d.fecha
                           and not (o.traspaso_id is not null and o.traspaso_id in (select traspaso_id from public.traspasos_pareados))), 0), 2)
  from dias d left join val v on v.fecha = d.fecha
  order by d.fecha;
end $$;

revoke execute on function public.evolucion(date), public.patrimonio(boolean) from public, anon;
grant execute on function public.evolucion(date), public.patrimonio(boolean) to authenticated;
