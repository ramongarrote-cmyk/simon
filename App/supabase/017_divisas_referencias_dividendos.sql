-- 017 (8-dic-2026): divisas, precios en euros, series de referencia, deteccion de dividendos e historicos.

-- ---------- 1. Tipos de cambio y conversion a euros ----------
create or replace function public.por_eur(m text, f date) returns numeric
language sql stable set search_path = public as $$
  select coalesce(
    (select por_eur from tipos_cambio where moneda = m and fecha <= f order by fecha desc limit 1),
    (select por_eur from tipos_cambio where moneda = m order by fecha limit 1))
$$;
create or replace function public.a_eur(precio numeric, m text, f date) returns numeric
language sql stable set search_path = public as $$
  select case when m is null or m = 'EUR' then precio
              when m in ('GBp', 'GBX') then precio / 100 / public.por_eur('GBP', f)
              else precio / public.por_eur(m, f) end
$$;
grant execute on function public.por_eur(text, date), public.a_eur(numeric, text, date) to authenticated;

create or replace view public.precios_eur with (security_invoker = true) as
select activo_id, fecha, public.a_eur(precio, moneda, fecha) as precio, moneda as moneda_original, precio as precio_original
from public.precios;
grant select on public.precios_eur to authenticated;

drop view if exists public.ultimo_precio;
create view public.ultimo_precio with (security_invoker = true) as
select distinct on (activo_id) activo_id, fecha, public.a_eur(precio, moneda, fecha) as precio
from public.precios order by activo_id, fecha desc;
grant select on public.ultimo_precio to authenticated;

-- evolucion() y patrimonio() valoran en euros (si falta el cambio, usan el precio de la ultima orden)
create or replace function public.evolucion(desde date)
returns table (fecha date, pata text, en_sistema boolean, valor numeric)
language sql stable security invoker set search_path = public as $$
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
  order by 1
$$;

create or replace function public.patrimonio(con_operaciones boolean default false)
returns table (fecha date, valor numeric, aportado numeric)
language sql stable security invoker set search_path = public as $$
  with lim as (select min(fecha) as ini from operaciones),
  dias as (
    select (date_trunc('month', m) + interval '1 month - 1 day')::date as fecha
    from lim, generate_series(date_trunc('month', lim.ini), date_trunc('month', current_date) - interval '1 month', interval '1 month') m
    union select current_date
    union select distinct o.fecha from operaciones o where con_operaciones and o.motivo = 'normal'
  ),
  pos as (select activo_id, titular_id from operaciones group by 1, 2),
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
  from dias d left join val v using (fecha)
  order by d.fecha
$$;

-- ---------- 2. Series externas: tipos de cambio y referencias para comparar ----------
create table if not exists public.referencias (
  serie text not null, fecha date not null, valor numeric not null, primary key (serie, fecha)
);
alter table public.referencias enable row level security;
drop policy if exists miembros_ven on public.referencias;
create policy miembros_ven on public.referencias for select to authenticated using (public.es_miembro());
grant select on public.referencias to authenticated;

create table if not exists public.peticiones_series (
  request_id bigint primary key, tipo text not null, clave text not null, pedido_en timestamptz not null default now()
);
alter table public.peticiones_series enable row level security;

insert into public.configuracion (clave, valor) values
  ('divisas', '["USD","CHF","DKK","GBP","JPY"]'),
  ('referencias', '{"rv": "EUNL.DE", "rf_candidatas": ["EUNA.DE", "AGGH.MI", "AGGH.AS"]}')
on conflict (clave) do nothing;

create or replace function public.pedir_series(rango text default '1mo')
returns integer language plpgsql security definer set search_path = public, net as $$
declare m text; s text; n integer := 0; cfg jsonb;
begin
  for m in select jsonb_array_elements_text(valor) from configuracion where clave = 'divisas' loop
    insert into peticiones_series values (net.http_get(
      url := 'https://query1.finance.yahoo.com/v8/finance/chart/EUR' || m || '=X?interval=1d&range=' || rango,
      headers := '{"User-Agent": "Mozilla/5.0"}'::jsonb, timeout_milliseconds := 20000), 'fx', m);
    n := n + 1;
  end loop;
  select valor into cfg from configuracion where clave = 'referencias';
  for s in select cfg ->> 'rv' union select jsonb_array_elements_text(cfg -> 'rf_candidatas') union select cfg ->> 'rf' loop
    if s is not null then
      insert into peticiones_series values (net.http_get(
        url := 'https://query1.finance.yahoo.com/v8/finance/chart/' || s || '?interval=1d&range=' || rango,
        headers := '{"User-Agent": "Mozilla/5.0"}'::jsonb, timeout_milliseconds := 20000), 'ref', s);
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

create or replace function public.guardar_series()
returns integer language plpgsql security definer set search_path = public, net as $$
declare p record; r jsonb; n integer := 0; k integer;
begin
  for p in select ps.request_id, ps.tipo, ps.clave, h.content, h.status_code
           from peticiones_series ps join net._http_response h on h.id = ps.request_id loop
    if p.status_code = 200 then
      r := (p.content::jsonb) -> 'chart' -> 'result' -> 0;
      if p.tipo = 'fx' then
        insert into tipos_cambio (moneda, fecha, por_eur)
        select p.clave, to_timestamp(t::bigint)::date, c::numeric
        from jsonb_array_elements_text(r -> 'timestamp') with ordinality as ts(t, i)
        join jsonb_array_elements(r -> 'indicators' -> 'quote' -> 0 -> 'close') with ordinality as cl(c, j) on i = j
        where jsonb_typeof(c) = 'number'
        on conflict (moneda, fecha) do update set por_eur = excluded.por_eur;
      else
        insert into referencias (serie, fecha, valor)
        select p.clave, to_timestamp(t::bigint)::date, c::numeric
        from jsonb_array_elements_text(r -> 'timestamp') with ordinality as ts(t, i)
        join jsonb_array_elements(r -> 'indicators' -> 'quote' -> 0 -> 'close') with ordinality as cl(c, j) on i = j
        where jsonb_typeof(c) = 'number'
        on conflict (serie, fecha) do update set valor = excluded.valor;
      end if;
      get diagnostics k = row_count; n := n + k;
    end if;
    delete from peticiones_series where request_id = p.request_id;
  end loop;
  delete from peticiones_series where pedido_en < now() - interval '1 day';
  return n;
end $$;
revoke all on function public.pedir_series(text), public.guardar_series() from public, anon, authenticated;

-- ---------- 3. Dividendos detectados, pendientes de confirmar en la app ----------
create table if not exists public.dividendos_pendientes (
  id bigserial primary key,
  activo_id integer not null references public.activos(id) on delete cascade,
  titular_id integer not null references public.titulares(id),
  fecha date not null,                 -- fecha ex-dividendo
  por_accion numeric not null,
  moneda text not null,
  cantidad numeric not null,           -- titulos que se tenian antes de la fecha ex
  estado text not null default 'pendiente' check (estado in ('pendiente', 'confirmado', 'descartado')),
  creado_en timestamptz not null default now(),
  unique (activo_id, titular_id, fecha)
);
alter table public.dividendos_pendientes enable row level security;
drop policy if exists miembros_todo on public.dividendos_pendientes;
create policy miembros_todo on public.dividendos_pendientes for all to authenticated using (public.es_miembro()) with check (public.es_miembro());
grant select, update on public.dividendos_pendientes to authenticated;

create or replace function public.pedir_precios(rango text default '1mo')
returns integer language plpgsql security definer set search_path = public, net as $$
declare a record; n integer := 0;
begin
  for a in select id, simbolo_precio from activos
           where simbolo_precio is not null and fuente_precio = 'yahoo' and vigente loop
    insert into peticiones_precio (request_id, activo_id, fuente)
    values (net.http_get(
              url := 'https://query1.finance.yahoo.com/v8/finance/chart/' || a.simbolo_precio
                     || '?interval=1d&events=div&range=' || rango,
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

-- Historico completo, una vez, de activos ya cerrados (no entran en el cron diario porque no son vigentes)
create or replace function public.pedir_historico(rango text default 'max')
returns integer language plpgsql security definer set search_path = public, net as $$
declare a record; n integer := 0;
begin
  for a in select id, simbolo_precio from activos
           where simbolo_precio is not null and fuente_precio = 'yahoo' and not vigente
             and not exists (select 1 from precios pr where pr.activo_id = activos.id) loop
    insert into peticiones_precio (request_id, activo_id, fuente)
    values (net.http_get(
              url := 'https://query1.finance.yahoo.com/v8/finance/chart/' || a.simbolo_precio || '?interval=1d&range=' || rango,
              headers := '{"User-Agent": "Mozilla/5.0"}'::jsonb, timeout_milliseconds := 30000), a.id, 'yahoo');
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
      -- Dividendos de los ultimos 60 dias de posiciones que se tenian antes de la fecha ex
      insert into dividendos_pendientes (activo_id, titular_id, fecha, por_accion, moneda, cantidad)
      select p.activo_id, q.titular_id, ev.fecha, ev.importe, coalesce(r -> 'meta' ->> 'currency', 'EUR'), q.cantidad
      from (select to_timestamp((e.value ->> 'date')::bigint)::date as fecha, (e.value ->> 'amount')::numeric as importe
            from jsonb_each(coalesce(r -> 'events' -> 'dividends', '{}'::jsonb)) e) ev
      cross join lateral (
        select o.titular_id, sum(case when o.tipo = 'compra' then o.cantidad else -o.cantidad end) as cantidad
        from operaciones o where o.activo_id = p.activo_id and o.fecha < ev.fecha group by o.titular_id
      ) q
      where q.cantidad > 0.0001 and ev.fecha >= current_date - 60
        and not exists (select 1 from dividendos d where d.activo_id = p.activo_id and d.titular_id = q.titular_id
                        and d.fecha between ev.fecha - 5 and ev.fecha + 60)
      on conflict (activo_id, titular_id, fecha) do nothing;
    elsif p.status_code = 200 and p.fuente = 'ft' then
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
revoke all on function public.pedir_precios(text), public.pedir_historico(text), public.guardar_precios() from public, anon, authenticated;

-- Cron: series a la vez que los precios
select cron.schedule('series_pedir_noche',   '0 22 * * *',  $$select public.pedir_series('1mo')$$);
select cron.schedule('series_guardar_noche', '10 22 * * *', $$select public.guardar_series()$$);
select cron.schedule('series_pedir_manana',  '0 8 * * *',   $$select public.pedir_series('1mo')$$);
select cron.schedule('series_guardar_manana','10 8 * * *',  $$select public.guardar_series()$$);

-- ---------- 4. Simbolos validados (precio de Yahoo frente a las ordenes, error medio <= 3 %) ----------
update public.activos set simbolo_precio = s.sim, fuente_precio = 'yahoo'
from (values
  ('A.Dominguez', 'ADZ.MC'),
  ('A3M', 'A3M.MC'),
  ('AC LVMH', 'MC.PA'),
  ('Acciona', 'ANA.MC'),
  ('Acerinox', 'ACX.MC'),
  ('Almirall', 'ALM.MC'),
  ('Alphabet', 'GOOG'),
  ('Amadeus It Group', 'AMS.MC'),
  ('Amazon', 'AMZN'),
  ('Amgen', 'AMGN'),
  ('Apple Inc', 'AAPL'),
  ('Asml', 'ASML.AS'),
  ('Audax Renovables', '54F.F'),
  ('Axa Tresor Court Terme C', '0P00000F24.F'),
  ('Axcelis', 'ACLS'),
  ('Banco Com Portug', '0RJN.IL'),
  ('Bbva', 'BBVA.MC'),
  ('Caixabank S,A,', 'CABK.MC'),
  ('Carrier Global', 'CARR'),
  ('Cie Automotive', 'CIE.MC'),
  ('Ebro Foods', 'EBRO.MC'),
  ('Enagas', 'ENG.MC'),
  ('Ence Energia Y Ce', 'ENC.MC'),
  ('Eni Spa', 'ENI.DU'),
  ('Essilorluxottica', 'EL.PA'),
  ('Estee Lauder', 'EL'),
  ('Ezentis', '0QIH.L'),
  ('Fidelity MSCI World Index Fund P-ACC-EUR', '0P0001CLDK.F'),
  ('Fluidra', 'FDR.MC'),
  ('Global Dominion', 'DOM.MC'),
  ('Grifols', 'GRF.MC'),
  ('Groupama Tresorerie IC', '0P00000LRT.F'),
  ('Hermes Inter', 'RMS.VI'),
  ('Hershey Co', 'HSY'),
  ('Home Depot', 'HD'),
  ('Horos Value Internacional FI', '0P0001DFE8.F'),
  ('Iberdrola Sa', 'IBE1.MU'),
  ('Impresa', 'IPR.LS'),
  ('Indexa Mas Rentabilidad Acciones', '0P0001971O.F'),
  ('Inditex', 'IXD1.DE'),
  ('Indra Sistem S-A', 'IDA.DU'),
  ('Inmobiliaria Colonial', 'HSC2.MU'),
  ('Intel Corp', 'INTC'),
  ('L''Oreal', 'OR.PA'),
  ('Legrand', 'LR.PA'),
  ('Lleidanetworks', 'LLN.MC'),
  ('McDonalds', 'MCD'),
  ('Melia Hotels Int', 'MEL.MC'),
  ('Merck KGaA', 'MRK.DE'),
  ('Merlin Prop', '0QVM.IL'),
  ('Meta', 'META'),
  ('Microsoft Corp.', 'MSFT'),
  ('Mmm', 'MMM'),
  ('Msci', 'MSCI'),
  ('Nestlé', 'NESN.SW'),
  ('Nike', 'NKE'),
  ('OLD DOMINION FREIGHT LINE', 'ODFL'),
  ('Oracle', 'ORCL'),
  ('PACCAR', 'PAE.DU'),
  ('Paypal', 'PYPL'),
  ('Pharol', '0FQ8.L'),
  ('Physical Gold (PPFB)', 'PPFB.DE'),
  ('Physical Silver (8PSB)', '8PSB.DE'),
  ('Realia', 'RLIA.MC'),
  ('Red Electrica', 'REE.VI'),
  ('Repsol Sa', '0NQG.IL'),
  ('Rovi', 'ROVI.MC'),
  ('SHIBA INU', 'SHIB-EUR'),
  ('SPDR MSCI ACWI / SPYY / IE00B44Z5B48', 'SPYY.DE'),
  ('Sacyr Sa', 'VHM.MU'),
  ('Solaria', 'SLR.MC'),
  ('Telefonica', 'TEF.MC'),
  ('VERISK ANALYTICS', 'VRSK.VI'),
  ('VUAA', 'VUAA.DE'),
  ('Vanguard 20+y euro treasury fund', '0P0000CV2T.F'),
  ('Veeva Systems', 'VEEV'),
  ('Verallia', 'VRLA.PA'),
  ('Viscofan', 'VIS.MC'),
  ('Vocento', 'VOC.MC'),
  ('Walmart', 'WMT'),
  ('iShares Core MSCI World', 'EUNL.DE'),
  ('iShares Core S&P500 / SXR8', 'SXR8.DE'),
  ('iShares Developed World Index (IE) Acc EUR clase S', '0P0001XF40.F')
) s(nom, sim)
where activos.nombre = s.nom and activos.simbolo_precio is null;

-- ---------- 5. Cargas iniciales ----------
select public.pedir_series('max') as series, public.pedir_historico('max') as historicos,
       (select count(*) from activos where simbolo_precio is not null) as con_simbolo;
