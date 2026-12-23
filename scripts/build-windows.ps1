param(
    [string]$SourceRoot = (Split-Path -Parent $PSScriptRoot),
    [string]$OutputDirectory = 'releases'
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$electronVersion = '45.8.2'
$electronHash = '995589212d0daceb6e37e828dcc565765c343aba9bf2b7acbc4f912c8b1be3b3'
$name = 'Unified-NFS-Revived-Launcher-win-x64'
$SourceRoot = (Resolve-Path -LiteralPath $SourceRoot).Path
$output = New-Item -ItemType Directory -Force -Path $OutputDirectory
$temp = New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) "unified-nfs-release-$([guid]::NewGuid())")
try {
    $runtime = Join-Path $temp.FullName 'electron.zip'
    $stage = Join-Path $temp.FullName $name
    $url = "https://github.com/electron/electron/releases/download/v$electronVersion/electron-v$electronVersion-win32-x64.zip"
    & curl.exe -fLsS --retry 2 -o $runtime $url
    if ($LASTEXITCODE -ne 0) { throw 'Electron download failed.' }
    if ((Get-FileHash -LiteralPath $runtime -Algorithm SHA256).Hash -ne $electronHash) {
        throw 'Official Electron archive checksum did not match.'
    }
    [IO.Compression.ZipFile]::ExtractToDirectory($runtime, $stage)
    Rename-Item -LiteralPath (Join-Path $stage 'electron.exe') -NewName 'Unified NFS Revived Launcher.exe'
    $app = New-Item -ItemType Directory -Path (Join-Path $stage 'resources\app')
    foreach ($entry in @('src', 'config', 'package.json', 'LICENSE')) {
        Copy-Item -LiteralPath (Join-Path $SourceRoot $entry) -Destination $app.FullName -Recurse
    }
    $zip = Join-Path $temp.FullName "$name.zip"
    [IO.Compression.ZipFile]::CreateFromDirectory($stage, $zip, [IO.Compression.CompressionLevel]::Optimal, $true)
    $destination = Join-Path $output.FullName "$name.zip"
    Copy-Item -LiteralPath $zip -Destination $destination -Force
    Get-FileHash -LiteralPath $destination -Algorithm SHA256
} finally {
    Remove-Item -LiteralPath $temp.FullName -Recurse -Force
}
