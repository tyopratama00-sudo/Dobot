<#
    Pasang shortcut "Glambot Booth" di Desktop user ini, mengarah ke start.bat
    di clone tempat skrip ini berada. Jalankan sekali per mesin (dan ulang kalau
    clone dipindah); shortcut lama dengan nama yang sama ditimpa.

        powershell -ExecutionPolicy Bypass -File tools\install-shortcut.ps1
#>

$ErrorActionPreference = 'Stop'

$Root     = Split-Path -Parent $PSScriptRoot
$Target   = Join-Path $Root 'start.bat'
$Desktop  = [Environment]::GetFolderPath('Desktop')
$LinkPath = Join-Path $Desktop 'Glambot Booth.lnk'

if (-not (Test-Path $Target)) {
    throw "start.bat tidak ditemukan di $Root"
}

$shell = New-Object -ComObject WScript.Shell
$link = $shell.CreateShortcut($LinkPath)
$link.TargetPath       = $Target
$link.WorkingDirectory = $Root
$link.Description      = 'Nyalakan Glambot Photo Booth'
$link.Save()

Write-Host "Shortcut dibuat: $LinkPath -> $Target" -ForegroundColor Green
