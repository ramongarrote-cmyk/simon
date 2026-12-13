-- 035 (11-dic-2026): decimales de precio fiables.
-- 1) operaciones.precio_calculado: el precio no lo dio el broker, se calculo como importe / titulos.
-- 2) activos.decimales_precio: ajuste manual opcional (null = deducir de las operaciones).
-- 3) Precios de Yahoo redondeados a 7 cifras significativas (Yahoo los da en coma flotante simple:
--    44840.70 llega como 44840.69921875).

alter table public.operaciones add column if not exists precio_calculado boolean not null default false;
alter table public.activos add column if not exists decimales_precio smallint check (decimales_precio between 0 and 8);

-- Operaciones antiguas: precio = importe / titulos con mas de 6 decimales => calculado
update public.operaciones set precio_calculado = true
where cantidad > 0 and importe_eur > 0 and precio >= 0.01
  and abs(precio - importe_eur / cantidad) < 1e-6 * precio
  and precio <> round(precio, 6);

create or replace function public.redondear_precio_yahoo()
returns trigger language plpgsql as $$
begin
  if new.fuente = 'yahoo' and new.precio is not null and new.precio > 0 then
    new.precio := round(new.precio, greatest(0, 6 - floor(log(new.precio))::int));
  end if;
  return new;
end $$;

drop trigger if exists precios_redondeo_yahoo on public.precios;
create trigger precios_redondeo_yahoo before insert or update on public.precios
  for each row execute function public.redondear_precio_yahoo();

-- Historico ya guardado (el trigger hace el redondeo)
update public.precios set precio = precio where fuente = 'yahoo' and precio > 0 and precio <> round(precio, 4);
