# Sistema de inversión de Ramón — contexto para Claude Code

> **Qué es este documento.** Un briefing para que Claude Code entienda mi sistema de
> inversión sin que yo tenga que re-explicarlo cada sesión. Léelo entero antes de
> ayudarme con cualquier análisis. La **fuente de verdad** de mis posiciones reales
> (fondos, ISINs, pesos exactos, saldos por cuenta) son mis ficheros locales, NO los
> números de ejemplo de aquí: cuando necesites datos concretos, léelos de mis ficheros
> y pregúntame si no los encuentras.

---

## 0. Quién soy y qué busco (es decisión-relevante)

- 49 años. Horizonte de inversión ~15-18 años hasta jubilación. **No es un horizonte largo.**
- Soy científico de formación. **No me caso con una idea mía**: quiero que cuestiones mis supuestos, no que me des la razón.
- **Mi objetivo NO es batir al mercado, es ser consistente** y dormir tranquilo. Priorizo suavidad del camino sobre maximizar rentabilidad.
- Acabo de hacer un backtest que me bajó los humos (ver sección 6). Estoy en fase de **analizar, no de ejecutar**. No propongas cambios de cartera salvo que te los pida.
- Trabajo con MyInvestor. Uso **fondos traspasables UCITS** a propósito, por la fiscalidad (ver sección 2).

---

## 1. Filosofía del sistema

Sistema personal, **basado en reglas** (no discrecional), diseñado para ser diversificado y antifrágil. Inspirado en el Ivy Portfolio de Mebane Faber, pero muy modificado. Cuatro pilares:

1. **Diversificación estructural real** entre clases de activo poco correlacionadas (no "muchos fondos de lo mismo").
2. **100% invertido**, con un sleeve de liquidez que es táctico, no ocioso (ver pólvora seca).
3. **Rebalanceo por bandas de tolerancia** para capturar la prima de rebalanceo / "demonio de Shannon" (volatility harvesting).
4. **Despliegue sistemático de liquidez en las caídas** mediante una tabla de drawdown, alimentada por aportaciones mensuales (DCA).

Tesis macro de fondo (contexto, no dogma): declive **relativo** de EEUU, ascenso tecnológico de China, debilidad estructural europea, riesgo de inflación y dudas sobre la hegemonía del dólar. La gracia de una cartera así es que **no se casa con ningún escenario**.

---

## 2. Por qué fondos traspasables (importante para cualquier análisis fiscal)

En España, los **fondos de inversión UCITS** permiten traspasos entre fondos **sin tributar** (se difiere la plusvalía). Los ETFs, ETCs y ETPs (oro físico, plata, bitcoin) **NO** son traspasables. Por eso:
- Todo el núcleo rebalanceable del sistema son **fondos traspasables**.
- El rebalanceo real **no paga peaje fiscal**, a diferencia de un backtest hecho con ETFs USA. Esta es una ventaja real mía que los backtests con ETFs **subestiman**.

---

## 3. Estructura de cuentas (restricción legal, no la ignores)

Tres bolsas que se gestionan como una sola cartera a nivel de asset allocation, pero que **no se pueden mezclar entre sí**:
- **Cuenta privativa** (patrimonio propio).
- **Cuenta ganancial** (patrimonio común del matrimonio). *Legalmente no se puede mezclar con la privativa.*
- **Plan de pensiones en Indexa**, que se contabiliza dentro del asset allocation global aunque esté en otro vehículo.

Cualquier rebalanceo real tiene que respetar que cada operación ocurre **dentro** de una de estas bolsas.

---

## 4. Bloques de activos y pesos objetivo

Estos son los bloques conceptuales y los pesos que uso en los backtests. **Los fondos concretos y los pesos vigentes están en mis ficheros** — úsalos como fuente de verdad.

| Bloque | Peso obj. | Notas |
|---|---:|---|
| RV desarrollada (global) | 18% | núcleo |
| RV emergentes | 7% | incluye tramo específico de India (Ashoka India, entró en 3 tramos) |
| Small caps | 6% | |
| Value | 6% | fondo value (histórico: Horos → Amundi) |
| Oro | 5% | metal, no traspasable (satélite) |
| Plata | 2% | metal |
| Infraestructura | 7% | |
| REIT (inmobiliario) | 5% | |
| Materias primas | 7% | fondo de commodities |
| Bonos ligados a inflación | 7% | |
| Bonos media duración | 3% | |
| **Cash / monetario (pólvora seca)** | **20%** | táctico, ver sección 5 |

Satélites pequeños fuera de la tabla de rebalanceo: **Bitcoin ~1%** (reducido desde 2%), **bono gobierno euro (Vanguard) ~3%** como cobertura de deflación. No traspasables los metales/BTC.

---

## 5. Reglas mecánicas (el corazón del sistema)

### 5.1 Rebalanceo por bandas relativas (PARCIAL, no reset total)
- Se dispara cuando **cualquier** activo cumple `abs((peso_actual − peso_obj) / peso_obj) > banda`.
- **NO rebalanceo toda la cartera.** Llevo a su objetivo **solo el activo que ha rebasado la banda**, financiando la operación contra los activos que estén **más alejados** de su peso objetivo en sentido opuesto: si el que rebasa está sobreponderado, vendo su exceso y compro los más infraponderados; si está infraponderado, lo compro vendiendo los más sobreponderados. Es un rebalanceo **parcial / por parejas**, de menor rotación que un reset completo de toda la cartera.
- Banda elegida: **15%** (he barajado 10%). El ancho exacto es un efecto de **segundo orden** (ver 6).
- La frecuencia de operaciones sigue una ley de potencias: `frecuencia ∝ 1/banda^1.85`. Bandas estrechas = muchísimo más trabajo para capturar poco más.

### 5.2 Pólvora seca — tabla de drawdown
El 20% de cash no está ocioso: se despliega hacia RV según cae el mercado desde su **máximo de 52 semanas** (referencia: MSCI World; en el backtest uso el SP500 como proxy).

| Drawdown ref. | Cash objetivo |
|---:|---:|
| 0% | 20% |
| −5% | 18% |
| −10% | 16% |
| −15% | 14% |
| −20% | 12% |
| −25% | 10% |
| −30% | 8% |
| −35% | 6% |
| −40% | 4% |

Reglas de despliegue del cash liberado:
- Si drawdown **> −20%**: 2/3 a RV desarrollada, 1/3 a emergentes.
- Si drawdown **≤ −20%**: todo a RV desarrollada.
- Se **realimenta** con el DCA mensual (aporto todos los meses).

---

## 6. Qué concluí del backtest (NO repitas el trabajo a ciegas, parte de aquí)

Backtest sobre datos reales ~2007/2008–2026 (limitado por el activo con menos histórico). Resultados con las asunciones del paquete `backtest.py`:

- **Mi sistema** (bandas 10% + pólvora): **~6,9% CAGR, −42% drawdown máx**.
- **Cartera Permanente** (25/25/25/25): **~7,3% CAGR, −16% drawdown máx**.
- **SP500 pelado**: ~10,9% CAGR, −55% drawdown máx.

Lecciones (robustas, no dependen de los decimales):
- **El ancho de banda es segundo orden.** Rebalancear importa; el número exacto de la banda, poco.
- **El rebalanceo puro fue un lastre** en el mercado alcista tendencial del periodo (recortar ganadores resta cuando los activos tienen retornos esperados muy distintos → la "prima de rebalanceo" puede ser **negativa**).
- **La pólvora seca añadió rentabilidad (~+0,5%) pero profundizó el drawdown.**
- **Mi sistema igualó en retorno a la Cartera Permanente pero con mucho más drawdown y muchísima más complejidad.** El ratio rentabilidad/esfuerzo favorece claramente a la CP.
- Conclusión personal: mi sistema **no es malo, pero no es el pepino que creía**. Encaja con mi perfil (49 años, prioridad consistencia); para un inversor joven con 40 años por delante sería subóptimo (capa demasiado la rentabilidad).

Estoy **sopesando** (no decidido) cambiar a un único fondo que implemente la Cartera Permanente: **MyInvestor Cartera Permanente, ISIN ES0156572002**, TER 0,60%, gestores Rafael Ortega + Carlos Santiso, riesgo 3/7, es **global** (no US-céntrica) y **traspasable**.

---

## 7. Limitaciones de los datos (léelas antes de dar ningún número por absoluto)

1. **Datos de PRECIO, no de rentabilidad total.** Son ETFs USA de distribución; STOCKHISTORY da precio. En el backtest **sumo un dividendo estimado** (~1,8% ponderado). Es la mayor fuente de error: es editable en `backtest.py`.
2. **Activos proxy, no mis fondos reales.** Uso ETFs USA (SPY, VWO, IWD, IGF, DBC, IEF, GLD, SLV…) en vez de mis fondos. Eso ignora (a) el acierto/fallo de mis gestores activos y (b) **las comisiones (TER) de mis fondos**, que restan y el backtest no refleja. Mi sistema real rinde **algo menos** por costes.
3. **Divisa no modelada.** Mis fondos son en EUR; los datos en USD. El EUR/USD se movió mucho en el periodo. Añade ruido grande en ambas direcciones.
4. **Sin fiscalidad.** La traspasabilidad (sección 2) me favorece y el backtest no la recoge.
5. **Un solo camino histórico**, no una distribución de futuros.
6. **La Cartera Permanente del backtest usa IEF (7-10a) como proxy de bonos largos**; la CP clásica usa bonos de **largo plazo (TLT, 20+a)**, que rinden más en caídas de tipos. Esto **subestima** la CP real (va en contra de mi sistema a propósito).
7. **El backtest modela rebalanceo con RESET TOTAL, no mi regla real (parcial, ver 5.1).** `backtest.py` resetea toda la cartera a los pesos objetivo al saltar la banda; mi regla real solo toca el activo que rebasa contra los más alejados. El reset total tiene **más rotación**, así que mis operaciones reales son **menos** y el efecto del rebalanceo es algo distinto. Las conclusiones estructurales (sección 6) aguantan, pero para los números finos hay que **reimplementar mi regla parcial** en el código. **Pendiente.**

**Principio rector para ti, Claude Code:** separa siempre **lo frágil** (las cifras exactas: CAGR, valores finales) de **lo robusto** (las conclusiones estructurales de la sección 6). Las cifras se mueven con las asunciones; las conclusiones aguantan.

---

## 8. Ficheros y cómo continuar

En mi ordenador tengo (dímelo tú si las rutas no coinciden):
- Mi tracking real de MyInvestor (fondos, ISINs, pesos, saldos por cuenta, aportaciones DCA).
- Históricos de precios (el Excel con STOCKHISTORY).
- El paquete de backtest auditable: `datos_precios.csv`, `backtest.py`, `README.md`.

`backtest.py` ya reproduce: barrido de bandas, operaciones/año, descomposición (no reb. / solo reb. / + pólvora), comparación sistema vs CP vs SP500, y efecto del retardo de ejecución. **Todas las asunciones están en su sección 2, editables.**

Análisis que probablemente te pida:
- Sensibilidad a las asunciones (apagar dividendos, cambiar TER, meter TLT real en la CP, cambiar pesos).
- DCA de aportaciones periódicas sobre distintas carteras.
- Descomposición del drawdown y del origen de la rentabilidad.
- Comparar mi sistema real (con mis fondos y sus TER) frente a los proxies.
- Lo que se me ocurra: soy de cambiar de idea con facilidad.

**Cómo trabajar conmigo:** cuestiona mis supuestos, señala cuando un número sea frágil, no me halagues y no ejecutes cambios de cartera — estoy analizando, decido yo. Comentarios y variables en español.
