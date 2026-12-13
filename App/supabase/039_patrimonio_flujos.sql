-- Flujos del mes (no son saldos: no se arrastran de un mes a otro) para separar ahorro, rendimiento y gasto.
--   ingresos     : sueldos netos cobrados en el mes
--   extra        : ingresos extraordinarios (herencias, regalos, ventas de cosas...)
--   vivienda_mov : dinero puesto en vivienda (+ compra/obras, - venta)
alter table public.pat_partidas drop constraint if exists pat_partidas_categoria_check;
alter table public.pat_partidas add constraint pat_partidas_categoria_check
  check (categoria in ('invertido','urbanitae','bancos','metalico','me_deben','debo','vivienda','ingresos','extra','vivienda_mov'));
insert into public.pat_partidas (nombre, categoria, orden) values
  ('Sueldos netos', 'ingresos', 8),
  ('Ingresos extraordinarios', 'extra', 9),
  ('Dinero puesto en vivienda', 'vivienda_mov', 10)
on conflict do nothing;
-- La importacion del historico ya escribio el importe de los saldos; los flujos admiten negativos (venta de vivienda).
