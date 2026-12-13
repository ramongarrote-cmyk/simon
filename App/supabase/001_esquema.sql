-- =====================================================================
-- Sistema de inversion - esquema inicial (Supabase / PostgreSQL)
-- Acceso: solo los usuarios dados de alta en usuarios_app (Ramon y Leo),
-- ambos con el mismo permiso (leer y escribir).
-- =====================================================================

-- ---------- Usuarios con acceso ----------
create table public.usuarios_app (
  user_id uuid primary key references auth.users(id) on delete cascade,
  nombre  text not null,
  creado_en timestamptz not null default now()
);

create or replace function public.es_miembro()
returns boolean
language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.usuarios_app where user_id = auth.uid()) $$;

-- ---------- Catalogos ----------
create table public.titulares (
  id     smallint primary key,
  nombre text not null unique
);
insert into public.titulares (id, nombre) values (1, 'Ramón'), (2, 'Leo'), (3, 'Ganancial');

create table public.plataformas (
  id     serial primary key,
  nombre text not null unique
);

create type public.pata as enum ('RV', 'ORO', 'RF', 'CASH');

create table public.activos (
  id             serial primary key,
  nombre         text not null unique,
  isin           text,
  simbolo_precio text,                         -- simbolo para descargar el precio (p. ej. Yahoo)
  fuente_precio  text not null default 'yahoo', -- yahoo | manual
  moneda         text not null default 'EUR',
  tipo           text not null default 'otro'
                 check (tipo in ('accion','etf','etc','fondo','plan_pensiones','crowdfunding','cripto','otro')),
  pata           public.pata,                  -- null = fuera de las 4 patas
  en_sistema     boolean not null default false,
  traspasable    boolean not null default false,
  vigente        boolean not null default true,
  notas          text
);

create table public.alias_activos (
  alias     text primary key,
  activo_id integer not null references public.activos(id) on delete cascade
);

-- ---------- Movimientos ----------
create table public.operaciones (
  id            bigserial primary key,
  fecha         date not null,
  activo_id     integer not null references public.activos(id),
  titular_id    smallint not null references public.titulares(id),
  plataforma_id integer references public.plataformas(id),
  tipo          text not null check (tipo in ('compra','venta')),
  es_traspaso   boolean not null default false,
  traspaso_id   uuid,                          -- une la venta y la compra de un mismo traspaso
  cantidad      numeric(24,10) not null check (cantidad > 0),
  precio        numeric(24,10) not null check (precio >= 0),
  moneda        text not null default 'EUR',
  tipo_cambio   numeric(24,12) not null default 1, -- unidades de moneda por 1 EUR
  importe_eur   numeric(16,2) not null,        -- liquido en EUR (compra: pagado; venta: cobrado)
  gastos_eur    numeric(14,2) not null default 0,
  retencion_eur numeric(14,2) not null default 0,
  notas         text,
  origen        text not null default 'app',   -- app | excel
  creado_por    uuid default auth.uid(),
  creado_en     timestamptz not null default now()
);
create index on public.operaciones (activo_id, titular_id, fecha);
create index on public.operaciones (fecha);
create index on public.operaciones (traspaso_id);

create table public.dividendos (
  id            bigserial primary key,
  fecha         date not null,
  activo_id     integer not null references public.activos(id),
  titular_id    smallint not null references public.titulares(id),
  bruto         numeric(14,2) not null,
  retencion     numeric(14,2) not null default 0,
  gastos        numeric(14,2) not null default 0,
  liquido       numeric(14,2) not null,
  moneda        text not null default 'EUR',
  origen        text not null default 'app',
  creado_por    uuid default auth.uid(),
  creado_en     timestamptz not null default now()
);
create index on public.dividendos (fecha);

-- ---------- Precios ----------
create table public.precios (
  activo_id integer not null references public.activos(id) on delete cascade,
  fecha     date not null,
  precio    numeric(24,10) not null,
  moneda    text not null default 'EUR',
  fuente    text not null default 'yahoo',
  primary key (activo_id, fecha)
);

create table public.tipos_cambio (
  moneda text not null,                         -- USD, CHF, DKK...
  fecha  date not null,
  por_eur numeric(24,12) not null,              -- unidades de moneda por 1 EUR (como el BCE)
  primary key (moneda, fecha)
);

-- ---------- Sistema ----------
create table public.objetivos (
  pata  public.pata primary key,
  peso  numeric(6,4) not null check (peso >= 0 and peso <= 1),
  banda numeric(6,4)                            -- desviacion relativa tolerada (opcional)
);
insert into public.objetivos (pata, peso) values ('RV', 0.30), ('ORO', 0.25), ('RF', 0.225), ('CASH', 0.225);

create table public.instrumento_pata (
  pata       public.pata not null,
  titular_id smallint not null references public.titulares(id),
  activo_id  integer not null references public.activos(id),
  primary key (pata, titular_id)
);

create table public.configuracion (
  clave text primary key,
  valor jsonb not null
);
insert into public.configuracion (clave, valor) values
  ('rebalanceo', '{"regla": "anual", "mes": 1}'),
  ('aportacion', '{"importe_mensual": 4000, "titular_id": 3}');

-- ---------- Historicos ----------
create table public.historico_mensual (
  fecha         date primary key,
  beneficio_eur numeric(16,2),                  -- serie B-P del Excel
  notas         text
);

create table public.valoracion_diaria (
  fecha      date not null,
  activo_id  integer not null references public.activos(id) on delete cascade,
  titular_id smallint not null references public.titulares(id),
  cantidad   numeric(24,10) not null,
  valor_eur  numeric(16,2) not null,
  coste_eur  numeric(16,2) not null,
  primary key (fecha, activo_id, titular_id)
);

-- ---------- Seguridad: solo miembros ----------
do $$
declare t text;
begin
  foreach t in array array['titulares','plataformas','activos','alias_activos','operaciones','dividendos',
                           'precios','tipos_cambio','objetivos','instrumento_pata','configuracion',
                           'historico_mensual','valoracion_diaria']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy miembros_todo on public.%I for all to authenticated using (public.es_miembro()) with check (public.es_miembro())', t);
  end loop;
end $$;

alter table public.usuarios_app enable row level security;
create policy miembros_ven on public.usuarios_app for select to authenticated using (public.es_miembro());
-- Las altas en usuarios_app se hacen solo desde el editor SQL del panel.
