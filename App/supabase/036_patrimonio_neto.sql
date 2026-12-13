-- 036 (11-dic-2026): patrimonio neto. Partidas que no son inversiones de la app (cuentas, efectivo, lo que te deben,
-- tarjetas por cobrar, inmuebles, prestamos) con su saldo de cada mes. Las inversiones las pone la app sola desde
-- configuracion.patrimonio_neto.inversiones_app_desde; antes de esa fecha vienen como partidas (historico).
-- Signo: 'tarjetas' y 'deuda' restan; el resto suma.

create table if not exists public.pat_partidas (
  id serial primary key,
  nombre text not null unique,
  categoria text not null check (categoria in ('efectivo', 'a_cobrar', 'tarjetas', 'inversion', 'inmueble', 'deuda')),
  orden smallint not null default 0,
  activa boolean not null default true,
  notas text
);
create table if not exists public.pat_saldos (
  partida_id integer not null references public.pat_partidas (id) on delete cascade,
  mes date not null check (extract(day from mes) = 1),
  importe numeric(14, 2) not null,
  primary key (partida_id, mes)
);

alter table public.pat_partidas enable row level security;
alter table public.pat_saldos enable row level security;
drop policy if exists miembros_todo on public.pat_partidas;
drop policy if exists miembros_todo on public.pat_saldos;
create policy miembros_todo on public.pat_partidas for all to authenticated using (public.es_miembro()) with check (public.es_miembro());
create policy miembros_todo on public.pat_saldos for all to authenticated using (public.es_miembro()) with check (public.es_miembro());
grant select, insert, update, delete on public.pat_partidas, public.pat_saldos to authenticated;
grant usage on sequence public.pat_partidas_id_seq to authenticated;

insert into public.configuracion (clave, valor) values ('patrimonio_neto', '{"inversiones_app_desde": "2026-12-01"}'::jsonb)
on conflict (clave) do nothing;
