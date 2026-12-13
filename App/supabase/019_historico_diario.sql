-- 019: con range=max Yahoo devuelve puntos mensuales. Se borra esa carga gruesa (recien hecha en 017)
-- y se piden datos diarios desde 2016 con period1/period2 (rango 'todo').
delete from public.precios where fuente = 'yahoo' and activo_id in (select id from public.activos where not vigente);
delete from public.tipos_cambio;
delete from public.referencias;
create or replace function public.pedir_series(rango text default '1mo')
returns integer language plpgsql security definer set search_path = public, net as $$
declare m text; s text; n integer := 0; cfg jsonb;
begin
  for m in select jsonb_array_elements_text(valor) from configuracion where clave = 'divisas' loop
    insert into peticiones_series values (net.http_get(
      url := 'https://query1.finance.yahoo.com/v8/finance/chart/EUR' || m || '=X' || case when rango = 'todo' then '?interval=1d&period1=1451606400&period2=' || extract(epoch from now())::bigint else '?interval=1d&range=' || rango end,
      headers := '{"User-Agent": "Mozilla/5.0"}'::jsonb, timeout_milliseconds := 20000), 'fx', m);
    n := n + 1;
  end loop;
  select valor into cfg from configuracion where clave = 'referencias';
  for s in select cfg ->> 'rv' union select jsonb_array_elements_text(cfg -> 'rf_candidatas') union select cfg ->> 'rf' loop
    if s is not null then
      insert into peticiones_series values (net.http_get(
        url := 'https://query1.finance.yahoo.com/v8/finance/chart/' || s || case when rango = 'todo' then '?interval=1d&period1=1451606400&period2=' || extract(epoch from now())::bigint else '?interval=1d&range=' || rango end,
        headers := '{"User-Agent": "Mozilla/5.0"}'::jsonb, timeout_milliseconds := 20000), 'ref', s);
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

create or replace function public.pedir_historico(rango text default 'max')
returns integer language plpgsql security definer set search_path = public, net as $$
declare a record; n integer := 0;
begin
  for a in select id, simbolo_precio from activos
           where simbolo_precio is not null and fuente_precio = 'yahoo' and not vigente
             and not exists (select 1 from precios pr where pr.activo_id = activos.id) loop
    insert into peticiones_precio (request_id, activo_id, fuente)
    values (net.http_get(
              url := 'https://query1.finance.yahoo.com/v8/finance/chart/' || a.simbolo_precio || case when rango = 'todo' then '?interval=1d&period1=1451606400&period2=' || extract(epoch from now())::bigint else '?interval=1d&range=' || rango end,
              headers := '{"User-Agent": "Mozilla/5.0"}'::jsonb, timeout_milliseconds := 30000), a.id, 'yahoo');
    n := n + 1;
  end loop;
  return n;
end $$;

revoke all on function public.pedir_series(text), public.pedir_historico(text) from public, anon, authenticated;
select public.pedir_series('todo') as series, public.pedir_historico('todo') as historicos;
