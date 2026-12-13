-- Posiciones abiertas en una fecha, valoradas como en patrimonio(): ultimo precio conocido hasta ese dia
-- (en euros) o, si no hay, el precio de la ultima operacion. Incluye el dinero en traspaso ese dia.
create or replace function public.posiciones_en(dia date)
returns table (activo_id integer, titular_id integer, cantidad numeric, valor numeric, en_transito boolean)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not public.es_miembro() then raise exception 'sin acceso'; end if;
  return query
  with pos as (
    select o.activo_id, o.titular_id,
           sum(case when o.tipo = 'compra' then o.cantidad else -o.cantidad end) as cantidad
    from operaciones o where o.fecha <= dia group by 1, 2
  )
  select p.activo_id, p.titular_id, p.cantidad,
         round(p.cantidad * coalesce(
           (select public.a_eur(pr.precio, pr.moneda, pr.fecha) from precios pr where pr.activo_id = p.activo_id and pr.fecha <= dia
             order by pr.fecha desc limit 1),
           (select o.importe_eur / nullif(o.cantidad, 0) / public.ajuste_split(o.activo_id, o.fecha, dia) from operaciones o
             where o.activo_id = p.activo_id and o.fecha <= dia and o.motivo not in ('split', 'contrasplit')
             order by o.fecha desc, o.id desc limit 1)), 2),
         false
  from pos p where p.cantidad > 0.0001
  union all
  select tr.activo_id, null::integer, null::numeric, round(tr.valor, 2), true
  from public.transito(dia) tr where tr.valor > 0.005;
end $$;
revoke execute on function public.posiciones_en(date) from public, anon;
grant execute on function public.posiciones_en(date) to authenticated;
