-- 027 (9-dic-2026): cotizacion al momento al pulsar "Recargar datos".
-- Los precios solo se actualizaban a las 8:00 y 22:00 UTC; durante el dia "hoy" no tenia precio propio y la
-- rentabilidad del dia salia 0 EUR. Ahora la app puede pedir la cotizacion actual de ETF/acciones/ETC (Yahoo, barra de
-- hoy) y el tipo de cambio; se guarda como precio de hoy y el cierre de la noche lo sustituye por el definitivo.
-- Los fondos no cambian: su valor liquidativo se publica una vez al dia.

create table if not exists public.cotizacion_al_momento (id smallint primary key default 1, pedido_en timestamptz not null);
alter table public.cotizacion_al_momento enable row level security;

-- Paso 1: lanza las peticiones (como mucho una vez cada 2 minutos). Devuelve cuantas se han pedido.
create or replace function public.pedir_cotizaciones()
returns integer language plpgsql security definer set search_path = public, net as $$
declare a record; m text; n integer := 0; ult timestamptz;
begin
  if not public.es_miembro() then raise exception 'sin acceso'; end if;
  select pedido_en into ult from cotizacion_al_momento where id = 1;
  if ult is not null and ult > now() - interval '2 minutes' then return 0; end if;
  insert into cotizacion_al_momento (id, pedido_en) values (1, now()) on conflict (id) do update set pedido_en = now();
  for a in select id, simbolo_precio from activos
           where simbolo_precio is not null and fuente_precio = 'yahoo' and vigente and simbolo_precio not like '0P%' loop
    insert into peticiones_precio (request_id, activo_id, fuente)
    values (net.http_get(
              url := 'https://query1.finance.yahoo.com/v8/finance/chart/' || a.simbolo_precio || '?interval=1d&range=1d',
              headers := '{"User-Agent": "Mozilla/5.0"}'::jsonb, timeout_milliseconds := 15000), a.id, 'yahoo');
    n := n + 1;
  end loop;
  for m in select jsonb_array_elements_text(valor) from configuracion where clave = 'divisas' loop
    insert into peticiones_series values (net.http_get(
      url := 'https://query1.finance.yahoo.com/v8/finance/chart/EUR' || m || '=X?interval=1d&range=1d',
      headers := '{"User-Agent": "Mozilla/5.0"}'::jsonb, timeout_milliseconds := 15000), 'fx', m);
    n := n + 1;
  end loop;
  return n;
end $$;

-- Paso 2: guarda lo que ya haya llegado. Devuelve cuantas peticiones siguen pendientes (la app reintenta si quedan).
create or replace function public.guardar_cotizaciones()
returns integer language plpgsql security definer set search_path = public, net as $$
declare pend integer;
begin
  if not public.es_miembro() then raise exception 'sin acceso'; end if;
  perform public.guardar_precios();
  perform public.guardar_series();
  select count(*) into pend from peticiones_precio where pedido_en > now() - interval '5 minutes';
  return pend;
end $$;

revoke all on function public.pedir_cotizaciones(), public.guardar_cotizaciones() from public, anon;
grant execute on function public.pedir_cotizaciones(), public.guardar_cotizaciones() to authenticated;
