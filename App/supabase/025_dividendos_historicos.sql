-- 025 (8-dic-2026): historico de dividendos de Yahoo para buscar cobros que no se anotaron.
-- Se guarda aparte (div_historico); solo se pasan a dividendos_pendientes los que Ramon apruebe.
create table if not exists public.div_historico (
  activo_id integer not null references public.activos(id) on delete cascade,
  fecha date not null, por_accion numeric not null, moneda text not null,
  primary key (activo_id, fecha)
);
alter table public.div_historico enable row level security;
create table if not exists public.peticiones_div (request_id bigint primary key, activo_id integer not null, pedido_en timestamptz not null default now());
alter table public.peticiones_div enable row level security;

create or replace function public.pedir_div_historico()
returns integer language plpgsql security definer set search_path = public, net as $$
declare a record; n integer := 0;
begin
  for a in select id, simbolo_precio from activos where simbolo_precio is not null and fuente_precio = 'yahoo' loop
    insert into peticiones_div values (net.http_get(
      url := 'https://query1.finance.yahoo.com/v8/finance/chart/' || a.simbolo_precio
             || '?interval=1mo&events=div&period1=1451606400&period2=' || extract(epoch from now())::bigint,
      headers := '{"User-Agent": "Mozilla/5.0"}'::jsonb, timeout_milliseconds := 30000), a.id);
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.guardar_div_historico()
returns integer language plpgsql security definer set search_path = public, net as $$
declare p record; r jsonb; n integer := 0; k integer;
begin
  for p in select pd.request_id, pd.activo_id, h.content, h.status_code
           from peticiones_div pd join net._http_response h on h.id = pd.request_id loop
    if p.status_code = 200 then
      r := (p.content::jsonb) -> 'chart' -> 'result' -> 0;
      insert into div_historico (activo_id, fecha, por_accion, moneda)
      select p.activo_id, to_timestamp((e.value ->> 'date')::bigint)::date, (e.value ->> 'amount')::numeric,
             coalesce(r -> 'meta' ->> 'currency', 'EUR')
      from jsonb_each(coalesce(r -> 'events' -> 'dividends', '{}'::jsonb)) e
      on conflict (activo_id, fecha) do update set por_accion = excluded.por_accion, moneda = excluded.moneda;
      get diagnostics k = row_count; n := n + k;
    end if;
    delete from peticiones_div where request_id = p.request_id;
  end loop;
  return n;
end $$;
revoke all on function public.pedir_div_historico(), public.guardar_div_historico() from public, anon, authenticated;

select public.pedir_div_historico() as peticiones;
