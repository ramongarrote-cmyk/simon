-- 029 (9-dic-2026): marca como aportacion periodica (DCA) las compras antiguas que siguen un patron claro:
-- mismo activo y cuenta, cadencia semanal o mensual y cantidades parecidas. Las compras sueltas, las grandes
-- y las de importe muy variable se dejan sin motivo.
with dca as (
  select id from public.operaciones o
  where o.tipo = 'compra' and o.motivo = 'normal' and o.razon is null and (
       (o.activo_id = 130 and o.cuenta_id in (4, 10))                 -- semanal 253 EUR / mensual ~248 EUR
    or (o.activo_id = 130 and o.cuenta_id = 3 and o.importe_eur < 1000) -- semanal (sin las compras grandes de dic-2025)
    or (o.activo_id = 114 and o.cuenta_id = 5 and o.importe_eur < 200)  -- mensual dia 2
    or (o.activo_id = 141 and o.cuenta_id = 7)                         -- mensual 100 EUR
    or (o.activo_id = 72 and o.cuenta_id = 9 and o.importe_eur < 200)   -- mensual 125 EUR
    or (o.activo_id = 68 and o.cuenta_id = 3)                          -- mensual ~1000 EUR
  )
), upd as (update public.operaciones o set razon = 'dca' from dca where o.id = dca.id returning o.activo_id, o.cuenta_id, o.fecha)
select a.nombre, u.cuenta_id, count(*), min(u.fecha), max(u.fecha)
from upd u join public.activos a on a.id = u.activo_id group by 1, 2 order by 1, 2;
