# Sistema de inversión de Ramón — guía para Claude Code

Este archivo se carga solo al abrir una sesión en `/datos/Sistema Inversion` (Debian desde el 31-dic-2026; antes `D:\Sistema Inversion` en Windows). Sirve para retomar el trabajo sin el historial de conversaciones anteriores. Mantenlo al día cuando cambie algo importante (versión, migraciones, procedimientos).

## Cómo trabajar con Ramón

- Todo en **español**: respuestas, comentarios y nombres de variables.
- Ramón es científico: quiere que se **cuestionen sus supuestos**, no que se le dé la razón. Separar cifras frágiles de conclusiones robustas.
- **No proponer cambios de cartera** salvo que los pida.
- Gráficos: rejilla en todos; en variaciones pequeñas, eje Y desde 0.
- El briefing del sistema de inversión (bloques, objetivos, backtests) está en `SISTEMA_INVERSION_claude_code.md`; los análisis en Python (`analisis_*.py`, `resultados_*.txt`) en esta misma carpeta.
- Objetivos actuales del sistema: **30 RV / 25 oro / 25 RF / 20 cash** (tabla `objetivos`, migración 033).

## Reglas del proyecto (no negociables)

1. **Sin herencias del Excel**: la app calcula todo ella misma. Importar el histórico a la base de datos está bien; copiar fórmulas o resultados del Excel al código, no.
2. **Ningún dato personal en el código** (nombres, DNI, IBAN, direcciones, importes de sueldos). Los scripts de importación con datos personales van al scratchpad y se borran al terminar.
3. **Documentos personales** (nóminas, rentas, si Ramón las aporta): extraer solo las cifras necesarias filtrando el texto con un script; **no leer ni repetir** DNI, direcciones, IBAN, NSS ni la primera página de las rentas. A la base de datos solo van importes netos.
4. **Seguridad**: nunca escribir, copiar ni mostrar contraseñas, la clave secreta/service_role de Supabase ni la contraseña de la base de datos. Los inicios de sesión y códigos de verificación los hace Ramón. No automatizar el login de MyInvestor.
5. Publicar fuera, crear cuentas, descargar o instalar algo: pedir permiso antes. Excepciones ya autorizadas: **desplegar la web en Cloudflare Pages** (proyecto existente) y **subir cada APK a Supabase Storage** tras compilar.

## La app: SIMon

- Código: `App/movil` (Expo SDK 58, expo-router, React Native). Pantallas en `src/app` (desde v57 las de "Más" —patrimonio, rentabilidad, dividendos…— están en `src/app/(tabs)` como pestañas ocultas para que no desaparezca la barra inferior; el menú del cuarto botón está en `MENU` de `components/simon.tsx`), lógica en `src/lib`, componentes en `src/components` (`ui.tsx` tiene `Grafico`, `GraficoBarras`, `Tarjeta`, `Campo`, `Chips`…). Lee `App/movil/AGENTS.md` (Expo cambia mucho: consultar la documentación de la versión 58, no fiarse de la memoria).
- Backend: Supabase, proyecto `ztcefurxnjvewjfpqvoi`. URL y clave **publicable** en `App/movil/.env` (la publicable puede ir en el cliente; la secreta nunca).
- Web: https://simon-cartera.pages.dev (Cloudflare Pages, proyecto `simon-cartera`), protegida con Cloudflare Access (código por correo). Ramón usa iPhone → la web es su app en el móvil; Android usa la APK.
- Seguridad comprobada (dic-2026): RLS en las 27 tablas, todas las políticas exigen `es_miembro()` (tabla `usuarios_app`); registro de usuarios desactivado; bucket `apk` privado. Pendiente opcional: segundo factor (TOTP) en el login y sesión en SecureStore.
- Versión actual: ver `App/movil/src/version.ts` (la escribe el script de compilación).

### Comprobaciones antes de dar algo por terminado

Desde `App/movil`: `npx tsc --noEmit`, `npx expo lint` sin errores y `npm run pruebas` (pruebas de cálculos en `pruebas/`; todas deben salir bien).

### Git

- Repositorio local en `/datos/Sistema Inversion` con remoto **privado** en GitHub (`ramongarrote-cmyk/simon`, rama `main`). Solo código y documentación: el `.gitignore` deja fuera Excel, PDF, `.env`, zips, APK y `Copias`.
- Commit tras cada cambio y `git push`. Antes de cada commit, comprobar que no entra nada personal.

### Publicar una versión nueva (APK + web)

Siempre en este orden, y **nunca dos compilaciones a la vez** (el script lo impide).

1. **APK** (en segundo plano):
   ```bash
   "/datos/Sistema Inversion/App/compilar_android.sh" simon-vNN
   ```
   Escribe `src/version.ts`, compila una copia en `~/.cache/simon-compilacion` (sin espacios en la ruta), deja la APK en `App/apk`, la sube al bucket `apk` y borra la anterior. En la salida debe aparecer `Subida a Supabase: apk/simon-vNN.apk`. La app Android avisa sola de la versión nueva. Con un nombre que no sea `simon-vNN` (p. ej. `prueba`) solo compila: no cambia la versión ni sube nada.
   Necesita el JDK 21 (`openjdk-21-jdk-headless`) y el SDK de Android en `~/Android/Sdk` (plataforma 37.0, build-tools 37.0.0, NDK 27.1.12297006 y CMake 3.31.6).
2. **Web**, cuando `src/version.ts` ya diga vNN (para que web y APK lleven el mismo número), desde `App/movil`:
   ```bash
   rm -rf dist-web && npx expo export -p web --output-dir dist-web && cp public/_redirects dist-web/
   ```
   Comprimir el **contenido** de `dist-web` (sin la carpeta) en `App/simon-web.zip` (con Python `zipfile` + `os.walk`; unos 52 ficheros).
3. **Desplegar** con Claude in Chrome (sesión de Ramón en Cloudflare): Workers & Pages → simon-cartera → Create deployment (`https://dash.cloudflare.com/<cuenta>/pages/view/simon-cartera/deployments/new`), subir el zip en el input de archivo, esperar "52/52 files uploaded" y pulsar "Save and deploy". Comprobar en https://simon-cartera.pages.dev (la primera carga puede tardar; recargar).

### Base de datos

- Migraciones numeradas en `App/supabase` (001 … 041). Cada cambio de esquema = un fichero nuevo `0NN_descripcion.sql`.
- **Aplicarlas con `App/herramientas/migrar.py`**: `python3 migrar.py --ver` para ver qué falta; sin opciones pregunta y aplica, `--si` sin preguntar. Aplica en las **dos** bases (Ramón y amigo) las que falten según la tabla `migraciones` de cada una.
- **Copias de seguridad**: `App/herramientas/copia_seguridad.py` vuelca cada tabla de `public` de las dos bases a `Copias/aaaa-mm-dd/{ramon,amigo}/<tabla>.json` (guarda las 8 últimas completas; registro en `Copias/copias.log`). Con `--comprobar` compara la última copia con las filas de Supabase. Programada cada domingo a las 11:00 con el temporizador de usuario `simon-copia.timer` (`~/.config/systemd/user`); si el equipo estaba apagado, se hace al iniciar sesión. Ver: `systemctl --user list-timers simon-copia.timer`.
- Los `.ps1` son las versiones antiguas de Windows; en Linux se usan los `.py` y `.sh`.
- Ejecutar SQL con la Supabase CLI (sesión ya iniciada) desde `App/herramientas`:
  ```bash
  npx supabase db query --remote --yes -f q.sql
  ```
  Devuelve JSON con `rows`. Borrar los `.sql` temporales después. Usar rutas relativas.
- Tablas nuevas necesitan `GRANT` explícito a `authenticated` y política RLS con `(select es_miembro())`. Excepción: `seguridad` (040) no tiene permisos directos; solo se usa con sus funciones `security definer`.
- Tablas principales: `activos`, `operaciones` (FIFO en `src/lib/fifo.ts`), `dividendos` (bruto, retención, líquido, moneda), `precios` (Yahoo/FT vía pg_cron + pg_net), `tipos_cambio`, `titulares` (1 Ramón, 2 Leo, 3 Ganancial), `plataformas`, `cuentas`, `objetivos`, `configuracion`.
- Función clave: `patrimonio()` devuelve por fin de mes valor, aportado y flujo de lo invertido.
- El histórico se importó del Excel `cuentas.xlsx` con `App/importar` (decisiones en `App/decisiones_importacion.md`).

### Patrimonio neto (pantalla `src/app/patrimonio.tsx`)

- Tablas `pat_partidas` (una por categoría) y `pat_saldos` (partida, mes = día 1, importe = dato a fin de mes).
- Partidas de saldo: `invertido` (desde dic-2026 lo calcula la app; antes viene del Excel), `urbanitae`, `bancos`, `metalico`, `me_deben`, `debo` (resta), `vivienda` (aparte: "con la vivienda").
- Partidas de flujo del mes (no se arrastran): `ingresos` (sueldos netos de Ramón y Leo, incluidos los 225 €/mes que paga la empresa), `extra` (ingresos extraordinarios, p. ej. herencias), `vivienda_mov` (dinero puesto en la vivienda; negativo si sale).
- Fórmulas: **ahorro** = ΔPatrimonio sin vivienda − rendimiento − extra + vivienda_mov; **rendimiento** = Δvalor invertido − Δflujo + dividendos líquidos en € (los intereses de depósitos van como dividendos); **gasto** = ingresos − ahorro; **tasa de ahorro** = ahorro / ingresos.
- Meses sin foto de saldos: sus flujos se suman al mes siguiente que sí la tenga.
- Edición: tocar una barra (Mensual) en "Ahorro, rendimiento y gasto" o un mes en "Evolución" → "Editar los datos de este mes". "Anotar saldos" abre el mes anterior y el actual.
- El histórico antes de dic-2026 es **aproximado** (dinero de los padres sin registrar, invertido del Excel). Lo que importa es de 2027 en adelante: Ramón quiere un año completo y exacto para planificar **FIRE**.

### Seguridad (v56, pantalla `src/app/seguridad.tsx`, lógica `src/lib/seguridad.tsx`)

- Por usuario, en su base: tabla `seguridad` (migración 040) con `pin_hash` (bcrypt con pgcrypto, calculado en el servidor). Funciones `seguridad_estado()`, `comprobar_pin(pin)`, `cambiar_pin(nuevo, actual)` (nuevo null = quitar; sin el actual si la sesión se abrió con contraseña hace < 15 min, vía `sesion_reciente()` y `auth.sessions`). La columna `privacidad` y `fijar_privacidad()` ya no se usan desde v60.
- PIN de 4-6 cifras (v57: se comprueba solo al teclear la última cifra; la longitud se guarda por usuario en AsyncStorage `simon.pin.longitud.<id>` al acertarlo o crearlo; sin ella hace falta OK): se pide al abrir y al volver tras > 1 min en segundo plano; no se pide justo después de entrar con contraseña. 5 fallos (contador en AsyncStorage) o "¿Has olvidado el PIN?" → cierra sesión.
- Modo privacidad: **de cada dispositivo o navegador** (v60), nunca en la base de datos: AsyncStorage `simon.privacidad.<id>`, activado salvo que valga `no`. `eur()`, `fTit`, ejes en € y los importes de los gráficos de días/semanas salen como `•••` (`tapar()` en `formato.ts`). El estado lo fija `ProveedorSeguridad` y `ProveedorDatos` lo incluye en su valor para redibujar. Se alterna tocando el logo (`LogoPrivacidad`). Porcentajes y precios de mercado no se ocultan. Cifras nuevas en € fuera de `eur()`: envolverlas en `tapar()`.

### Fiscal (`src/lib/fiscal.ts`)

- Plusvalías por FIFO desde las órdenes. Dividendos e intereses = rendimientos del capital mobiliario, en el año de **cobro** (los depósitos de dic-2025 vencieron en ene-2026 → renta 2026).
- Privativo de Ramón = solo MyInvestor anotado "Ramon" (cuenta de la herencia); todo lo demás desde 2017 es ganancial.
- **Informe de posiciones a fin de año (PDF)**: tarjeta `src/components/informe.tsx`, cálculo y maquetación en `src/lib/informe.ts`. Reconstruye la cartera con las operaciones hasta el 31-dic (o hoy, en el año en curso) y el último cierre de `precios_eur`; sin cierre usa la última orden con importe (ajustada por splits) y lo señala. El PDF lo escribe `src/lib/pdf.ts` (sin dependencias, mismo archivo en web y Android) y lo entrega `src/lib/compartir.ts` (iPhone: hoja de compartir, que Safari solo permite sin esperas tras el toque; por eso los precios se leen al elegir el año). El PDF no se tapa con el modo privacidad.

### Proyección (`src/app/(tabs)/proyeccion.tsx`)

- El modo "Repitiendo la historia" usa `src/lib/historico.ts` (rentabilidades mensuales en EUR de RV/oro/RF/cash desde 2001-01), generado por `generar_historico.py` en la raíz con las series de `analisis_bateria_msci.py`. Regenerarlo cuando se actualicen los datos de `datos_eur`.

## Instancia del amigo (dic-2026)

- El amigo de Ramón (titular "Dani") tiene **su propia base de datos** en **su** Supabase (proyecto `ksgvaodluwwlsuhnuyto`), pero usa **la misma web** que Ramón: https://simon-cartera.pages.dev (desde v55).
- Login multi-instancia (`src/lib/supabase.ts`): `EXPO_PUBLIC_SUPABASE_EXTRA="url|clave_publicable"` en `movil/.env`. Al entrar se prueba la base de Ramón y luego la del amigo; `supabase` es un proxy al cliente activo. Su correo está en la política de Cloudflare Access "Ramon y Dani".
- **Nunca mezclar**: SQL de su base solo desde `App/herramientas_amigo` (CLI enlazada a su proyecto; Ramón es Developer de su organización); la de Ramón desde `App/herramientas`.
- **Cada migración nueva hay que aplicarla también en su base**: `migrar.py` lo hace solo (usa `herramientas_amigo`).
- Tras compilar la web, comprobar que `dist-web` lleva `ztcefurxnjvewjfpqvoi` y `ksgvaodluwwlsuhnuyto`.
- Su web antigua (proyecto Pages `simon-inversiones` en su cuenta de Cloudflare) ya no se usa.

## Ideas y pendientes

- Panel FIRE cuando haya datos de 2027 (gasto anual real, años de cobertura, tasa de retirada).
- Segundo factor en el login y sesión cifrada en el móvil (ofrecido, sin decidir). Desbloqueo con huella en Android (expo-local-authentication) para el PIN: propuesto, sin hacer.
- `simulador_vida.py`, modo `escalones_dev`: con datos diarios redespliega cada vez que el índice vuelve a cruzar un umbral y vacía el cash (bug sin corregir).
- Proyección en la web: la aportación mensual sale 0 si `configuracion.aportacion.importe_mensual` no está definido.