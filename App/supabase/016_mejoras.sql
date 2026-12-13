-- 016: datos para las mejoras de dic-2026 (decision 8-dic-2026)
-- 1) Objetivos acordados el 7-dic-2026: 30 RV / 25 Oro / 22,5 RF / 22,5 Monetario; banda de +-5 puntos.
update public.objetivos set peso = case pata when 'RV' then 0.30 when 'ORO' then 0.25 when 'RF' then 0.225 when 'CASH' then 0.225 end,
                            banda = 0.05;

-- 2) Pais de cada plataforma (custodia), para el Modelo 720/721 (bienes en el extranjero).
alter table public.plataformas add column if not exists pais text;
update public.plataformas set pais = case nombre
  when 'Indexa Capital' then 'ES' when 'MyInvestor' then 'ES' when 'Banco Santander' then 'ES' when 'Bankinter' then 'ES'
  when 'Urbanitae' then 'ES' when 'Interactive brokers' then 'IE' when 'Revolut' then 'LT'
  when 'Trade Republic' then 'DE' when 'XTB' then 'PL' end;

-- 3) Coste anual (TER, % sobre el valor) y exposicion por divisa de cada activo.
--    Valores iniciales aproximados de las fichas publicas de cada fondo: ter_estimado = true hasta revisarlos en la app.
alter table public.activos add column if not exists ter numeric(6,4);
alter table public.activos add column if not exists ter_estimado boolean not null default false;
alter table public.activos add column if not exists exposicion jsonb;
update public.activos set ter = v.ter, ter_estimado = true from (values
  ('IE00BYX5NX33', 0.0012), ('IE00B4L5Y983', 0.0020), ('IE000ZYRH0Q7', 0.0010), ('IE00B4ND3602', 0.0012),
  ('IE00B43VDT70', 0.0020), ('IE00B246KL88', 0.0012), ('FR0000447823', 0.0010), ('FR0000989626', 0.0010)
) v(isin, ter) where activos.isin = v.isin;
update public.activos set ter = 0.0039, ter_estimado = true where tipo = 'plan_pensiones' and nombre ilike 'Indexa%';
update public.activos set ter = 0, ter_estimado = false where tipo = 'accion';
-- Renta variable global (indices MSCI World / desarrollados): aprox. por peso de cada mercado
update public.activos set exposicion = '{"USD":0.72,"EUR":0.08,"JPY":0.05,"GBP":0.04,"CHF":0.03,"Otras":0.08}'
  where isin in ('IE00BYX5NX33','IE00B4L5Y983','IE000ZYRH0Q7') or (tipo = 'plan_pensiones' and nombre ilike 'Indexa%');
-- Oro y plata: cotizan en dolares en origen
update public.activos set exposicion = '{"USD":1}' where pata = 'ORO' or isin in ('IE00B4ND3602','IE00B43VDT70');

-- 4) Por que de cada operacion (diario de decisiones)
alter table public.operaciones add column if not exists razon text
  check (razon in ('dca', 'rebalanceo', 'tactica', 'otra'));

select 'objetivos' k, string_agg(pata || ' ' || peso || ' +-' || banda, ', ') v from public.objetivos
union all select 'plataformas', string_agg(nombre || ':' || coalesce(pais, '?'), ', ') from public.plataformas
union all select 'ter', count(*)::text from public.activos where ter is not null
union all select 'exposicion', count(*)::text from public.activos where exposicion is not null
union all select 'tipos_cambio', count(*)::text from public.tipos_cambio;
