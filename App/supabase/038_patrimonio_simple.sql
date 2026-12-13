-- 038 (11-dic-2026): patrimonio simplificado a 7 partidas fijas (una por categoria).
--   invertido  : lo que lleva la app (automatico desde configuracion.patrimonio_neto.inversiones_app_desde; antes, historico)
--   urbanitae  : invertido en Urbanitae (fuera de la app)
--   bancos     : efectivo en bancos y cuentas
--   metalico   : efectivo en metalico
--   me_deben   : lo que me deben
--   debo       : lo que debo (tarjetas, prestamos): resta
--   vivienda   : valor estimado de la vivienda (se muestra aparte)
-- El historico se recarga aparte (importacion del Excel agrupada en estas partidas).

delete from public.pat_saldos;
delete from public.pat_partidas;
alter table public.pat_partidas drop constraint if exists pat_partidas_categoria_check;
alter table public.pat_partidas add constraint pat_partidas_categoria_check
  check (categoria in ('invertido', 'urbanitae', 'bancos', 'metalico', 'me_deben', 'debo', 'vivienda'));
create unique index if not exists pat_partidas_categoria_unica on public.pat_partidas (categoria);

insert into public.pat_partidas (nombre, categoria, orden) values
  ('Invertido (app)', 'invertido', 1),
  ('Invertido en Urbanitae', 'urbanitae', 2),
  ('Efectivo en bancos y cuentas', 'bancos', 3),
  ('Efectivo en metálico', 'metalico', 4),
  ('Lo que me deben', 'me_deben', 5),
  ('Lo que debo', 'debo', 6),
  ('Vivienda (estimada)', 'vivienda', 7);
