-- 034 (11-dic-2026): abierto/cerrado segun el horario oficial de la sesion (Yahoo meta.currentTradingPeriod.regular),
-- no segun la antiguedad de la cotizacion (el IBEX llega con ~25-30 min de retraso y salia "cerrado").

alter table public.mercados add column if not exists apertura timestamptz, add column if not exists cierre timestamptz;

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
          apertura = to_timestamp((r -> 'meta' -> 'currentTradingPeriod' -> 'regular' ->> 'start')::bigint),
          cierre = to_timestamp((r -> 'meta' -> 'currentTradingPeriod' -> 'regular' ->> 'end')::bigint),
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

revoke all on function public.guardar_mercados() from public, anon;
grant execute on function public.guardar_mercados() to authenticated;
