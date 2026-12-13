-- Despues de pedir_div_historico() (esperar ~1 min): guardar y comparar con lo anotado
select public.guardar_div_historico() as guardados;

create or replace view public.div_no_anotados as
select h.activo_id, a.nombre, q.titular_id, h.fecha as fecha_ex, q.cantidad,
       -- Yahoo da el importe por accion de hoy (ajustado a splits): se pasa a la accion de entonces
       h.por_accion * public.ajuste_split(h.activo_id, h.fecha - 1, current_date) as por_accion, h.moneda,
       round(q.cantidad * h.por_accion * public.ajuste_split(h.activo_id, h.fecha - 1, current_date), 2) as bruto,
       round(public.a_eur(q.cantidad * h.por_accion * public.ajuste_split(h.activo_id, h.fecha - 1, current_date), h.moneda, h.fecha), 2) as bruto_eur
from public.div_historico h
join public.activos a on a.id = h.activo_id
cross join lateral (
  select o.titular_id, sum(case when o.tipo = 'compra' then o.cantidad else -o.cantidad end) as cantidad
  from public.operaciones o where o.activo_id = h.activo_id and o.fecha < h.fecha group by o.titular_id
) q
where q.cantidad > 0.0001
  and not exists (select 1 from public.dividendos d where d.activo_id = h.activo_id and d.titular_id = q.titular_id
                  and d.fecha between h.fecha - 10 and h.fecha + 75)
  and not exists (select 1 from public.dividendos_pendientes p where p.activo_id = h.activo_id and p.titular_id = q.titular_id and p.fecha = h.fecha);
revoke all on public.div_no_anotados from anon, authenticated;

select (select count(*) from div_historico) as eventos_yahoo, count(*) as no_anotados, round(sum(bruto_eur)) as bruto_eur_total from div_no_anotados;
