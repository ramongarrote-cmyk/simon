# Compila la web de SIMon apuntando al Supabase de la instancia del amigo, sin tocar la de Ramon.
# Lee URL y clave PUBLICABLE de amigo\.env.amigo (nunca la secreta) y las pasa como variables de entorno:
# tienen prioridad sobre movil\.env, que sigue apuntando al proyecto de Ramon.
# Salida: movil\dist-web-amigo y amigo\simon-web-amigo.zip (para subir a SU Cloudflare Pages).
$ErrorActionPreference = 'Stop'
$aqui = $PSScriptRoot
$movil = Join-Path (Split-Path $aqui -Parent) 'movil'
$envf = Join-Path $aqui '.env.amigo'
if (-not (Test-Path $envf)) { throw "Falta $envf (EXPO_PUBLIC_SUPABASE_URL y EXPO_PUBLIC_SUPABASE_KEY del proyecto del amigo)" }
Get-Content $envf | Where-Object { $_ -match '^\s*(EXPO_PUBLIC_[A-Z_]+)\s*=\s*(.+)$' } | ForEach-Object {
  Set-Item -Path "Env:$($Matches[1])" -Value $Matches[2].Trim()
}
if ($env:EXPO_PUBLIC_SUPABASE_URL -match 'ztcefurxnjvewjfpqvoi') { throw 'La URL de .env.amigo es la del proyecto de Ramon' }
if ($env:EXPO_PUBLIC_SUPABASE_KEY -match '^sb_secret_|service_role') { throw 'En .env.amigo solo va la clave publicable' }

Push-Location $movil
try {
  if (Test-Path dist-web-amigo) { Remove-Item -Recurse -Force dist-web-amigo }
  npx expo export -p web --clear --output-dir dist-web-amigo
  if ($LASTEXITCODE -ne 0) { throw 'Fallo expo export' }
  Copy-Item public\_redirects dist-web-amigo\
  $ref = ([uri]$env:EXPO_PUBLIC_SUPABASE_URL).Host.Split('.')[0]
  $js = Get-ChildItem dist-web-amigo -Recurse -Filter *.js
  if (-not ($js | Select-String -SimpleMatch $ref -List)) { throw 'El bundle no lleva la URL del amigo' }
  if ($js | Select-String -SimpleMatch 'ztcefurxnjvewjfpqvoi' -List) { throw 'El bundle lleva la URL de Ramon' }
} finally { Pop-Location }

$zip = Join-Path $aqui 'simon-web-amigo.zip'
python -I -c @"
import os, sys, zipfile
src, dst = sys.argv[1], sys.argv[2]
n = 0
with zipfile.ZipFile(dst, 'w', zipfile.ZIP_DEFLATED) as z:
    for r, _, fs in os.walk(src):
        for f in fs:
            p = os.path.join(r, f); z.write(p, os.path.relpath(p, src)); n += 1
print(n, 'ficheros ->', dst)
"@ (Join-Path $movil 'dist-web-amigo') $zip
