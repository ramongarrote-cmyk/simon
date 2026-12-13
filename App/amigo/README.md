# Instancia de SIMon para un amigo

> **Desde v55 usa la web de Ramón** (simon-cartera.pages.dev) con login multi-instancia: su base va en `EXPO_PUBLIC_SUPABASE_EXTRA` de `movil\.env`. `compilar_web.ps1` y el proyecto Pages `simon-inversiones` quedan solo como alternativa; lo que sigue haciendo falta en cada versión es aplicar las migraciones nuevas en su base.

Copia separada de SIMon con **su** Supabase y **su** Cloudflare. Nada de esta instancia toca la de Ramón:
otra base de datos, otro bucket, otra web. El código de la app es el mismo (`app\movil`).

## Separación de credenciales

- `amigo\.env.amigo`: URL y clave **publicable** de su proyecto (`EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_KEY`).
  Nunca la clave secreta ni la contraseña de la base de datos.
- `movil\.env` sigue siendo el de Ramón. `compilar_web.ps1` pasa las del amigo como variables de entorno (ganan a `.env`),
  compila con caché limpia y comprueba que el bundle lleva su URL y no la de Ramón.
- SQL: `app\herramientas_amigo` está enlazado (`supabase link`) a su proyecto. Las consultas a su base se lanzan **desde esa carpeta**;
  las de Ramón, desde `app\herramientas`. Ramón accede porque el amigo le invitó a su organización de Supabase (sin tokens).

## Montaje (una vez)

1. Esquema: `python amigo\esquema.py` → `amigo\salida\esquema\*.sql` (migraciones sin los datos de Ramón: 014 recortada, sin 025d ni 028).
   Aplicarlas en orden desde `herramientas_amigo` (ojo: `025_` antes que `025b_`; `sort -V` lo hace mal).
   CLI: `..\herramientas\node_modules\.bin\supabase db query --remote --yes -f fichero.sql` (enlazada a su proyecto).
   Aplicado el 11-dic-2026 hasta la 039 (la 040, seguridad, el 12-dic-2026); esquema comparado con el de Ramón: idéntico.
2. Datos: `python amigo\importar_excel.py <excel> <scratchpad>\datos.sql` y cargarlo. Revisar los AVISO (traspasos, cierres ajustados).
3. Semilla: el amigo crea su usuario en Authentication (con su contraseña) y desactiva el registro. Luego
   `python amigo\semilla.py <scratchpad>\semilla.sql --nombre ... --correo ... --inicio AAAA-MM-01 --aportacion N` y cargarlo.
4. Precios: `select public.pedir_series('todo'), public.pedir_historico('todo'), public.pedir_precios('10y');`
   (pedir_historico solo cubre activos cerrados; los vigentes necesitan pedir_precios('10y')) y, unos minutos después,
   `select public.guardar_series(), public.guardar_precios();`.
4b. Comprobar huecos frente a la base de Ramón: claves de `configuracion` (patrimonio_neto.inversiones_app_desde = inicio,
   referencias.rf, hipotesis_proyeccion) y que todos los activos vigentes tengan precios. semilla.py ya pone las tres claves.
5. Web: `amigo\compilar_web.ps1` → `amigo\simon-web-amigo.zip`; subirlo a un proyecto Pages de **su** cuenta de Cloudflare.
6. Borrar los `.sql` con datos del scratchpad.

## Actualizar a una versión nueva

Tras publicar la de Ramón: aplicar en su base las migraciones nuevas (las que haya después de la última aplicada) desde
`herramientas_amigo`, y repetir el paso 5.

## Estado (11-dic-2026)

- Supabase: organización y proyecto "SIMon" del amigo (ref en `.env.amigo`). Ramón es miembro (Developer). Registro desactivado; 1 usuario (su correo) dado de alta en `usuarios_app`; titular "Dani".
- Web: proyecto Pages `simon-inversiones` de su cuenta de Cloudflare → https://simon-inversiones.pages.dev. Sin Cloudflare Access (opcional; Zero Trust lo activa él).
- Desplegar: Workers & Pages → simon-inversiones → Create deployment, subir `amigo\simon-web-amigo.zip`, con su sesión de Cloudflare.
