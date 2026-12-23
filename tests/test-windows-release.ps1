param([Parameter(Mandatory)][string]$Zip)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$temp = New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) "nfs-release-test-$([guid]::NewGuid())")
$previous = $env:NFS_RELEASE_SMOKE
try {
    [IO.Compression.ZipFile]::ExtractToDirectory((Resolve-Path -LiteralPath $Zip).Path, $temp.FullName)
    $app = Join-Path $temp.FullName 'Unified-NFS-Revived-Launcher-win-x64'
    $resources = Join-Path $app 'resources\app'
    $tests = New-Item -ItemType Directory -Path (Join-Path $resources 'tests')
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'packaged-smoke.js') -Destination $tests.FullName
    $manifest = Join-Path $resources 'package.json'
    $package = Get-Content -LiteralPath $manifest -Raw | ConvertFrom-Json
    $package.main = 'tests/packaged-smoke.js'
    [IO.File]::WriteAllText($manifest, ($package | ConvertTo-Json -Depth 10))
    $env:NFS_RELEASE_SMOKE = $temp.FullName
    $stderr = Join-Path $temp.FullName 'stderr.log'
    $launcher = Start-Process -FilePath (Join-Path $app 'Unified NFS Revived Launcher.exe') -RedirectStandardError $stderr -PassThru
    if (-not $launcher.WaitForExit(60000)) {
        Stop-Process -Id $launcher.Id -ErrorAction SilentlyContinue
        throw 'Windows release smoke test timed out.'
    }
    if ($launcher.ExitCode -ne 0 -or -not (Test-Path -LiteralPath (Join-Path $temp.FullName 'passed'))) {
        Get-Content -LiteralPath $stderr
        throw "Windows release smoke test failed (exit $($launcher.ExitCode))."
    }
    Get-Content -LiteralPath (Join-Path $temp.FullName 'passed')
} finally {
    $env:NFS_RELEASE_SMOKE = $previous
    Remove-Item -LiteralPath $temp.FullName -Recurse -Force
}
