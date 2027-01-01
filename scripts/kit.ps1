# Reader only. Film masters and production timecodes stay in .renders.
param([string]$SourceDirectory = '.renders')
$ErrorActionPreference = 'Stop'
Push-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
try {
    $names = @('sonnet-reader','sonnet-reader-en','sonnet-short','sonnet-short-en')
    $names += @($names | ForEach-Object { "$_-manuscript" })
    $payload = @($names | ForEach-Object { Join-Path $SourceDirectory "$_.html" })
    $payload += @('public/openai-a-sonnet-for-another-machine/assets/index.json','public/openai-a-sonnet-for-another-machine/press/OFL.txt')
    foreach ($file in $payload) {
        if ((Get-Item -LiteralPath $file).Length -le 0) { throw "Empty file $file" }
    }
    $archive = Join-Path $SourceDirectory 'sonnet-reading-kit.zip'
    Compress-Archive -LiteralPath $payload -DestinationPath $archive -CompressionLevel Fastest -Force
    $zip = [IO.Compression.ZipFile]::OpenRead((Resolve-Path -LiteralPath $archive).Path)
    try {
        if ($zip.Entries.Count -ne $payload.Count) { throw 'Missing entries' }
        foreach ($file in $payload) {
            $entry = $zip.GetEntry([IO.Path]::GetFileName($file))
            if ($entry.Length -ne (Get-Item -LiteralPath $file).Length) { throw "Check $file" }
        }
        Write-Output "$($zip.Entries.Count) files in $archive"
    } finally { $zip.Dispose() }
} finally { Pop-Location }
