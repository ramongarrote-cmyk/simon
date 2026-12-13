# Aplica a las DOS bases (la de Ramon y la del amigo) las migraciones de App\supabase que les falten.
# Cada base guarda las que ya tiene en la tabla public.migraciones (migracion 041).
#
#   .\migrar.ps1          -> muestra lo que falta en cada base y pide confirmacion antes de aplicar
#   .\migrar.ps1 -Ver     -> solo muestra lo que falta
#   .\migrar.ps1 -Si      -> aplica sin preguntar (para ejecutarlo sin consola interactiva)
#
# Usa la Supabase CLI con la sesion ya iniciada: App\herramientas esta enlazada a la base de Ramon y
# App\herramientas_amigo a la del amigo. No necesita ni muestra contrasenas.
param([switch]$Ver, [switch]$Si)
$ErrorActionPreference = 'Stop'
$env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')

$app = Split-Path $PSScriptRoot -Parent
$bases = @(
  @{ Nombre = 'Ramon'; Dir = Join-Path $app 'herramientas' },
  @{ Nombre = 'Amigo'; Dir = Join-Path $app 'herramientas_amigo' }
)
$ficheros = Get-ChildItem (Join-Path $app 'supabase') -Filter '*.sql' | Sort-Object Name

# Ejecuta un .sql (ruta relativa a la carpeta de la base: con D:/ la CLI falla) y devuelve las filas
function Consulta($dir, $rutaRelativa) {
  Push-Location $dir
  # La CLI escribe avisos en stderr ("Target: project ..."): en PowerShell 5.1, con 'Stop', eso cortaria el script
  $eap = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
  try {
    $todo = & npx supabase db query --remote --yes -f $rutaRelativa 2>&1
    $codigo = $LASTEXITCODE
    $ErrorActionPreference = $eap
    $salida = @($todo | Where-Object { $_ -isnot [System.Management.Automation.ErrorRecord] })
    if ($codigo -ne 0) { throw ($todo | Out-String) }
    $json = ($salida | Out-String)
    $i = $json.IndexOf('{')
    if ($i -lt 0) { return @() }
    return @((ConvertFrom-Json $json.Substring($i)).rows)
  } finally { $ErrorActionPreference = $eap; Pop-Location }
}
function ConsultaTexto($dir, $sql) {
  $tmp = Join-Path $dir 'q_migrar.sql'
  Set-Content -Path $tmp -Value $sql -Encoding UTF8
  try { return Consulta $dir 'q_migrar.sql' } finally { Remove-Item $tmp -ErrorAction SilentlyContinue }
}

$plan = @()
foreach ($b in $bases) {
  if (-not (Test-Path $b.Dir)) { Write-Host "[$($b.Nombre)] no existe $($b.Dir): se salta" -ForegroundColor Yellow; continue }
  $existe = ConsultaTexto $b.Dir "select to_regclass('public.migraciones') is not null as hay;"
  $hechas = @()
  if ($existe[0].hay) { $hechas = @(ConsultaTexto $b.Dir 'select nombre from public.migraciones;' | ForEach-Object { $_.nombre }) }
  $faltan = @($ficheros | Where-Object { $hechas -notcontains $_.BaseName })
  # Sin la tabla, la primera que se aplica es la 041 (que da por aplicadas las anteriores)
  if (-not $existe[0].hay) { $faltan = @($ficheros | Where-Object { $_.BaseName -ge '041' }) }
  Write-Host ("[{0}] {1} migraciones registradas; faltan {2}: {3}" -f $b.Nombre, $hechas.Count, $faltan.Count, (($faltan | ForEach-Object BaseName) -join ', '))
  $plan += @{ Base = $b; Faltan = $faltan }
}

$total = ($plan | ForEach-Object { $_.Faltan.Count } | Measure-Object -Sum).Sum
if ($Ver -or -not $total) { if (-not $total) { Write-Host 'Las dos bases estan al dia.' -ForegroundColor Green }; return }
if (-not $Si -and (Read-Host "Aplicar $total migraciones? (s/n)") -ne 's') { Write-Host 'Cancelado.'; return }

foreach ($p in $plan) {
  foreach ($f in $p.Faltan) {
    Write-Host "[$($p.Base.Nombre)] aplicando $($f.Name)..."
    Consulta $p.Base.Dir ("../supabase/" + $f.Name) | Out-Null
    ConsultaTexto $p.Base.Dir ("insert into public.migraciones (nombre) values ('{0}') on conflict do nothing;" -f $f.BaseName) | Out-Null
  }
}
Write-Host 'Hecho. Las dos bases estan al dia.' -ForegroundColor Green
