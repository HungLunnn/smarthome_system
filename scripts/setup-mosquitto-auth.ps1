<#
.SYNOPSIS
    Tạo tài khoản xác thực username/password cho Mosquitto trên Windows (Security 1.3).
.EXAMPLE
    .\scripts\setup-mosquitto-auth.ps1 -Username smarthome -Password "StrongPassword123"
#>
param(
    [string]$Username = "smarthome",
    [Parameter(Mandatory = $true)]
    [string]$Password,
    [string]$OutputDir = "$PSScriptRoot\..\mosquitto\local-auth"
)

$ErrorActionPreference = "Stop"

$candidates = @(
    (Get-Command mosquitto_passwd -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source),
    "C:\Program Files (x86)\mosquitto\mosquitto_passwd.exe",
    "C:\Program Files\mosquitto\mosquitto_passwd.exe"
) | Where-Object { $_ -and (Test-Path $_) }

if (-not $candidates -or $candidates.Count -eq 0) {
    Write-Error "Không tìm thấy mosquitto_passwd.exe. Hãy cài Eclipse Mosquitto hoặc dùng Docker Compose."
    exit 1
}

$mosquittoPasswd = $candidates[0]
$resolvedDir = (New-Item -ItemType Directory -Force -Path $OutputDir).FullName
$passwdFile = Join-Path $resolvedDir "passwd"
$confFile = Join-Path $resolvedDir "mosquitto.conf"

& $mosquittoPasswd -b -c $passwdFile $Username $Password
if ($LASTEXITCODE -ne 0) {
    Write-Error "Tạo file mật khẩu Mosquitto thất bại."
    exit 1
}

$confContent = @"
# Mosquitto config có xác thực username/password cho SmartHome IoT
listener 1883 0.0.0.0
allow_anonymous false
password_file $($passwdFile -replace '\\', '/')
"@
Set-Content -Path $confFile -Value $confContent -Encoding UTF8

Write-Host ""
Write-Host "Đã tạo xong cấu hình Mosquitto có bảo mật:" -ForegroundColor Green
Write-Host "  - Password file: $passwdFile"
Write-Host "  - Config file  : $confFile"
Write-Host ""
Write-Host "Bước tiếp theo:" -ForegroundColor Cyan
Write-Host "  1. Thêm vào smart-home-backed\.env:"
Write-Host "     MQTT_USERNAME=$Username"
Write-Host "     MQTT_PASSWORD=$Password"
Write-Host "  2. Dừng service mosquitto cũ (PowerShell Admin): Stop-Service mosquitto"
Write-Host "  3. Chạy Mosquitto với file cấu hình mới:"
Write-Host "     & `"$(Split-Path $mosquittoPasswd)\mosquitto.exe`" -v -c `"$confFile`""
Write-Host "  4. Chạy firmware_simulator.py với tài khoản vừa tạo:"
Write-Host "     python scripts\firmware_simulator.py --mode mqtt --broker localhost --port 1883 --username $Username --password $Password"
