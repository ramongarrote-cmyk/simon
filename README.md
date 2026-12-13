# Paquete de backtest auditable

Esto es todo lo que necesitas para **revisar, cuestionar y explorar por tu cuenta**
los números que salieron en nuestro análisis. No tienes que fiarte de mí: ejecuta
el código, cambia las asunciones y mira qué pasa.

## Los tres ficheros

| Fichero | Qué es |
|---|---|
| `datos_precios.csv` | Precios diarios de los 12 activos, 2004–2026. El dato bruto. |
| `backtest.py` | El motor. Lee el CSV y reproduce **todos** los resultados. Comentado en español. |
| `README.md` | Esto. Metodología, asunciones y, sobre todo, **limitaciones**. |

Para ejecutar: `pip install numpy` y luego `python backtest.py`.

---

## Qué calcula el script (y a qué número del chat corresponde)

- **A) Barrido de bandas** — CAGR, drawdown máximo y nº de operaciones/año para bandas del 5% al 15%. Aquí se ve que el ancho de banda es un efecto de segundo orden y que las operaciones siguen la ley de potencias (banda estrecha = muchísimo más trabajo).
- **B) Descomposición** — separa los tres casos: no rebalancear / solo rebalanceo / rebalanceo + pólvora seca. Aquí se ve que en este periodo el rebalanceo puro **restó** (lastre por recortar ganadores) y que la pólvora seca **sumó rentabilidad pero profundizó el drawdown**.
- **C) Tu sistema vs Cartera Permanente vs SP500** — la comparación clave.
- **D) Retardo de ejecución** — cuánto cuesta no ejecutar el mismo día que salta la banda (realismo operativo).

---

## Asunciones (TODAS editables en la sección 2 de `backtest.py`)

1. **Pesos del sistema** (`PESOS_SISTEMA`): RV desarrollada 18, emergentes 7, small caps 6, value 6, oro 5, plata 2, infraestructura 7, REIT 5, materias primas 7, bonos ligados a inflación 7, bonos media duración 3, cash 20.
2. **Dividendos** (`DIVIDENDOS`): ver el apartado "Limitación nº 1" — son **mi estimación**, el punto más discutible de todo esto.
3. **Tabla de drawdown** (`DD_PUNTOS` / `CASH_PUNTOS`): el cash objetivo baja del 20% al 4% según cae el índice de referencia desde su máximo de 52 semanas.
4. **Cartera Permanente**: 25/25/25/25 (RV / bonos / oro / cash), rebalanceo con banda ancha (~35%, estilo Browne una vez al año).

---

## Limitaciones (léelas antes de sacar conclusiones)

**1. Los datos son PRECIO, no rentabilidad total.** STOCKHISTORY descarga el precio de cierre, y estos ETFs USA son de **distribución** (reparten dividendo). Por eso el script **suma** un rendimiento por dividendo estimado para aproximar la rentabilidad total. Esa estimación (~1,8% ponderado) es la mayor fuente de error del backtest. Si la cambias, cambian todos los CAGR. **Es el primer sitio donde debes hurgar.**

**2. La Cartera Permanente usa un proxy imperfecto de bonos.** La CP clásica de Browne usa **bonos de largo plazo (TLT, 20+ años)**, que son los que de verdad explotan al alza cuando caen los tipos (2008, 2020). Aquí uso IEF (7–10 años) como proxy porque es lo que tenía en el CSV. Esto **subestima** el comportamiento histórico de la CP real. Si descargas TLT y lo metes, la CP probablemente sale aún mejor, no peor. Lo digo en contra de "mi" sistema a propósito: quiero que el sesgo juegue en mi contra, no a favor.

**3. Sesgo de supervivencia / selección de tickers.** Elegí ETFs que existen hoy y tienen histórico largo. Fondos o índices que desaparecieron no están. Es un sesgo pequeño aquí pero existe.

**4. Un solo camino histórico.** Es un único periodo (2007–2026 para la serie completa, limitada por el activo con menos histórico). No es una distribución de futuros posibles; es lo que pasó una vez. Los Monte Carlo que hicimos antes complementan esto, pero no están en este paquete para mantenerlo auditable y simple.

**5. Sin costes ni fiscalidad.** No incluye comisiones de gestión de los fondos reales, ni el diferencial de que tú uses **fondos traspasables UCITS** y no estos ETFs USA. La traspasabilidad (diferir impuestos al rebalancear) es una ventaja real tuya que el backtest **no** recoge: en la vida real tu rebalanceo no paga peaje fiscal y el de una cartera con ETFs sí. Esto juega a favor de tu sistema frente a lo que muestran los números.

**6. La plata.** El movimiento de -28,5% (enero 2026) lo confirmaste como real, así que está sin tocar.

---

## Cómo auditarlo de verdad (sugerencias)

- Pon `USAR_DIVIDENDOS=False` y mira cuánto baja todo: eso te dice cuánto pesa mi estimación de dividendos.
- Sube los dividendos de RV a 0,022 y REIT a 0,04: ¿cambia la conclusión?
- Descarga TLT y sustituye `Bonos_MediaDur` por él en `PP_N`: la Cartera Permanente debería mejorar.
- Cambia los pesos: ¿y si subes cash al 25% y bajas RV? ¿Se acerca tu sistema a la CP?
- Mira la columna **Ops/año** del apartado A: ahí está el coste real de las bandas estrechas en esfuerzo.

---

## El resumen honesto de lo que encontramos

En este periodo concreto y con estas asunciones: tu sistema (6,9% CAGR, -42% DD máx)
igualó en rentabilidad a la Cartera Permanente (7,3% CAGR, **-16% DD máx**), pero con
mucho más drawdown y muchísima más complejidad. El SP500 pelado rentó más (10,9%) pero
con -55% de caída. La pregunta que te quedaste haciéndote — si la complejidad de tu
sistema se justifica frente a comprar un fondo que implemente la Cartera Permanente —
es exactamente la correcta, y ahora tienes las herramientas para responderla tú mismo
en vez de fiarte de mi palabra.

No decidas nada hasta que hayas roto estos números a tu gusto.
