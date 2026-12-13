-- 010: segunda fuente de precios para fondos: pagina publica de historico de Financial Times.
-- Motivo (7-dic-2026): Yahoo/Morningstar publica los monetarios franceses (AXA, Groupama) con 2-3 dias
-- de retraso y FT los tiene antes. FT solo rellena fechas que Yahoo aun no tiene: cuando Yahoo
-- publica esa fecha, su valor (con mas decimales) sustituye al de FT.
-- Se aplica a fondos con ISIN y simbolo de Morningstar en Yahoo (0P...).

alter table public.peticiones_precio add column if not exists fuente text not null default 'yahoo';

create or replace function public.pedir_precios(rango text default '1mo')
returns integer language plpgsql security definer set search_path = public, net as $$
declare a record; n integer := 0;
begin
  for a in select id, simbolo_precio from activos
           where simbolo_precio is not null and fuente_precio = 'yahoo' and vigente loop
    insert into peticiones_precio (request_id, activo_id, fuente)
    values (net.http_get(
              url := 'https://query1.finance.yahoo.com/v8/finance/chart/' || a.simbolo_precio
                     || '?interval=1d&range=' || rango,
              headers := '{"User-Agent": "Mozilla/5.0"}'::jsonb,
              timeout_milliseconds := 20000), a.id, 'yahoo');
    n := n + 1;
  end loop;
  for a in select id, isin from activos
           where isin is not null and simbolo_precio like '0P%' and vigente loop
    insert into peticiones_precio (request_id, activo_id, fuente)
    values (net.http_get(
              url := 'https://markets.ft.com/data/funds/tearsheet/historical?s=' || a.isin || ':EUR',
              headers := '{"User-Agent": "Mozilla/5.0"}'::jsonb,
              timeout_milliseconds := 20000), a.id, 'ft');
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.guardar_precios()
returns integer language plpgsql security definer set search_path = public, net as $$
declare p record; r jsonb; n integer := 0; k integer;
begin
  for p in select pp.request_id, pp.activo_id, pp.fuente, h.content, h.status_code
           from peticiones_precio pp join net._http_response h on h.id = pp.request_id loop
    if p.status_code = 200 and p.fuente = 'yahoo' then
      r := (p.content::jsonb) -> 'chart' -> 'result' -> 0;
      insert into precios (activo_id, fecha, precio, moneda, fuente)
      select p.activo_id, to_timestamp(t::bigint)::date, c::numeric, coalesce(r -> 'meta' ->> 'currency', 'EUR'), 'yahoo'
      from jsonb_array_elements_text(r -> 'timestamp') with ordinality as ts(t, i)
      join jsonb_array_elements(r -> 'indicators' -> 'quote' -> 0 -> 'close') with ordinality as cl(c, j) on i = j
      where jsonb_typeof(c) = 'number'
      on conflict (activo_id, fecha) do update set precio = excluded.precio, moneda = excluded.moneda, fuente = 'yahoo';
      get diagnostics k = row_count; n := n + k;
    elsif p.status_code = 200 and p.fuente = 'ft' then
      -- Filas de la tabla: fecha larga en ingles y columna Close (la cuarta cifra)
      insert into precios (activo_id, fecha, precio, moneda, fuente)
      select p.activo_id, to_date(m[1], 'FMMonth DD, YYYY'), replace(m[2], ',', '')::numeric, 'EUR', 'ft'
      from regexp_matches(p.content,
        '<span class="mod-ui-hide-small-below">[A-Za-z]+, ([A-Za-z]+ [0-9]{2}, [0-9]{4})</span><span[^>]*>[^<]*</span></td><td>[0-9.,]+</td><td>[0-9.,]+</td><td>[0-9.,]+</td><td>([0-9.,]+)</td>',
        'g') as m
      on conflict (activo_id, fecha) do nothing;
      get diagnostics k = row_count; n := n + k;
    end if;
    delete from peticiones_precio where request_id = p.request_id;
  end loop;
  delete from peticiones_precio where pedido_en < now() - interval '1 day';
  return n;
end $$;

revoke all on function public.pedir_precios(text) from public, anon, authenticated;
revoke all on function public.guardar_precios() from public, anon, authenticated;

select public.pedir_precios('1mo') as peticiones;
