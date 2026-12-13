-- 037 (11-dic-2026): series de Yahoo para comparar activos que no estan en la cartera (plata, indices...).
-- pedir_serie(sim) lanza la descarga (10 años diarios); guardar_serie(sim) la recoge y la guarda en euros.
-- Si la moneda no es EUR solo se guarda desde 2016 (no hay tipos de cambio anteriores).

create table if not exists public.series_externas (
  simbolo text primary key,
  nombre text, moneda text, datos jsonb, actualizado timestamptz,
  request_id bigint, pedido_en timestamptz
);
alter table public.series_externas enable row level security;
drop policy if exists miembros_leen on public.series_externas;
create policy miembros_leen on public.series_externas for select to authenticated using (public.es_miembro());
grant select on public.series_externas to authenticated;

create or replace function public.pedir_serie(sim text)
returns boolean language plpgsql security definer set search_path = public, net as $$
begin
  if not public.es_miembro() then raise exception 'sin acceso'; end if;
  if sim !~ '^[A-Za-z0-9.^=_-]{1,24}$' then raise exception 'simbolo no valido'; end if;
  if exists (select 1 from series_externas where simbolo = sim and (actualizado > now() - interval '12 hours' or pedido_en > now() - interval '1 minute')) then
    return false;
  end if;
  insert into series_externas (simbolo, request_id, pedido_en)
  values (sim, net.http_get(
    url := 'https://query1.finance.yahoo.com/v8/finance/chart/' || replace(replace(sim, '^', '%5E'), '=', '%3D') || '?interval=1d&range=10y',
    headers := '{"User-Agent": "Mozilla/5.0"}'::jsonb, timeout_milliseconds := 30000), now())
  on conflict (simbolo) do update set request_id = excluded.request_id, pedido_en = excluded.pedido_en;
  return true;
end $$;

-- Devuelve 'ok', 'pendiente', 'error' o 'sin_peticion'
create or replace function public.guardar_serie(sim text)
returns text language plpgsql security definer set search_path = public, net as $$
declare req bigint; st integer; cont text; r jsonb; mon text; dat jsonb;
begin
  if not public.es_miembro() then raise exception 'sin acceso'; end if;
  select request_id into req from series_externas where simbolo = sim;
  if req is null then return 'sin_peticion'; end if;
  select status_code, content into st, cont from net._http_response where id = req;
  if not found then return 'pendiente'; end if;
  if st <> 200 then update series_externas set request_id = null where simbolo = sim; return 'error'; end if;
  r := (cont::jsonb) -> 'chart' -> 'result' -> 0;
  if r is null or r -> 'timestamp' is null then update series_externas set request_id = null where simbolo = sim; return 'error'; end if;
  mon := r -> 'meta' ->> 'currency';
  select jsonb_agg(jsonb_build_array(x.f, round(public.a_eur(x.c, mon, x.f), 6)) order by x.f) into dat
  from (
    select distinct on (to_timestamp(t.ts::bigint)::date) to_timestamp(t.ts::bigint)::date as f, (c.cl #>> '{}')::numeric as c
    from jsonb_array_elements_text(r -> 'timestamp') with ordinality t(ts, i)
    join jsonb_array_elements(r -> 'indicators' -> 'quote' -> 0 -> 'close') with ordinality c(cl, j) on t.i = c.j
    where jsonb_typeof(c.cl) = 'number'
    order by to_timestamp(t.ts::bigint)::date, t.i desc
  ) x
  where coalesce(mon, 'EUR') = 'EUR' or x.f >= date '2016-01-01';
  update series_externas set
    nombre = coalesce(r -> 'meta' ->> 'longName', r -> 'meta' ->> 'shortName', sim), moneda = mon,
    datos = coalesce(dat, '[]'::jsonb), actualizado = now(), request_id = null
  where simbolo = sim;
  return 'ok';
end $$;

revoke all on function public.pedir_serie(text), public.guardar_serie(text) from public, anon;
grant execute on function public.pedir_serie(text), public.guardar_serie(text) to authenticated;
