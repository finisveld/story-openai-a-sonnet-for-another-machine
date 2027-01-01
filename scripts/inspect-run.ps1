# Inspect new prints while the local capture is active, or check existing prints once.
param(
    [int]$RecorderId = 0,
    [switch]$Complete
)
$ErrorActionPreference = 'Stop'
function Invoke-PrintInspection {
    param([string[]]$NodeArguments)
    & node @NodeArguments
    if ($LASTEXITCODE -ne 0) { throw "Review failed in $($NodeArguments[0])" }
}
function Get-PrintInventory {
    $paths = foreach ($edition in @($editions.zh, $editions.en)) {
        foreach ($chapter in $edition.parts) { $chapter.file }
        "$($edition.file)-film.mp4"
    }
    $paths += @('sonnet-short-film.mp4','sonnet-short-en-film.mp4')
    foreach ($name in $paths) {
        $path = Join-Path '.renders' $name
        if (Test-Path -LiteralPath $path -PathType Leaf) {
            $entry = Get-Item -LiteralPath $path
            "$name $($entry.Length) $($entry.LastWriteTimeUtc.Ticks)"
        }
    }
}
Push-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
try {
    $editions = (Get-Content -Raw -LiteralPath '.renders/preflight.json' | ConvertFrom-Json).editions
    $recorder = $null
    if ($RecorderId) {
        $recorder = Get-Process -Id $RecorderId
        if ($recorder.ProcessName -notin @('pwsh','powershell')) { throw 'Supply the record-editions PowerShell process ID.' }
        Write-Output "Following recorder $RecorderId since $($recorder.StartTime.ToString('s'))"
    }
    $previous = ''
    do {
        $inventory = (Get-PrintInventory) -join ','
        if ($inventory -ne $previous) {
            Write-Output "$(Get-Date -Format s) Checking changed prints"
            Invoke-PrintInspection -NodeArguments @('scripts/print-desk.mjs','--inspect')
            Invoke-PrintInspection -NodeArguments @('scripts/inspect-holds.mjs')
            $previous = $inventory
        }
        if (!$recorder -or $recorder.HasExited) { break }
    } while (!$recorder.WaitForExit(60000))

    # The last mux may have landed while the watcher was asleep. Always check
    # the same frozen edition again after a recorder exit, including a pause.
    if ($recorder -or $Complete) {
        Invoke-PrintInspection -NodeArguments @('scripts/print-desk.mjs','--inspect')
        Invoke-PrintInspection -NodeArguments @('scripts/inspect-holds.mjs')
        $desk = Get-Content -LiteralPath '.renders/screening-desk.json' -Raw | ConvertFrom-Json
        if ($Complete -or ($desk.rows[1].zh.review -and $desk.rows[1].en.review)) {
            Invoke-PrintInspection -NodeArguments @('scripts/print-desk.mjs','--complete')
            Invoke-PrintInspection -NodeArguments @('scripts/check-picture.mjs','zh')
            Invoke-PrintInspection -NodeArguments @('scripts/check-picture.mjs','en')
            Invoke-PrintInspection -NodeArguments @('scripts/check-passages.mjs','.renders','film')
            Write-Output 'Both assemblies checked. Review the pictures and listen to the flagged passages.'
        } else {
            Write-Output 'Recorder stopped with incomplete films. See the recorder log and screening desk.'
        }
    }
} finally {
    if ($recorder) { $recorder.Dispose() }
    Pop-Location
}
