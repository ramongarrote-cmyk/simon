# Decisiones para importar el Excel

- **Netflix (split 10x1, 17-nov-2025)**: las compras NO se reajustaron en Ordenes (compras 32, ventas 50).
  Al importar se multiplican x10 las compras anteriores al split (precio /10, mismo importe).
  Resultado: cuadra a 0 y coincide con la hoja Plusvalias (2 acciones del 1-feb-2024 -> 20 vendidas el 12-dic-2025).
- **NVIDIA (split 10x1, 10-jun-2024)**: igual. Compra de 3 (1-feb-2024) -> 30; ventas 20 + 10. Coincide con Plusvalias.
- **Shiba Inu -> Bitcoin**: falta el canje en Ordenes. Se añaden dos movimientos de traspaso:
  venta de 37.042.090 SHIB y compra de 0,00795814 BTC. Fecha y valor por confirmar
  (provisional: 22-mar-2024, 471,69 EUR = 0,00795814 x 59.271,63).
- **Urbanitae**: todos los proyectos en un solo activo "Urbanitae", tipo crowdfunding, fuera del sistema.
- **Shiba -> Bitcoin**: fecha libre; se usa la provisional (22-mar-2024, 471,69 EUR).
- **Sniace**: las 30.000 acciones compradas el 6-ago-2018 salen con una venta a 0 EUR (baja por la quiebra). Fecha: 21-oct-2025 (certificado Bankinter de renuncia a la inscripcion, 30.000 acciones).
- **Derechos Sniace (07/19) y Cellnex (07-20)**: falta su entrada; se añaden recibidos a coste 0
  (20-jul-2019: 30.000; 27-jul-2020: 4), con las fechas de Plusvalias. Sus ventas ya estan.
- **Depositos**: no se importan.
- **DWS Floating Rate Notes (Leo/Ramon)**: compras 953,5085, ventas 963,5080 -> faltan 9,9995 participaciones
  en compras (o una venta inflada). Pendiente de revisar en MyInvestor.
- **Splits (decision final de Ramon)**: NO se tocan las ordenes. El split se anota como dos operaciones enlazadas
  (motivo 'split' o 'contrasplit', mismo traspaso_id): venta de las acciones que se tenian y compra de las nuevas.
  Sin efecto fiscal: cada lote FIFO conserva fecha y coste total, con cantidad x ratio.
  Netflix 17-nov-2025: venta 2 + compra 20. NVIDIA 10-jun-2024: venta 3 + compra 30. Esquema: supabase/002_splits.sql.
- **Plusvalias**: NO se importa la hoja del Excel. Se calculan por FIFO desde las ordenes (traspasos de fondos sin
  ganancia, arrastran coste y fecha; ganancial 50/50). La hoja del Excel solo sirve para comparar y detectar diferencias.
- **DWS FRN**: Ramon dice haber añadido la compra que faltaba, pero app/cuentas.xlsx (7-dic 16:49) sigue en 953,5085 / 963,5080.
- **Fila de totales** (Ordenes, fila 1436: solo fecha, gastos y valor actual para la TIR): no es una orden, no se importa.
- **Revisar**: Netflix compra de 12 (12-jul-2023) y venta de 12 (25-ene-2024) no aparecen en la hoja Plusvalias.
- **Santander**: entrada de 10 acciones a coste 0 el 2-may-2017 (scrip no anotado).
- **IB1T**: compras y venta como Ganancial.
- **Indexa**: se respeta Leo/Ramon = dinero ganancial aunque el plan este a nombre de Ramon (dos lotes).
- **Oro PPFB**: todo Ganancial.
- **Divisas**: plusvalia en EUR = venta en EUR (cambio del dia de venta) - coste en EUR (cambio del dia de compra).
  La app guardara moneda y tipo de cambio en cada orden; si no se da, usara el del BCE de ese dia.

## Carga en Supabase (7-dic-2026)
Scripts: importar/generar_sql.py -> importar/salida/carga_*.sql. Cargado: 147 activos, 128 alias, 7 plataformas,
1.439 operaciones (62 traspasos emparejados + 2 splits), 203 dividendos, 112 meses de B-P, 6 instrumentos por pata.
Posiciones en la base de datos = hoja Cartera.

## Correcciones posteriores (7-dic-2026)
- **Urbanitae**: eliminado de la app (operaciones, activo y alias). Ramón: "o lo ponemos bien o no lo ponemos". SQL 007.
- **Indexa Mas Rentabilidad Acciones** e **iShares Core MSCI World**: ganancial en todo su historial (el Excel ponía Ramon hasta jun-2026). SQL 009.
- **iShares Core MSCI World 2-sep-2026**: plataforma Revolut (el Excel ponía MyInvestor). SQL 009.
- **ISIN**: la carga inicial guardó texto basura; corregido (SQL 006) y arreglado en generar_sql.py.
- La app no usa la hoja B-P: el beneficio acumulado se calcula con los datos de la app.
- **Indexa Mas Rentabilidad Acciones**: es un plan de pensiones (DGS N5138); tipo plan_pensiones, fuera de las plusvalías FIFO. SQL 011.
- **Precios**: Yahoo + FT para fondos con ISIN (SQL 010). investing.com comparado: mismas fechas, no aporta.
- **Leo**: no tiene patrimonio privativo; las 36 operaciones anotadas como "Leo" pasan a Ganancial. SQL 012.
- **Cuentas** (SQL 014, importar/asignar_cuentas.py): tabla cuentas = plataforma + titular de la cuenta (Ramón/Leo, cotitular). El origen del dinero sigue en titular_id. Órdenes sin plataforma (2017-2024) asignadas por comisión: Santander (40-45 EUR, ~0,4%) hasta feb-2018, Bankinter (9,11 EUR fijo / 20 extranjero) jun-2017→jun-2023, XTB Ramón desde jul-2023; marcadas cuenta_estimada. Titulares de Santander, Bankinter e IB supuestos (Ramón).
