-- 012: no hay patrimonio privativo de Leo; lo anotado como "Leo" (sus cuentas) es ganancial (decision 7-dic-2026).
update public.operaciones set titular_id = 3 where titular_id = 2;
update public.dividendos set titular_id = 3 where titular_id = 2;
select t.nombre, count(*) from public.operaciones o join public.titulares t on t.id = o.titular_id group by 1 order by 1;
