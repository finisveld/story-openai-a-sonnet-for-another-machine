#Requires -Version 7.0
# Use the same two MOSS voices as Mathematics in 2026. Never retry an uncertain request.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string[]]$Plan,
    [string]$Speaker = (Join-Path $PSScriptRoot '../../../tools/moss/speak.ps1'),
    [ValidateRange(1,4)][int]$Workers = 2,
    [ValidateRange(1,3000)][int]$Limit = 3000,
    [switch]$Submit
)
$ErrorActionPreference = 'Stop'
$service = (Get-Item -LiteralPath $Speaker).FullName
$seen = [Collections.Generic.HashSet[string]]::new()
$tasks = foreach ($name in $Plan) {
    $file = Get-Item -LiteralPath $name
    $doc = Get-Content -Raw -Encoding utf8 -LiteralPath $file.FullName | ConvertFrom-Json
    if ($doc.language -notin 'zh','en') { throw "Invalid language in $name" }
    $dir = Join-Path $file.DirectoryName $doc.language
    foreach ($cue in $doc.scenes.cues) {
        if (!$cue.take -or $cue.take -cnotmatch '^[a-f0-9]{20}$') { throw "Invalid take in $name" }
        $stem = Join-Path $dir $cue.take
        if (!$seen.Add($stem)) { continue }
        $bytes = [IO.File]::ReadAllBytes("$stem.txt")
        $id = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($bytes)).Substring(0,20).ToLowerInvariant()
        if ($cue.take -cne $id -or $cue.spoken -cne [Text.Encoding]::UTF8.GetString($bytes)) {
            throw "Unexpected text at $stem.txt"
        }
        if (Test-Path -LiteralPath "$stem.wav") { continue }
        if (Test-Path -LiteralPath "$stem.request") {
            Write-Warning "Check the previous request for $($cue.key) before another submission"
            continue
        }
        [pscustomobject]@{ Stem = $stem; Language = $doc.language; Id = $cue.key; Count = $cue.spoken.Length }
    }
}
$batch = @($tasks | Select-Object -First $Limit)
$characters = [int]($batch | Measure-Object -Property Count -Sum).Sum
Write-Output "$($batch.Count) new takes, $characters characters"
if (!$Submit -or !$batch.Count) { return }
$state = [Hashtable]::Synchronized(@{ Stop = $false; Completed = 0 })
$batch | ForEach-Object -Parallel {
    $ErrorActionPreference = 'Stop'
    $job = $_
    $queue = $using:state
    if ($queue.Stop) { return }
    $path = $job.Stem
    $pause = Join-Path (Split-Path -Parent $path) 'pause'
    if (Test-Path -LiteralPath $pause) { $queue.Stop = $true; return }
    $flag = "$path.request"
    try {
        New-Item -Path $flag -ItemType File -Value "$($job.Id) $([datetime]::UtcNow.ToString('o'))" -ErrorAction Stop | Out-Null
        & $using:service -Language $job.Language -InputFile "$path.txt" -OutputFile "$path.wav" | Out-Null
        Remove-Item -LiteralPath $flag
        [Threading.Monitor]::Enter($queue.SyncRoot)
        try { $n = ++$queue.Completed } finally { [Threading.Monitor]::Exit($queue.SyncRoot) }
        if ($n -le 3 -or ($n % 25) -eq 0) { Write-Output "$n $($job.Id) $([datetime]::UtcNow.ToString('T')) UTC" }
    } catch {
        $queue.Stop = $true
        $errorText = $_.Exception.Message
        if ($errorText -notmatch '^MOSS returned HTTP \d+ for (en|zh) \([\w -]+\)\.$') {
            $errorText = $_.Exception.GetType().Name
        }
        Add-Content -LiteralPath $flag -Value " $errorText"
        Write-Warning "$($job.Id) $errorText"
    }
} -ThrottleLimit $Workers
Write-Output "Saved $($state.Completed) new WAVs."
if ($state.Stop) { throw 'Batch stopped. Inspect the affected request before resubmitting.' }
