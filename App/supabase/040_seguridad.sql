-- Seguridad por usuario: PIN para abrir la app y modo privacidad (cifras ocultas hasta tocar el logo).
-- Cada usuario tiene su fila. El PIN se guarda solo como hash bcrypt, calculado aqui (pgcrypto): el cliente nunca
-- recibe el hash. La tabla no tiene permisos directos: solo se usa a traves de las funciones de abajo, que
-- trabajan siempre con la fila de auth.uid() y exigen es_miembro().
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.seguridad (
  usuario     uuid primary key references auth.users(id) on delete cascade,
  pin_hash    text,
  privacidad  boolean not null default false,
  actualizado timestamptz not null default now()
);
alter table public.seguridad enable row level security;
revoke all on public.seguridad from anon, authenticated;

-- Estado del usuario: si tiene PIN y si quiere el modo privacidad.
create or replace function public.seguridad_estado()
returns json
language plpgsql stable security definer set search_path = ''
as $$
declare s public.seguridad;
begin
  if not public.es_miembro() then raise exception 'Sin acceso'; end if;
  select * into s from public.seguridad where usuario = auth.uid();
  return json_build_object('tiene_pin', s.pin_hash is not null, 'privacidad', coalesce(s.privacidad, false));
end $$;

-- Comprueba el PIN. Sin PIN definido devuelve true.
create or replace function public.comprobar_pin(pin text)
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare h text;
begin
  if not public.es_miembro() then raise exception 'Sin acceso'; end if;
  select pin_hash into h from public.seguridad where usuario = auth.uid();
  if h is null then return true; end if;
  return pin is not null and h = extensions.crypt(pin, h);
end $$;

-- Sesion abierta con contrasena hace menos de 15 minutos: permite cambiar o quitar el PIN sin el actual
-- (es la salida cuando se olvida: cerrar sesion, entrar con la contrasena y poner otro).
create or replace function public.sesion_reciente()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from auth.sessions
    where id = nullif(auth.jwt() ->> 'session_id', '')::uuid and user_id = auth.uid()
      and created_at > now() - interval '15 minutes')
$$;

-- Pone, cambia (nuevo) o quita (nuevo = null) el PIN. Si ya hay uno, pide el actual salvo sesion reciente.
create or replace function public.cambiar_pin(nuevo text, actual text default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare h text;
begin
  if not public.es_miembro() then raise exception 'Sin acceso'; end if;
  if nuevo is not null and nuevo !~ '^[0-9]{4,6}$' then raise exception 'El PIN debe tener de 4 a 6 cifras'; end if;
  select pin_hash into h from public.seguridad where usuario = auth.uid();
  if h is not null and not (actual is not null and h = extensions.crypt(actual, h)) and not public.sesion_reciente() then
    raise exception 'El PIN actual no es correcto';
  end if;
  insert into public.seguridad (usuario, pin_hash)
  values (auth.uid(), case when nuevo is null then null else extensions.crypt(nuevo, extensions.gen_salt('bf', 8)) end)
  on conflict (usuario) do update set pin_hash = excluded.pin_hash, actualizado = now();
end $$;

-- Activa o desactiva el modo privacidad del usuario.
create or replace function public.fijar_privacidad(activa boolean)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if not public.es_miembro() then raise exception 'Sin acceso'; end if;
  insert into public.seguridad (usuario, privacidad) values (auth.uid(), coalesce(activa, false))
  on conflict (usuario) do update set privacidad = excluded.privacidad, actualizado = now();
end $$;

revoke execute on function public.seguridad_estado(), public.comprobar_pin(text), public.sesion_reciente(),
  public.cambiar_pin(text, text), public.fijar_privacidad(boolean) from public, anon;
grant execute on function public.seguridad_estado(), public.comprobar_pin(text), public.sesion_reciente(),
  public.cambiar_pin(text, text), public.fijar_privacidad(boolean) to authenticated;
