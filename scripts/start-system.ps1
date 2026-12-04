param([switch]$Stop, [switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
$runtimeFolder = Join-Path $projectRoot '.runtime'
$stateFile = Join-Path $runtimeFolder 'servers.json'

function Test-OwnedProcess($entry) {
    if (-not $entry) { return $false }
    $process = Get-Process -Id $entry.id -ErrorAction SilentlyContinue
    return $process -and ($process.StartTime.ToUniversalTime().ToString('o') -eq $entry.started_utc)
}

function Get-ProcessRecord([int]$processId) {
    $process = Get-Process -Id $processId
    return @{ id = $processId; started_utc = $process.StartTime.ToUniversalTime().ToString('o') }
}

if ($Stop) {
    if (Test-Path -LiteralPath $stateFile) {
        $state = Get-Content -LiteralPath $stateFile -Raw | ConvertFrom-Json
        foreach ($entry in $state.processes) {
            if (Test-OwnedProcess $entry) { Stop-Process -Id $entry.id -Force }
        }
        Write-Output 'Stopped the servers started by this launcher.'
    } else { Write-Output 'No launcher-managed servers were found.' }
    return
}

if (Test-Path -LiteralPath $stateFile) {
    $previous = Get-Content -LiteralPath $stateFile -Raw | ConvertFrom-Json
    $alive = @($previous.processes | Where-Object { Test-OwnedProcess $_ })
    if ($alive.Count -gt 0) {
        Write-Output 'Launcher-managed processes already exist. Use -Stop before restarting.'
        Write-Output 'Frontend: http://127.0.0.1:5173/'
        return
    }
}

foreach ($servicePort in @(8000, 5173)) {
    if (Get-NetTCPConnection -State Listen -LocalPort $servicePort -ErrorAction SilentlyContinue) {
        throw "Port $servicePort is already in use. Stop its existing server terminal before using this launcher."
    }
}
$pythonExe = Join-Path $projectRoot 'backend\venv\Scripts\python.exe'
$backendFolder = Join-Path $projectRoot 'backend'
$frontendFolder = Join-Path $projectRoot 'frontend'
$viteScript = Join-Path $frontendFolder 'node_modules\vite\bin\vite.js'
if (-not (Test-Path -LiteralPath $pythonExe) -or -not (Test-Path -LiteralPath $viteScript)) {
    throw 'Dependencies are missing. Follow the first-time setup in README.md.'
}
$nodeExe = (Get-Command node.exe).Source
New-Item -ItemType Directory -Path $runtimeFolder -Force | Out-Null
$ownedProcesses = @()

function Wait-Ready([string]$url) {
    $deadline = (Get-Date).AddSeconds(25)
    while ((Get-Date) -lt $deadline) {
        try {
            $response = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2
            if ($response.StatusCode -eq 200) { return }
        } catch { }
        Start-Sleep -Milliseconds 250
    }
    throw "Server did not become ready: $url. Check .runtime logs."
}

try {
    $backendProcess = Start-Process -FilePath $pythonExe -ArgumentList @('-u', '-X', 'utf8', '-m', 'uvicorn', 'main:app', '--app-dir', ('"{0}"' -f $backendFolder), '--host', '127.0.0.1', '--port', '8000') -WorkingDirectory $projectRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $runtimeFolder 'backend.out') -RedirectStandardError (Join-Path $runtimeFolder 'backend.err') -PassThru
    $ownedProcesses += Get-ProcessRecord $backendProcess.Id
    Wait-Ready 'http://127.0.0.1:8000/'
    $backendListener = Get-NetTCPConnection -State Listen -LocalPort 8000 | Select-Object -First 1
    if ($backendListener.OwningProcess -ne $backendProcess.Id) { $ownedProcesses += Get-ProcessRecord $backendListener.OwningProcess }
    $api = Invoke-RestMethod -Uri 'http://127.0.0.1:8000/openapi.json'
    if (-not ($api.paths.PSObject.Properties.Name -contains '/transcribe')) { throw 'The live backend transcription route is missing.' }

    $frontendProcess = Start-Process -FilePath $nodeExe -ArgumentList @(('"{0}"' -f $viteScript), '--configLoader', 'runner', '--host', '127.0.0.1', '--port', '5173', '--strictPort') -WorkingDirectory $frontendFolder -WindowStyle Hidden -RedirectStandardOutput (Join-Path $runtimeFolder 'frontend.out') -RedirectStandardError (Join-Path $runtimeFolder 'frontend.err') -PassThru
    $ownedProcesses += Get-ProcessRecord $frontendProcess.Id
    Wait-Ready 'http://127.0.0.1:5173/'
    @{ project = $projectRoot; processes = $ownedProcesses; frontend = 'http://127.0.0.1:5173/'; backend = 'http://127.0.0.1:8000/' } | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $stateFile -Encoding UTF8
    Write-Output 'Backend is running: http://127.0.0.1:8000/'
    Write-Output 'Frontend is running: http://127.0.0.1:5173/'
    Write-Output 'Logs and process records are saved in .runtime. Use this script with -Stop to stop both servers.'
    if (-not $NoBrowser) { Start-Process 'http://127.0.0.1:5173/' }
} catch {
    foreach ($entry in $ownedProcesses) { if (Test-OwnedProcess $entry) { Stop-Process -Id $entry.id -Force } }
    throw
}
