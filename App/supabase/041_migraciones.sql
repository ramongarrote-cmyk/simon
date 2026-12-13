-- 041 (13-dic-2026): registro de migraciones aplicadas en cada base (la de Ramon y la del amigo).
-- Lo usa App\herramientas\migrar.ps1 para aplicar a las dos bases solo las que falten.
-- Sin permisos para la app: solo lo lee y escribe la Supabase CLI.
create table if not exists public.migraciones (
  nombre text primary key,
  aplicada timestamptz not null default now()
);
alter table public.migraciones enable row level security;
revoke all on public.migraciones from anon, authenticated;

-- Las anteriores a esta herramienta se dan por aplicadas (se aplicaron a mano en las dos bases)
insert into public.migraciones (nombre) values
  ('001_esquema'), ('002_splits'), ('003_precios'), ('004_vistas'), ('005_permisos'), ('006_isin'),
  ('007_urbanitae_patrimonio'), ('008_inicio_sistema'), ('009_titular_indexa_core'), ('010_precios_ft'),
  ('011_indexa_pp'), ('012_leo_ganancial'), ('013_origen_capital'), ('014_cuentas'), ('015_patrimonio_operaciones'),
  ('016_mejoras'), ('017_divisas_referencias_dividendos'), ('018_vistas_eur'), ('019_historico_diario'),
  ('020_rendimiento_rls'), ('021_evolucion_json'), ('022_splits_respaldo'), ('023_patrimonio_flujo'),
  ('024_traspasos_en_curso'), ('025_dividendos_historicos'), ('025b_comparar'), ('025c_lista'), ('025d_extra'),
  ('026_series_validadas'), ('026b_guardar'), ('027_cotizacion_al_momento'), ('028_series_dws_gs'), ('029_marcar_dca'),
  ('030_mercados'), ('031_posiciones_en'), ('032_apk'), ('033_objetivos_30_25_25_20'), ('034_mercados_sesion'),
  ('035_decimales_precio'), ('036_patrimonio_neto'), ('037_comparar'), ('038_patrimonio_simple'), ('039_patrimonio_flujos'),
  ('040_seguridad'), ('041_migraciones')
on conflict (nombre) do nothing;
