# Copia de seguridad de las DOS bases (la de Ramon y la del amigo): cada tabla del esquema public en un .json.
# Deja las copias en D:\Sistema Inversion\Copias\aaaa-mm-dd\<base>\<tabla>.json y guarda las 8 ultimas.
# No incluye usuarios ni contrasenas (estan en el esquema auth, que gestiona Supabase).
#
#   .\copia_seguridad.ps1              -> hace la copia
#   .\copia_seguridad.ps1 -Programar   -> la programa cada domingo a las 11:00 en el Programador de tareas
#                                         (si el PC esta apagado, se hace al encenderlo)
param([switch]$Programar, [int]$Guardar = 8)
$ErrorActionPreference = 'Stop'
$env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')

if ($Programar) {
  $accion = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$PSCommandPath`""
  $cuando = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Sunday -At '11:00'
  $ajustes = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 1)
  Register-ScheduledTask -TaskName 'SIMon copia de seguridad' -Action $accion -Trigger $cuando -Settings $ajustes `
    -Description 'Copia semanal de las bases de SIMon (Ramon y amigo) en D:\Sistema Inversion\Copias' -Force | Out-Null
  Write-Host 'Programada: cada domingo a las 11:00 (o al encender el PC si estaba apagado).' -ForegroundColor Green
  return
}

$app = Split-Path $PSScriptRoot -Parent
$raiz = Join-Path (Split-Path $app -Parent) 'Copias'
$hoy = Get-Date -Format 'yyyy-MM-dd'
$destino = Join-Path $raiz $hoy
$log = Join-Path $raiz 'copias.log'
New-Item -ItemType Directory -Force -Path $destino | Out-Null
function Log($t) { $l = "$(Get-Date -Format 'yyyy-MM-dd HH:mm') $t"; Write-Host $l; Add-Content -Path $log -Value $l -Encoding UTF8 }

$bases = @(
  @{ Nombre = 'ramon'; Dir = Join-Path $app 'herramientas' },
  @{ Nombre = 'amigo'; Dir = Join-Path $app 'herramientas_amigo' }
)
function Consulta($dir, $sql) {
  $tmp = Join-Path $dir 'q_copia.sql'
  Set-Content -Path $tmp -Value $sql -Encoding UTF8
  Push-Location $dir
  # La CLI escribe avisos en stderr ("Target: project ..."): en PowerShell 5.1, con 'Stop', eso cortaria el script
  $eap = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
  try {
    $todo = & npx supabase db query --remote --yes -f 'q_copia.sql' 2>&1
    $codigo = $LASTEXITCODE
    $ErrorActionPreference = $eap
    if ($codigo -ne 0) { throw ($todo | Out-String) }
    $json = (@($todo | Where-Object { $_ -isnot [System.Management.Automation.ErrorRecord] }) | Out-String); $i = $json.IndexOf('{')
    return @((ConvertFrom-Json $json.Substring($i)).rows)
  } finally { $ErrorActionPreference = $eap; Pop-Location; Remove-Item $tmp -ErrorAction SilentlyContinue }
}

$fallos = 0
foreach ($b in $bases) {
  if (-not (Test-Path $b.Dir)) { continue }
  try {
    $carpeta = Join-Path $destino $b.Nombre
    New-Item -ItemType Directory -Force -Path $carpeta | Out-Null
    $tablas = Consulta $b.Dir "select table_name as t from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by 1;"
    $filasTot = 0
    foreach ($x in $tablas) {
      $t = $x.t
      # Una fila con toda la tabla como JSON (evita el limite de filas de la salida)
      $r = Consulta $b.Dir ("select coalesce(json_agg(x), '[]'::json)::text as datos, count(*) as n from public.""{0}"" x;" -f $t)
      Set-Content -Path (Join-Path $carpeta "$t.json") -Value $r[0].datos -Encoding UTF8
      $filasTot += [int]$r[0].n
    }
    Log ("OK {0}: {1} tablas, {2} filas" -f $b.Nombre, $tablas.Count, $filasTot)
  } catch {
    $fallos++; Log ("ERROR {0}: {1}" -f $b.Nombre, ($_ | Out-String).Trim())
  }
}

# Guarda solo las ultimas $Guardar copias
Get-ChildItem $raiz -Directory | Where-Object { $_.Name -match '^\d{4}-\d{2}-\d{2}$' } | Sort-Object Name -Descending |
  Select-Object -Skip $Guardar | ForEach-Object { Remove-Item $_.FullName -Recurse -Force; Log "Borrada copia antigua $($_.Name)" }
if ($fallos) { exit 1 }
