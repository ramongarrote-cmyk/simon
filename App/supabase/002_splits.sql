-- Splits y contrasplits como pareja venta + compra, igual que un traspaso:
-- no generan ganancia; cada lote conserva su fecha y su coste total (cantidad x ratio).
alter table public.operaciones
  add column if not exists motivo text not null default 'normal'
  check (motivo in ('normal', 'traspaso', 'split', 'contrasplit'));
update public.operaciones set motivo = 'traspaso' where es_traspaso;
-- traspaso_id une las dos patas tambien en los splits
