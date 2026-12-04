param(
    [ValidateSet('start', 'stop')]
    [string]$Action = 'start',
    [int]$BackendPort = 8000,
    [int]$FrontendPort = 5173,
    [switch]$NoBrowser
)

$ErrorActionPreference = 'Stop'
$RepoRoot = Split-Path -Parent $PSScriptRoot

function Stop-PortListeners {
    param([int[]]$Ports)

    $conns = @(Get-NetTCPConnection -LocalPort $Ports -State Listen -ErrorAction SilentlyContinue)
    $pids = @($conns | Where-Object { $_.OwningProcess -gt 4 } | Select-Object -ExpandProperty OwningProcess -Unique)

    foreach ($procId in $pids) {
        $prevPref = $ErrorActionPreference
        $ErrorActionPreference = 'Continue'
        try {
            & taskkill.exe /PID $procId /T /F 2>$null | Out-Null
        } finally {
            $ErrorActionPreference = $prevPref
        }
    }
}

function Start-HiddenProcess {
    param(
        [string]$Command,
        [string]$WorkingDirectory,
        [hashtable]$ExtraEnv = @{}
    )

    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $env:ComSpec
    $psi.Arguments = "/d /c `" $Command`""
    $psi.WorkingDirectory = $WorkingDirectory
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    $psi.WindowStyle = [System.Diagnostics.ProcessWindowStyle]::Hidden

    foreach ($entry in $ExtraEnv.GetEnumerator()) {
        $psi.EnvironmentVariables[$entry.Key] = [string]$entry.Value
    }

    [System.Diagnostics.Process]::Start($psi) | Out-Null
}

if ($Action -eq 'stop') {
    Stop-PortListeners -Ports @($BackendPort, $FrontendPort)
    exit 0
}

$logDir = Join-Path $RepoRoot 'logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null

# Close any previous listeners on target ports so re-running is conflict-free
Stop-PortListeners -Ports @($BackendPort, $FrontendPort)
Start-Sleep -Milliseconds 400

$pyExe = @('.venv\Scripts\python.exe', 'venv\Scripts\python.exe') |
    ForEach-Object { Join-Path $RepoRoot $_ } |
    Where-Object { Test-Path $_ } |
    Select-Object -First 1
if (-not $pyExe) { $pyExe = 'python' }

$backendLog = Join-Path $logDir 'backend.log'
$frontendLog = Join-Path $logDir 'frontend.log'
$frontendDir = Join-Path $RepoRoot 'frontend'

Start-HiddenProcess `
    -Command "`"$pyExe`" -m uvicorn main:app --reload --host 127.0.0.1 --port $BackendPort > `"$backendLog`" 2>&1" `
    -WorkingDirectory $RepoRoot `
    -ExtraEnv @{ PYTHONUTF8 = '1'; NO_COLOR = '1' }

Start-HiddenProcess `
    -Command "npm.cmd run dev -- --port $FrontendPort > `"$frontendLog`" 2>&1" `
    -WorkingDirectory $frontendDir

# Wait for Vite dev server to start listening before opening the browser
$deadline = (Get-Date).AddSeconds(15)
$frontendReady = $false
while ((Get-Date) -lt $deadline) {
    $listening = Get-NetTCPConnection -LocalPort $FrontendPort -State Listen -ErrorAction SilentlyContinue
    if ($listening) {
        $frontendReady = $true
        break
    }
    Start-Sleep -Milliseconds 250
}

if (-not $NoBrowser -and $frontendReady) {
    Start-Process "http://localhost:$FrontendPort"
}
