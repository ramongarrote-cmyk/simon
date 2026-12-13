-- 026b: guarda el historico pedido en 026 y deshace el ajuste por split de Yahoo (NVIDIA 2024 y Netflix 2025 x10):
-- en la BD las cantidades anteriores al split son las de entonces, asi que el precio tambien tiene que serlo.
select public.guardar_precios() as filas;
update public.precios set precio = precio * public.ajuste_split(activo_id, fecha, current_date)
where activo_id in (92, 95) and fuente = 'yahoo' and public.ajuste_split(activo_id, fecha, current_date) <> 1;
select string_agg(a.id || ' ' || a.simbolo_precio || ': ' || coalesce(n::text, '0') || ' dias ' || coalesce(desde::text, '') || '..' || coalesce(hasta::text, ''), E'\n' order by a.id)
from public.activos a left join (select activo_id, count(*) n, min(fecha) desde, max(fecha) hasta from public.precios group by 1) p on p.activo_id = a.id
where a.id in (5,14,18,36,40,56,66,68,78,84,88,92,94,95,97,98,115,117,126,132,133,137,143,145,146,147);
