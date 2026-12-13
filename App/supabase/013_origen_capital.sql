-- 013: origen del capital (decision 7-dic-2026): privativo de Ramon = SOLO lo de MyInvestor anotado como "Ramon"
-- (cuenta de la herencia). Todo lo demas, desde 2017, es ganancial.
update public.operaciones set titular_id = 3
where titular_id = 1
  and coalesce(plataforma_id, -1) <> (select id from public.plataformas where nombre = 'MyInvestor');
update public.dividendos set titular_id = 3
where titular_id = 1
  and activo_id not in (select activo_id from public.operaciones where titular_id = 1);
-- Comprobaciones: reparto final y traspasos/splits con las dos partes en distinto titular (deberia ser 0)
select 'operaciones ' || t.nombre as que, count(*) from public.operaciones o join public.titulares t on t.id = o.titular_id group by 1
union all select 'dividendos ' || t.nombre, count(*) from public.dividendos d join public.titulares t on t.id = d.titular_id group by 1
union all select 'parejas con titular distinto', count(*) from (
  select traspaso_id from public.operaciones where traspaso_id is not null group by 1 having count(distinct titular_id) > 1) x
order by 1;
