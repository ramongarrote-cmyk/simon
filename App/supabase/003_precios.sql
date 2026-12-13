-- =====================================================================
-- Precios diarios automaticos (Yahoo Finance) con pg_net + pg_cron.
-- pedir_precios() lanza las peticiones; guardar_precios() lee las respuestas
-- unos minutos despues y actualiza la tabla precios.
-- =====================================================================
create extension if not exists pg_net;
create extension if not exists pg_cron;

update public.activos set simbolo_precio = s.sim, fuente_precio = 'yahoo'
from (values ('Axa Tresor Court Terme C', '0P00000F24.F'),
             ('Groupama Tresorerie IC', '0P00000LRT.F'),
             ('iShares Developed World Index (IE) Acc EUR clase S', '0P0001XF40.F'),
             ('Fidelity MSCI World Index Fund P-ACC-EUR', '0P0001CLDK.F'),
             ('iShares Core MSCI World', 'EUNL.DE')) as s(nom, sim)
where activos.nombre = s.nom;

create table if not exists public.peticiones_precio (
  request_id bigint primary key,
  activo_id  integer not null references public.activos(id) on delete cascade,
  pedido_en  timestamptz not null default now()
);
alter table public.peticiones_precio enable row level security;

create or replace function public.pedir_precios(rango text default '1mo')
returns integer language plpgsql security definer set search_path = public, net as $$
declare a record; n integer := 0;
begin
  for a in select id, simbolo_precio from activos
           where simbolo_precio is not null and fuente_precio = 'yahoo' and vigente loop
    insert into peticiones_precio (request_id, activo_id)
    values (net.http_get(
              url := 'https://query1.finance.yahoo.com/v8/finance/chart/' || a.simbolo_precio
                     || '?interval=1d&range=' || rango,
              headers := '{"User-Agent": "Mozilla/5.0"}'::jsonb,
              timeout_milliseconds := 20000), a.id);
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.guardar_precios()
returns integer language plpgsql security definer set search_path = public, net as $$
declare p record; r jsonb; n integer := 0;
begin
  for p in select pp.request_id, pp.activo_id, h.content, h.status_code
           from peticiones_precio pp join net._http_response h on h.id = pp.request_id loop
    if p.status_code = 200 then
      r := (p.content::jsonb) -> 'chart' -> 'result' -> 0;
      insert into precios (activo_id, fecha, precio, moneda, fuente)
      select p.activo_id, to_timestamp(t::bigint)::date, c::numeric, coalesce(r -> 'meta' ->> 'currency', 'EUR'), 'yahoo'
      from jsonb_array_elements_text(r -> 'timestamp') with ordinality as ts(t, i)
      join jsonb_array_elements(r -> 'indicators' -> 'quote' -> 0 -> 'close') with ordinality as cl(c, j) on i = j
      where jsonb_typeof(c) = 'number'
      on conflict (activo_id, fecha) do update set precio = excluded.precio, moneda = excluded.moneda, fuente = 'yahoo';
      get diagnostics n = row_count;
    end if;
    delete from peticiones_precio where request_id = p.request_id;
  end loop;
  delete from peticiones_precio where pedido_en < now() - interval '1 day';
  return n;
end $$;

revoke all on function public.pedir_precios(text) from public, anon, authenticated;
revoke all on function public.guardar_precios() from public, anon, authenticated;

-- Todos los dias: a las 22:00 y a las 08:00 (hora UTC) se piden; 10 minutos despues se guardan.
-- (los fondos publican el valor liquidativo con un dia de retraso)
select cron.schedule('precios_pedir_noche',   '0 22 * * *',  $$select public.pedir_precios('1mo')$$);
select cron.schedule('precios_guardar_noche', '10 22 * * *', $$select public.guardar_precios()$$);
select cron.schedule('precios_pedir_manana',  '0 8 * * *',   $$select public.pedir_precios('1mo')$$);
select cron.schedule('precios_guardar_manana','10 8 * * *',  $$select public.guardar_precios()$$);

-- Carga inicial del historico de los activos vigentes
select public.pedir_precios('10y');
