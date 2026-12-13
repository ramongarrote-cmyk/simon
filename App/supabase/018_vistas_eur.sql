-- 018: dividendos (cobrados y pendientes) con el tipo de cambio del dia, para pasarlos a euros en la app.
create or replace view public.dividendos_eur with (security_invoker = true) as
select d.*, case when d.moneda is null or d.moneda = 'EUR' then null else public.por_eur(d.moneda, d.fecha) end as fx_eur
from public.dividendos d;
grant select on public.dividendos_eur to authenticated;

create or replace view public.dividendos_pendientes_eur with (security_invoker = true) as
select p.*, case when p.moneda = 'EUR' then null else public.por_eur(p.moneda, p.fecha) end as fx_eur
from public.dividendos_pendientes p;
grant select on public.dividendos_pendientes_eur to authenticated;

select public.guardar_series() as series_guardadas, public.guardar_precios() as precios_guardados;
