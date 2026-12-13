-- 020 (8-dic-2026): rendimiento (timeouts en Rentabilidad y Resumen) y ajuste del modelo 720.

-- ---------- 1. Politicas RLS: es_miembro() se evalua una vez por consulta, no por fila ----------
do $$
declare t text;
begin
  foreach t in array array['titulares','plataformas','activos','alias_activos','operaciones','dividendos','precios',
                           'tipos_cambio','objetivos','instrumento_pata','configuracion','historico_mensual',
                           'valoracion_diaria','cuentas','dividendos_pendientes'] loop
    execute format('drop policy if exists miembros_todo on public.%I', t);
    execute format('create policy miembros_todo on public.%I for all to authenticated using ((select public.es_miembro())) with check ((select public.es_miembro()))', t);
  end loop;
end $$;
drop policy if exists miembros_ven on public.usuarios_app;
create policy miembros_ven on public.usuarios_app for select to authenticated using ((select public.es_miembro()));
drop policy if exists miembros_ven on public.referencias;
create policy miembros_ven on public.referencias for select to authenticated using ((select public.es_miembro()));

-- ---------- 2. evolucion() y patrimonio(): se ejecutan como propietario (sin RLS fila a fila) tras comprobar el acceso ----------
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
           (select o.importe_eur / nullif(o.cantidad, 0) from operaciones o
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
  from dias d left join val v on v.fecha = d.fecha
  order by d.fecha;
end $$;
revoke execute on function public.evolucion(date), public.patrimonio(boolean) from public, anon;
grant execute on function public.evolucion(date), public.patrimonio(boolean) to authenticated;

-- Margen extra por si la red movil va lenta (por defecto 8 s)
alter role authenticated set statement_timeout = '25s';

-- ---------- 3. Modelo 720: decision por plataforma (null = segun el pais de la entidad) ----------
alter table public.plataformas add column if not exists extranjero_720 boolean;
