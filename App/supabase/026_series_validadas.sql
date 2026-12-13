-- 026 (9-dic-2026): series de precio para activos que no tenian ninguna y se valoraban al precio de su ultima orden.
-- En 2026 eran mas de la mitad de la cartera (fondos de MyInvestor), asi que la ganancia mensual salia "plana" y todo
-- el resultado aparecia de golpe al vender. Cada simbolo se ha validado contra los precios de las ordenes de Ramon
-- (fondos: VL del dia; acciones/ETF: cotizacion) y solo se carga si casan. No validados (se quedan sin serie):
-- AstraZeneca (ADR con ratio cambiado), Vidrala (ampliaciones liberadas), DWS Invest Global Infrastructure LC (sin
-- clase EUR en Yahoo), GS Modified Strategic Bloomberg Commodity (no aparece) y las acciones anteriores a 2023.

-- Parte A: simbolos y peticion del historico (todos estan vendidos: no entran en la actualizacion diaria)
update public.activos a set simbolo_precio = v.sym, fuente_precio = 'yahoo'
from (values
  (5, 'AMD'), (14, 'PRAB.DE'), (18, '0P0001IF78.F'), (36, 'KO'), (40, '0P00000N4I.F'), (56, '0P00001SBB.F'),
  (66, '0P0001Y13C.F'), (68, 'IB1T.DE'), (78, 'LYORD.XC'), (84, 'MRK'), (88, 'MTE.DE'), (92, 'NVD.DE'),
  (94, 'NESN.SW'), (95, 'NFLX'), (97, 'NOVO-B.CO'), (98, '0P00018X0B.F'), (115, 'SPYL.DE'), (117, 'FOO.DE'),
  (126, 'TL0.DE'), (132, '0P00000RQE.F'), (133, '0P0000XR9M.F'), (137, '3V64.DE'), (143, '0P0001AN9K.F'),
  (145, '0P0001XF3Z.F'), (146, '0P0001ALV9.F'), (147, 'ERNX.DE')
) v(id, sym)
where a.id = v.id and not exists (select 1 from public.precios p where p.activo_id = a.id);

select public.pedir_historico('todo') as peticiones;
