-- 008: fecha de inicio del sistema como configuracion (antes estaba fija en el codigo)
insert into public.configuracion (clave, valor) values ('inicio_sistema', '"2025-11-01"')
on conflict (clave) do update set valor = excluded.valor;
select clave, valor from public.configuracion order by clave;
