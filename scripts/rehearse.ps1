# Assemble two local release candidates, then read only the unpacked copies.
# Full films, private sources and production logs do not enter either archive.
param(
    [string]$SiteDirectory = 'dist',
    [ValidatePattern('^[a-z0-9][a-z0-9-]*$')][string]$RunName = (Get-Date -Format 'yyyyMMdd-HHmmss')
)
$ErrorActionPreference = 'Stop'

function Invoke-RehearsalStep {
    param([string[]]$Arguments)
    & node @Arguments
    if ($LASTEXITCODE) { throw "Failed $($Arguments[0])" }
}
function Get-Inventory {
    param([string]$Directory)
    $base = (Resolve-Path -LiteralPath $Directory).Path
    if ((Get-Item -Force -LiteralPath $base).Attributes -band [IO.FileAttributes]::ReparsePoint) {
        throw "Linked root $base"
    }
    foreach ($entry in Get-ChildItem -LiteralPath $base -Force -Recurse | Sort-Object FullName) {
        if ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "Unexpected link $($entry.Name)" }
        if (!$entry.PSIsContainer) {
            $relative = [IO.Path]::GetRelativePath($base,$entry.FullName).Replace('\','/')
            "$((Get-FileHash -LiteralPath $entry.FullName).Hash)  $relative"
        }
    }
}
Push-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
try {
    $site = (Resolve-Path -LiteralPath $SiteDirectory).Path
    $slug = 'openai-a-sonnet-for-another-machine'
    $inventory = @(Get-Inventory $site)
    if (!$inventory -or ($inventory | Where-Object { !$_.Substring(66).StartsWith("$slug/",[StringComparison]::Ordinal) })) {
        throw "Build one isolated story under $slug before rehearsing"
    }
    $base = (New-Item -ItemType Directory -Path ".checks/packages/$RunName").FullName
    $web = Join-Path $base 'site'
    $copies = Join-Path $base 'reader'
    $build = Join-Path $base 'build'
    $webZip = Join-Path $base 'sonnet-web.zip'
    $readerZip = Join-Path $base 'sonnet-reading-kit.zip'
    [IO.Compression.ZipFile]::CreateFromDirectory($site,$webZip,[IO.Compression.CompressionLevel]::Fastest,$false)
    [IO.Compression.ZipFile]::ExtractToDirectory($webZip,$web)
    if (Compare-Object $inventory @(Get-Inventory $web) -CaseSensitive) { throw 'Static archive differs from build' }
    Invoke-RehearsalStep @('scripts/check-plates.mjs',$web)
    Invoke-RehearsalStep @('scripts/portable.mjs',$web,$build)
    & ./scripts/kit.ps1 -SourceDirectory $build
    Copy-Item -LiteralPath (Join-Path $build 'sonnet-reading-kit.zip') -Destination $readerZip
    [IO.Compression.ZipFile]::ExtractToDirectory($readerZip,$copies)
    $readerFiles = @(Get-Inventory $copies)
    if ($readerFiles.Count -ne 10) { throw 'Unexpected reader contents' }
    foreach ($line in $readerFiles) {
        $name = $line.Substring(66)
        $source = switch ($name) {
            'index.json' { Join-Path $web "$slug/assets/index.json" }
            'OFL.txt' { Join-Path $web "$slug/press/OFL.txt" }
            default { Join-Path $build $name }
        }
        if ((Get-FileHash -LiteralPath $source).Hash -ne $line.Substring(0,64)) { throw "Changed reader entry $name" }
    }
    Invoke-RehearsalStep @('scripts/chapters.mjs',$copies)
    Invoke-RehearsalStep @('scripts/preflight.mjs',$web,$copies)
    Invoke-RehearsalStep @('tests/hosted-chapters.mjs',$web,$copies)
    if (Compare-Object $inventory @(Get-Inventory $site) -CaseSensitive) { throw 'Site changed during rehearsal' }
    $inventory | Set-Content -LiteralPath (Join-Path $base 'web-files.sha256') -Encoding utf8NoBOM
    $readerFiles | Set-Content -LiteralPath (Join-Path $base 'reader-files.sha256') -Encoding utf8NoBOM
    Get-FileHash -LiteralPath $webZip,$readerZip | ForEach-Object {
        "$($_.Hash)  $([IO.Path]::GetFileName($_.Path))"
    } | Set-Content -LiteralPath (Join-Path $base 'archives.sha256') -Encoding utf8NoBOM
    Write-Output "Local rehearsal passed in $base"
} finally { Pop-Location }
