#!/usr/bin/env bash
# Compila la APK de SIMon en Linux (version de compilar_android.ps1).
#
#   ./compilar_android.sh simon-vNN   -> escribe la version, compila, sube la APK a Supabase y borra la anterior
#   ./compilar_android.sh prueba      -> cualquier otro nombre: solo compila, no cambia la version ni sube nada
#
# Se compila una copia en ~/.cache/simon-compilacion: asi la ruta no lleva espacios (dan problemas a CMake) y la
# carpeta del proyecto queda limpia. La copia se conserva para que la siguiente compilacion sea mas rapida.
set -euo pipefail

nombre="${1:?Uso: compilar_android.sh simon-vNN}"
app="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
origen="$app/movil"
copia="${SIMON_COMPILACION:-$HOME/.cache/simon-compilacion}"
salida="$app/apk"
cli="$app/herramientas/node_modules/.bin/supabase"

export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
export JAVA_HOME="${JAVA_HOME:-/usr/lib/jvm/java-21-openjdk-amd64}"
[ -x "$JAVA_HOME/bin/javac" ] || { echo "Falta el JDK 21 en $JAVA_HOME"; exit 1; }
[ -d "$ANDROID_HOME/platforms" ] || { echo "Faltan las herramientas de Android en $ANDROID_HOME"; exit 1; }

mkdir -p "$copia" "$salida"
# Nunca dos compilaciones a la vez
exec 9>"$copia.lock"
flock -n 9 || { echo "Ya hay una compilacion en marcha"; exit 1; }

# La version que se ve junto al logo sale del nombre de la APK (simon-v35 -> v35)
publicar=""
if [[ "$nombre" =~ ^simon-(v[0-9]+)$ ]]; then
  publicar=1
  printf "// La escribe compilar_android con el numero del APK (simon-vNN); se muestra junto al logo\nexport const VERSION = '%s';\n" \
    "${BASH_REMATCH[1]}" > "$origen/src/version.ts"
fi

rsync -a --delete --exclude=/android --exclude=/.expo --exclude=/node_modules/.cache "$origen/" "$copia/"

cd "$copia"
npx expo prebuild --platform android --no-install
cd android
# Cache de gradle: reutiliza lo ya compilado (librerias nativas) entre versiones
grep -q 'org.gradle.caching' gradle.properties || printf '\norg.gradle.caching=true\n' >> gradle.properties
printf 'sdk.dir=%s\ncmake.dir=%s/cmake/3.31.6\n' "$ANDROID_HOME" "$ANDROID_HOME" > local.properties
./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a --console=plain

apk="$salida/$nombre.apk"
cp app/build/outputs/apk/release/app-release.apk "$apk"
echo "APK: $apk"

# Sube la APK a Supabase Storage (bucket privado "apk") para el aviso de version nueva, y deja solo esa
if [ -n "$publicar" ]; then
  cd "$app/herramientas"
  if "$cli" storage cp "../apk/$nombre.apk" "ss:///apk/$nombre.apk" --experimental --remote --yes \
      --content-type application/vnd.android.package-archive </dev/null >/dev/null; then
    "$cli" storage ls "ss:///apk/" --experimental --remote --agent no </dev/null | while read -r f; do
      if [[ "$f" == *.apk && "$f" != "$nombre.apk" ]]; then
        "$cli" storage rm "ss:///apk/$f" --experimental --remote --yes </dev/null >/dev/null
      fi
    done
    echo "Subida a Supabase: apk/$nombre.apk"
  else
    echo "AVISO: no se pudo subir la APK a Supabase"
    exit 1
  fi
fi
