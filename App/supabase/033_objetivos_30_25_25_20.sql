-- 11-dic-2026: Ramón fija los objetivos definitivos 30 RV / 25 ORO / 25 RF / 20 CASH
-- (sustituye 30/25/22,5/22,5). Traspaso parcial AXA Trésor -> Vanguard 20+ solicitado.
update public.objetivos set peso = case pata when 'RV' then 0.30 when 'ORO' then 0.25 when 'RF' then 0.25 when 'CASH' then 0.20 end
where pata in ('RV','ORO','RF','CASH');
