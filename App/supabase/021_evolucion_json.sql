-- 021 (8-dic-2026): evolucion en una sola llamada (sin paginar: cada pagina recalculaba la serie entera)
create or replace function public.evolucion_json(desde date)
returns json language sql stable security invoker set search_path = public as $$
  select coalesce(json_agg(json_build_object('fecha', e.fecha, 'pata', e.pata, 'en_sistema', e.en_sistema, 'valor', e.valor) order by e.fecha), '[]'::json)
  from public.evolucion(desde) e
$$;
revoke execute on function public.evolucion_json(date) from public, anon;
grant execute on function public.evolucion_json(date) to authenticated;
