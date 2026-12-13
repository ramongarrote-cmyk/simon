-- 011: Indexa Mas Rentabilidad Acciones es un plan de pensiones (DGS N5138), no un fondo.
update public.activos set tipo = 'plan_pensiones', traspasable = true,
  notas = 'Plan de pensiones, codigo DGS N5138. Sin plusvalias FIFO: el rescate tributa como rendimiento del trabajo.'
where nombre = 'Indexa Mas Rentabilidad Acciones';
select nombre, tipo, traspasable, en_sistema, notas from public.activos where nombre = 'Indexa Mas Rentabilidad Acciones';
