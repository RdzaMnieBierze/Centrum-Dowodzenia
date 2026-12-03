[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'

$scriptsRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot = Split-Path -Parent $scriptsRoot
$frontendRoot = Join-Path $repoRoot 'frontend'
$pythonPath = Join-Path $repoRoot '.venv\Scripts\python.exe'
$environmentFile = Join-Path $repoRoot '.env'

if (Test-Path -LiteralPath $environmentFile) {
    foreach ($line in Get-Content -LiteralPath $environmentFile) {
        if ($line -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$' -and -not $line.TrimStart().StartsWith('#')) {
            $environmentName = $matches[1]
            $environmentValue = $matches[2]
            if (($environmentValue.StartsWith('"') -and $environmentValue.EndsWith('"')) -or ($environmentValue.StartsWith("'") -and $environmentValue.EndsWith("'"))) {
                $environmentValue = $environmentValue.Substring(1, $environmentValue.Length - 2)
            }
            Set-Item -Path ("Env:{0}" -f $environmentName) -Value $environmentValue
        }
    }
}

if (-not (Test-Path -LiteralPath $pythonPath)) {
    throw "Nie znaleziono środowiska Python: $pythonPath`nUruchom najpierw: py -m venv .venv"
}

$npm = Get-Command npm.cmd -ErrorAction SilentlyContinue
if (-not $npm) {
    throw 'Nie znaleziono npm.cmd. Zainstaluj Node.js i uruchom skrypt ponownie.'
}

if (-not (Test-Path -LiteralPath (Join-Path $frontendRoot 'node_modules'))) {
    throw "Brak frontend\node_modules.`nUruchom najpierw: cd frontend; npm.cmd install"
}

$vitePath = Join-Path $frontendRoot 'node_modules\.bin\vite.cmd'
if (-not (Test-Path -LiteralPath $vitePath)) {
    throw "Brak zależności frontendu.`nUruchom najpierw: cd frontend; npm.cmd install"
}

& $pythonPath -c 'import fastapi, uvicorn' 2>$null
if ($LASTEXITCODE -ne 0) {
    throw "Brak zależności backendu.`nUruchom najpierw: .\.venv\Scripts\python.exe -m pip install -r requirements.txt"
}

$busyPorts = @(
    foreach ($port in @(8000, 5173)) {
        foreach ($connection in @(Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue)) {
            [pscustomobject]@{
                Port = $port
                ProcessId = $connection.OwningProcess
            }
        }
    }
)

if ($busyPorts.Count -gt 0) {
    $details = ($busyPorts | ForEach-Object { "port $($_.Port) (PID $($_.ProcessId))" }) -join ', '
    throw "Serwery już działają lub porty są zajęte: $details`nZatrzymaj istniejące procesy albo użyj ich logów zamiast uruchamiać drugą kopię."
}

$backendCommand = "& '$pythonPath' -m uvicorn main:app --host 0.0.0.0 --port 8000 --reload"
$frontendCommand = "npm.cmd run dev -- --host 0.0.0.0"
$windowsTerminal = Get-Command wt.exe -ErrorAction SilentlyContinue

if ($windowsTerminal) {
    $backendArguments = @(
        'new-tab', '--title', 'Centrum Dowodzenia - Backend', '-d', $repoRoot,
        'powershell.exe', '-NoLogo', '-NoExit', '-Command', $backendCommand
    )
    $frontendArguments = @(
        'new-tab', '--title', 'Centrum Dowodzenia - Frontend', '-d', $frontendRoot,
        'powershell.exe', '-NoLogo', '-NoExit', '-Command', $frontendCommand
    )

    & $windowsTerminal.Source '-w' '0' @backendArguments
    if ($LASTEXITCODE -ne 0) {
        throw "Windows Terminal nie uruchomił zakładki backendu (kod $LASTEXITCODE)."
    }
    Start-Sleep -Milliseconds 500
    & $windowsTerminal.Source '-w' '0' @frontendArguments
    if ($LASTEXITCODE -ne 0) {
        throw "Windows Terminal nie uruchomił zakładki frontendu (kod $LASTEXITCODE)."
    }

    Write-Host 'Uruchomiono Windows Terminal z zakładkami Backend i Frontend.' -ForegroundColor Green
    Write-Host 'Logi są dostępne w obu zakładkach. Aplikacja: http://localhost:5173' -ForegroundColor Cyan
    exit 0
}

Start-Process -FilePath 'powershell.exe' -WorkingDirectory $repoRoot -ArgumentList @('-NoLogo', '-NoExit', '-Command', $backendCommand) | Out-Null
Start-Process -FilePath 'powershell.exe' -WorkingDirectory $frontendRoot -ArgumentList @('-NoLogo', '-NoExit', '-Command', $frontendCommand) | Out-Null

Write-Host 'Nie znaleziono wt.exe — uruchomiono dwa osobne okna PowerShell.' -ForegroundColor Yellow
Write-Host 'Logi są dostępne w obu oknach. Aplikacja: http://localhost:5173' -ForegroundColor Cyan
