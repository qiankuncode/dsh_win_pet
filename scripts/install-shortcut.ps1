[CmdletBinding()]
param(
    [switch]$Startup
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$launcher = Join-Path $root 'start-pet.vbs'
$icon = Join-Path $root 'packages\dsh-pet-win\assets\paw.ico'

if (-not (Test-Path -LiteralPath $launcher)) {
    throw "Launcher not found: $launcher"
}
if (-not (Test-Path -LiteralPath $icon)) {
    throw "Icon not found: $icon"
}

if ($Startup) {
    $folder = [Environment]::GetFolderPath('Startup')
} else {
    $folder = [Environment]::GetFolderPath('Desktop')
}

$linkPath = Join-Path $folder 'DSH Pet.lnk'
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($linkPath)
$shortcut.TargetPath = Join-Path $env:WINDIR 'System32\wscript.exe'
$shortcut.Arguments = '"' + $launcher + '"'
$shortcut.WorkingDirectory = $root
$shortcut.IconLocation = $icon + ',0'
$shortcut.Description = 'DSH Pet - DeepSeek Harness desktop companion'
$shortcut.Save()

Write-Output "Shortcut created: $linkPath"
if ($Startup) {
    Write-Output 'DSH Pet will start at sign-in.'
}
