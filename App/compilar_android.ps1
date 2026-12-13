# Compila el APK de la app en local.
# Windows limita las rutas a 260 caracteres y React Native las supera desde
# "D:\Sistema Inversion\app\movil", asi que se compila una copia en D:\b.
param([string]$Nombre = "sistema-inversion-" + (Get-Date -Format "yyyyMMdd-HHmm"))
# "Continue": gradle escribe avisos por stderr y PowerShell 5.1 los trataria como error fatal
$ErrorActionPreference = "Continue"
$origen = "D:\Sistema Inversion\app\movil"
$copia = "D:\b"
$salida = "D:\Sistema Inversion\app\apk"

$env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"

# La version que se ve junto al logo sale del nombre del APK (simon-v35 -> v35)
if ($Nombre -match '(v\d+)$') {
  [IO.File]::WriteAllText("$origen\src\version.ts", "// La escribe compilar_android.ps1 con el numero del APK (simon-vNN); se muestra junto al logo`nexport const VERSION = '$($Matches[1])';`n", (New-Object Text.UTF8Encoding $false))
}

robocopy $origen $copia /MIR /XD "$origen\android" "$origen\.expo" "$origen\node_modules\.cache" /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { throw "robocopy fallo ($LASTEXITCODE)" }

Set-Location $copia
npx expo prebuild --platform android --no-install
if ($LASTEXITCODE -ne 0) { throw "prebuild fallo" }
Set-Location "$copia\android"
# Cache de gradle: reutiliza lo ya compilado (librerias nativas) entre versiones
if (-not (Select-String -Path gradle.properties -Pattern "org.gradle.caching" -Quiet)) { Add-Content gradle.properties "`norg.gradle.caching=true" }
# CMake 3.31.6 trae ninja 1.12 (admite rutas largas; requiere LongPathsEnabled=1 en Windows)
$sdk = ($env:ANDROID_HOME -replace '\\','/')
"sdk.dir=$sdk`ncmake.dir=$sdk/cmake/3.31.6" | Set-Content -Encoding ascii local.properties
.\gradlew.bat assembleRelease -PreactNativeArchitectures=arm64-v8a --console=plain
if ($LASTEXITCODE -ne 0) { throw "gradle fallo" }

New-Item -ItemType Directory -Force $salida | Out-Null
$apk = Join-Path $salida "$Nombre.apk"
Copy-Item "$copia\android\app\build\outputs\apk\release\app-release.apk" $apk -Force
Write-Output "APK: $apk"

# Sube la APK a Supabase Storage (bucket privado "apk") para el aviso de version nueva, y deja solo esa.
# Usa la sesion de la Supabase CLI (npx supabase login, una vez) instalada en app\herramientas.
if ($Nombre -match '^simon-v\d+$') {
  Set-Location "D:\Sistema Inversion\app\herramientas"
  npx supabase storage cp "../apk/$Nombre.apk" "ss:///apk/$Nombre.apk" --experimental --remote --yes --content-type application/vnd.android.package-archive | Out-Null
  if ($LASTEXITCODE -ne 0) { Write-Output "AVISO: no se pudo subir la APK a Supabase" }
  else {
    $lista = (npx supabase storage ls "ss:///apk/" --experimental --remote | Select-Object -Last 1 | ConvertFrom-Json).paths
    foreach ($f in $lista) {
      if ($f -ne "$Nombre.apk") { npx supabase storage rm "ss:///apk/$f" --experimental --remote --yes | Out-Null }
    }
    Write-Output "Subida a Supabase: apk/$Nombre.apk"
  }
}
