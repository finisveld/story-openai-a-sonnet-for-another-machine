# Record the three priority chapters first. Keep all private renders local.
param(
    [ValidateRange(1, 12)][int]$Workers = 2,
    [switch]$ContinueAfterChineseOpening,
    [switch]$ContinueAfterOpenings
)
$ErrorActionPreference='Stop'
Push-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
try {
    $inputs = @('.web-film/editions/sonnet-reader.html','.web-film/editions/sonnet-reader-en.html','.web-film/editions/preflight.json','src/lib/score.mjs')
    $sourceHashes = (Get-FileHash -LiteralPath $inputs).Hash -join ','
    $steps = @(1,4,7,6,2,3,5,8,9,'join')
    $previous = @()
    if ($ContinueAfterChineseOpening) { $previous = @('zh') }
    if ($ContinueAfterOpenings) { $previous = @('zh','en') }
    foreach ($language in $previous) {
        $opening = ".renders/cut-$language-sonnet-reader-facing-pages"
        $record = Get-Content -Raw -LiteralPath "$opening.master.json" | ConvertFrom-Json
        $review = Get-Content -Raw -LiteralPath '.web-film/editions/preflight.json' | ConvertFrom-Json
        $first = $review.editions.$language.parts[0]
        $start = ($first.chapters | Where-Object id -EQ 'ident').start
        $height = if ($env:SONNET_PREVIEW -eq '1') { 1080 } else { 2160 }
        if (!(Test-Path -LiteralPath "$opening.mp4") -or $record.frames -ne $first.frames -or
            $record.height -ne $height -or $record.width -ne ($height * 16 / 9) -or
            $null -eq $start -or $record.identFrame -ne $start -or
            ($record.chapters.id -join ',') -notmatch '(^|,)report-title,ident,textbook(,|$)') {
            throw 'Finish the corresponding opening on this timeline first.'
        }
    }
    foreach ($step in $steps) {
        foreach ($language in 'zh','en') {
            if ($step -eq 1 -and $language -in $previous) { continue }
            if (Test-Path -LiteralPath '.renders/pause-after-chapter') {
                Write-Output 'Paused at the requested chapter boundary.'
                return
            }
            if (((Get-FileHash -LiteralPath $inputs).Hash -join ',') -ne $sourceHashes) {
                throw 'Reader or score changed during the production run.'
            }
            Write-Output "$(Get-Date -Format s) $language $step"
            node scripts/feature.mjs $language $step $Workers
            if ($LASTEXITCODE -ne 0) { throw "Stopped during $language $step. Check the previous error." }
        }
    }
    node scripts/screenings.mjs
    if ($LASTEXITCODE -ne 0) { throw 'Failed to refresh review links' }
} finally {
    Pop-Location
}
