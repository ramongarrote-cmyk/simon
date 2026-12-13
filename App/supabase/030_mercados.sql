-- 030 (9-dic-2026): "Mercados", termometro con la ultima cotizacion de indices, futuros, oro, plata y EUR/USD.
-- El servidor pide a Yahoo la barra de hoy (cada 5 min) de cada simbolo y guarda precio, cierre anterior,
-- hora de la cotizacion y la serie intradia (para el minigrafico). La app lo pide al abrir la pantalla.

create table if not exists public.mercados (
  simbolo text primary key,
  nombre text not null,
  detalle text,
  orden smallint not null,
  decimales smallint not null default 2,
  precio numeric, anterior numeric, hora timestamptz, moneda text, serie jsonb, actualizado timestamptz
);
alter table public.mercados enable row level security;
drop policy if exists miembros_leen on public.mercados;
create policy miembros_leen on public.mercados for select to authenticated using (public.es_miembro());
grant select on public.mercados to authenticated;

insert into public.mercados (simbolo, nombre, detalle, orden, decimales) values
  ('^IBEX',    'IBEX 35',            'Índice',                 1, 2),
  ('^GSPC',    'S&P 500',            'Índice',                 2, 2),
  ('ES=F',     'S&P 500 futuro',     'Futuro E-mini',          3, 2),
  ('^IXIC',    'Nasdaq Composite',   'Índice',                 4, 2),
  ('NQ=F',     'Nasdaq 100 futuro',  'Futuro E-mini',          5, 2),
  ('GC=F',     'Oro',                'Futuro, USD/onza',       6, 2),
  ('SI=F',     'Plata',              'Futuro, USD/onza',       7, 3),
  ('EURUSD=X', 'EUR/USD',            'Divisa',                 8, 4)
on conflict (simbolo) do update set nombre = excluded.nombre, detalle = excluded.detalle, orden = excluded.orden, decimales = excluded.decimales;

create table if not exists public.peticiones_mercados (request_id bigint primary key, simbolo text not null, pedido_en timestamptz not null default now());
alter table public.peticiones_mercados enable row level security;

-- Paso 1: lanza las peticiones (como mucho una vez cada 30 s). Devuelve cuantas se han pedido.
create or replace function public.pedir_mercados()
returns integer language plpgsql security definer set search_path = public, net as $$
declare m record; n integer := 0;
begin
  if not public.es_miembro() then raise exception 'sin acceso'; end if;
  if exists (select 1 from peticiones_mercados where pedido_en > now() - interval '30 seconds') then return 0; end if;
  delete from peticiones_mercados where pedido_en < now() - interval '5 minutes';
  for m in select simbolo from mercados loop
    insert into peticiones_mercados (request_id, simbolo)
    values (net.http_get(
      url := 'https://query1.finance.yahoo.com/v8/finance/chart/' || replace(replace(m.simbolo, '^', '%5E'), '=', '%3D') || '?interval=5m&range=1d',
      headers := '{"User-Agent": "Mozilla/5.0"}'::jsonb, timeout_milliseconds := 15000), m.simbolo);
    n := n + 1;
  end loop;
  return n;
end $$;

-- Paso 2: guarda lo que ya haya llegado. Devuelve cuantas peticiones siguen pendientes.
create or replace function public.guardar_mercados()
returns integer language plpgsql security definer set search_path = public, net as $$
declare p record; r jsonb; pend integer;
begin
  if not public.es_miembro() then raise exception 'sin acceso'; end if;
  for p in select pm.request_id, pm.simbolo, h.status_code, h.content
           from peticiones_mercados pm join net._http_response h on h.id = pm.request_id loop
    if p.status_code = 200 then
      begin
        r := (p.content::jsonb) -> 'chart' -> 'result' -> 0;
        update mercados set
          precio = (r -> 'meta' ->> 'regularMarketPrice')::numeric,
          anterior = coalesce((r -> 'meta' ->> 'chartPreviousClose')::numeric, (r -> 'meta' ->> 'previousClose')::numeric),
          hora = to_timestamp((r -> 'meta' ->> 'regularMarketTime')::bigint),
          moneda = r -> 'meta' ->> 'currency',
          serie = jsonb_path_query_array(r, '$.indicators.quote[0].close[*] ? (@ != null)'),
          actualizado = now()
        where simbolo = p.simbolo and r -> 'meta' ->> 'regularMarketPrice' is not null;
      exception when others then null;
      end;
    end if;
    delete from peticiones_mercados where request_id = p.request_id;
  end loop;
  select count(*) into pend from peticiones_mercados where pedido_en > now() - interval '2 minutes';
  return pend;
end $$;

revoke all on function public.pedir_mercados(), public.guardar_mercados() from public, anon;
grant execute on function public.pedir_mercados(), public.guardar_mercados() to authenticated;

-- Primera carga (como postgres no hay es_miembro: se lanza a mano)
do $$
declare m record;
begin
  for m in select simbolo from public.mercados loop
    insert into public.peticiones_mercados (request_id, simbolo)
    values (net.http_get(
      url := 'https://query1.finance.yahoo.com/v8/finance/chart/' || replace(replace(m.simbolo, '^', '%5E'), '=', '%3D') || '?interval=5m&range=1d',
      headers := '{"User-Agent": "Mozilla/5.0"}'::jsonb, timeout_milliseconds := 15000), m.simbolo);
  end loop;
end $$;
