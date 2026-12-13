-- 005: permisos para la app. Los proyectos nuevos de Supabase no conceden
-- privilegios automaticos al rol authenticated; el filtrado real lo hace RLS (es_miembro()).
-- anon no recibe nada.
grant usage on schema public to authenticated;

grant select, insert, update, delete on
  public.titulares, public.plataformas, public.activos, public.alias_activos,
  public.operaciones, public.dividendos, public.precios, public.tipos_cambio,
  public.objetivos, public.instrumento_pata, public.configuracion,
  public.historico_mensual, public.valoracion_diaria
to authenticated;

grant select on public.usuarios_app, public.ultimo_precio, public.flujos to authenticated;
grant usage, select on all sequences in schema public to authenticated;

grant execute on function public.es_miembro() to authenticated;
grant execute on function public.evolucion(date) to authenticated;
-- pedir_precios / guardar_precios siguen reservadas al cron (revocadas en 003).
