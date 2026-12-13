-- 009: Indexa y iShares Core MSCI World son ganancial en todo su historial (decision 7-dic-2026);
-- la compra de iShares Core del 2-sep-2026 fue en Revolut, no en MyInvestor.
update public.operaciones set titular_id = 3
where titular_id = 1 and activo_id in (select id from public.activos
  where nombre in ('Indexa Mas Rentabilidad Acciones', 'iShares Core MSCI World'));
update public.operaciones set plataforma_id = (select id from public.plataformas where nombre = 'Revolut')
where fecha = '2026-09-02' and activo_id = (select id from public.activos where nombre = 'iShares Core MSCI World');
select a.nombre, o.titular_id, count(*), sum(case when o.tipo='compra' then o.cantidad else -o.cantidad end) as titulos,
       string_agg(distinct p.nombre, ', ') as plataformas
from public.operaciones o join public.activos a on a.id = o.activo_id left join public.plataformas p on p.id = o.plataforma_id
where a.nombre in ('Indexa Mas Rentabilidad Acciones', 'iShares Core MSCI World') group by 1, 2;
