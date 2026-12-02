<#
.SYNOPSIS
    Khoi dong nhanh SmartHome (Backend Spring Boot + Frontend Expo) voi dung IP LAN that (bo qua Radmin VPN / card ao).

.EXAMPLE
    .\scripts\start-dev.ps1
    .\scripts\start-dev.ps1 -WithSimulator
    .\scripts\start-dev.ps1 -Tunnel
    .\scripts\start-dev.ps1 -NoBackend -ClearCache
#>
param(
    [switch]$WithSimulator,
    [switch]$Tunnel,
    [switch]$NoBackend,
    [switch]$ClearCache,
    [int]$BackendPort = 8090,
    [int]$ExpoPort = 8081
)

$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $PSScriptRoot
$BackendDir = Join-Path $RootDir "smart-home-backed"
$FrontendDir = Join-Path $RootDir "Smarthome-app"

function Get-RealLanIp {
    # Uu tien card mang that dang co Default Gateway (Wi-Fi / Ethernet), bo qua VPN va card ao
    $excludePattern = "Radmin|Loopback|vEthernet|Hyper-V|VMware|VirtualBox|WSL|Tailscale|ZeroTier|Bluetooth|Hamachi|TAP|TUN"

    $candidates = Get-NetIPConfiguration -ErrorAction SilentlyContinue |
        Where-Object {
            $_.IPv4DefaultGateway -ne $null -and
            $_.InterfaceAlias -notmatch $excludePattern -and
            $_.IPv4Address -ne $null
        } |
        ForEach-Object { $_.IPv4Address.IPAddress } |
        Where-Object { $_ -notlike "127.*" -and $_ -notlike "169.254.*" }

    if ($candidates) {
        return ($candidates | Select-Object -First 1)
    }

    # Fallback: lay IPv4 dau tien khong phai card ao
    $fallback = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
        Where-Object {
            $_.InterfaceAlias -notmatch $excludePattern -and
            $_.IPAddress -notlike "127.*" -and
            $_.IPAddress -notlike "169.254.*"
        } |
        Select-Object -First 1 -ExpandProperty IPAddress

    if ($fallback) {
        return $fallback
    }

    return "127.0.0.1"
}

function Test-PortListening([int]$Port) {
    $match = netstat -ano | Select-String ":$Port\s+.*LISTENING"
    return $null -ne $match
}

$LanIp = Get-RealLanIp

Write-Host ""
Write-Host "======================================================" -ForegroundColor Cyan
Write-Host "  SMARTHOME IOT - DEV LAUNCHER" -ForegroundColor Cyan
Write-Host "======================================================" -ForegroundColor Cyan
Write-Host "  IP LAN phat hien : $LanIp" -ForegroundColor Green
Write-Host "  Backend URL (App): http://${LanIp}:${BackendPort}" -ForegroundColor Yellow
Write-Host "  Expo Go URL      : exp://${LanIp}:${ExpoPort}" -ForegroundColor Yellow
Write-Host "  Web URL          : http://localhost:${ExpoPort}" -ForegroundColor Yellow
Write-Host "======================================================" -ForegroundColor Cyan
Write-Host ""

# 1. Khoi dong Backend (cua so moi)
if (-not $NoBackend) {
    if (Test-PortListening $BackendPort) {
        Write-Host "[Backend] Cong $BackendPort dang chay san, bo qua khoi dong lai." -ForegroundColor DarkYellow
    } else {
        Write-Host "[Backend] Dang khoi dong Spring Boot tren cong $BackendPort..." -ForegroundColor Cyan
        $backendCmd = "Set-Location '$BackendDir'; .\mvnw.cmd spring-boot:run"
        Start-Process powershell -ArgumentList "-NoExit", "-Command", $backendCmd
    }
}

# 2. Tuy chon khoi dong ESP32 MQTT Simulator (cua so moi, tranh chay trung)
if ($WithSimulator) {
    $existingSim = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
        Where-Object { $_.CommandLine -like "*firmware_simulator.py*" -and $_.Name -like "python*" }
    if ($existingSim) {
        Write-Host "[Simulator] firmware_simulator.py dang chay san (PID: $(($existingSim | Select-Object -First 1).ProcessId)), bo qua tranh xung dot MQTT client_id." -ForegroundColor DarkYellow
    } else {
        Write-Host "[Simulator] Dang khoi dong firmware_simulator.py (MQTT localhost:1883)..." -ForegroundColor Cyan
        $simCmd = "Set-Location '$BackendDir'; python scripts\firmware_simulator.py --mode mqtt --broker localhost --port 1883"
        Start-Process powershell -ArgumentList "-NoExit", "-Command", $simCmd
    }
}

# 3. Khoi dong Frontend Expo tai cua so hien tai (hien QR code ro rang)
Write-Host "[Frontend] Dang khoi dong Expo Metro tren cong $ExpoPort..." -ForegroundColor Cyan
Write-Host "  -> Tren dien thoai: mo tab Cai dat -> nhap http://${LanIp}:${BackendPort}" -ForegroundColor Gray
Write-Host ""

Set-Location $FrontendDir
$env:REACT_NATIVE_PACKAGER_HOSTNAME = $LanIp

$expoArgs = @("expo", "start", "--web", "--port", "$ExpoPort")
if ($Tunnel) {
    $expoArgs += "--tunnel"
} else {
    $expoArgs += "--lan"
}
if ($ClearCache) {
    $expoArgs += "-c"
}

& npx @expoArgs
