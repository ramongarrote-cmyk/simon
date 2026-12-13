-- Dividendos de acciones sin simbolo de precio validado pero inequivocas (no se cambia su simbolo de precio)
insert into public.peticiones_div (request_id, activo_id)
select net.http_get(
  url := 'https://query1.finance.yahoo.com/v8/finance/chart/' || s.sim || '?interval=1mo&events=div&period1=1451606400&period2=' || extract(epoch from now())::bigint,
  headers := '{"User-Agent": "Mozilla/5.0"}'::jsonb, timeout_milliseconds := 30000), s.id
from (values (4,'AENA.MC'),(16,'APPS.MC'),(17,'MTS.MC'),(26,'SAN.MC'),(27,'BKIA.MC'),(28,'BKT.MC'),(34,'CLNX.MC'),(36,'KO'),
  (51,'EKT.MC'),(53,'FAE.MC'),(69,'IAG.MC'),(80,'LBK.MC'),(84,'MRK'),(94,'NESN.SW'),(97,'NOVO-B.CO'),(119,'SGRE.MC'),
  (123,'TRE.MC'),(125,'TPZ.MC'),(136,'VID.MC'),(137,'V')) s(id, sim);
select count(*) as peticiones from public.peticiones_div;
