# voice-system.ps1 — free Windows TTS replacement for the ElevenLabs voice step.
# Produces <name>_voice.mp3 and <name>_timestamps.json (ElevenLabs-shaped) next to the script,
# so render-synced.js works unchanged.
#
# Usage:
#   powershell -ExecutionPolicy Bypass -File voice-system.ps1 <script.txt> [voiceName] [rate]
#   voiceName: "Heami" (ko, default) | "David" (en male) | "Zira" (en female) | full SAPI name
#   rate: -10..10  (System.Speech speed, 0 = normal, default 1)

param(
  [Parameter(Mandatory=$true)][string]$ScriptPath,
  [string]$Voice = "Heami",
  [int]$Rate = 1
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Speech

$FFMPEG = "C:/Users/james/AppData/Local/Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-8.1.1-full_build/bin/ffmpeg.exe"

if (-not (Test-Path $ScriptPath)) { throw "Script not found: $ScriptPath" }
$text = Get-Content -Path $ScriptPath -Raw -Encoding UTF8

$base       = $ScriptPath -replace '_script\.txt$', ''
$wavPath    = "$base`_voice.wav"
$mp3Path    = "$base`_voice.mp3"
$tsPath     = "$base`_timestamps.json"

# ─── Synthesizer ───
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$match = $synth.GetInstalledVoices() | Where-Object { $_.VoiceInfo.Name -like "*$Voice*" } | Select-Object -First 1
if (-not $match) { throw "Voice '$Voice' not found. Installed: $((($synth.GetInstalledVoices()|%{$_.VoiceInfo.Name}) -join ', '))" }
$synth.SelectVoice($match.VoiceInfo.Name)
$synth.Rate = $Rate
Write-Host "Voice: $($match.VoiceInfo.Name) ($($match.VoiceInfo.Culture))  Rate: $Rate"

# Capture per-word timing via SpeakProgress (CharacterPosition + AudioPosition)
$events = New-Object System.Collections.ArrayList
$handler = {
  param($s, $e)
  [void]$events.Add([PSCustomObject]@{
    Pos     = $e.CharacterPosition
    Count   = $e.CharacterCount
    AudioMs = $e.AudioPosition.TotalSeconds
  })
}
$synth.add_SpeakProgress($handler)

$synth.SetOutputToWaveFile($wavPath)
$synth.Speak($text)
$synth.SetOutputToNull()
$synth.remove_SpeakProgress($handler)
Write-Host "WAV written: $wavPath  ($($events.Count) word events)"

# ─── Total duration via ffprobe sibling (ffmpeg dir) ───
$ffprobe = $FFMPEG -replace 'ffmpeg\.exe$', 'ffprobe.exe'
$total = [double](& $ffprobe -v quiet -show_entries format=duration -of csv=p=0 $wavPath)
if (-not $total -or $total -le 0) { $total = ($events | Measure-Object AudioMs -Maximum).Maximum + 1 }

# ─── Build per-character timestamps (ElevenLabs shape) by interpolating between word events ───
$len   = $text.Length
$chars = New-Object 'double[]' 0
$starts = New-Object 'System.Collections.Generic.List[double]'
$ends   = New-Object 'System.Collections.Generic.List[double]'
$charList = New-Object 'System.Collections.Generic.List[string]'

# sorted event points: (pos, audio); add sentinel end
$pts = @($events | Sort-Object Pos | ForEach-Object { ,@($_.Pos, $_.AudioMs) })
$pts += ,@($len, $total)
if ($pts[0][0] -gt 0) { $pts = ,@(0, 0.0) + $pts }

$startArr = New-Object 'double[]' $len
for ($k = 0; $k -lt $pts.Count - 1; $k++) {
  $p0 = [int]$pts[$k][0];   $t0 = [double]$pts[$k][1]
  $p1 = [int]$pts[$k+1][0]; $t1 = [double]$pts[$k+1][1]
  if ($p1 -le $p0) { continue }
  for ($i = $p0; $i -lt $p1 -and $i -lt $len; $i++) {
    $startArr[$i] = $t0 + ($t1 - $t0) * (($i - $p0) / [double]($p1 - $p0))
  }
}
for ($i = 0; $i -lt $len; $i++) {
  $charList.Add([string]$text[$i])
  $starts.Add([math]::Round($startArr[$i], 3))
  $endT = if ($i -lt $len - 1) { $startArr[$i + 1] } else { $total }
  $ends.Add([math]::Round($endT, 3))
}

$ts = [PSCustomObject]@{
  characters                    = $charList
  character_start_times_seconds = $starts
  character_end_times_seconds   = $ends
}
$ts | ConvertTo-Json -Compress -Depth 4 | Out-File -FilePath $tsPath -Encoding utf8
Write-Host "Timestamps: $tsPath"

# ─── WAV → MP3 ───  (redirect stderr at cmd level to dodge PS5.1 NativeCommandError wrapping)
& cmd /c "`"$FFMPEG`" -y -i `"$wavPath`" -codec:a libmp3lame -b:a 192k -ar 48000 `"$mp3Path`" 2>nul"
if (-not (Test-Path $mp3Path)) { throw "ffmpeg failed to produce $mp3Path" }
Remove-Item $wavPath -Force
Write-Host "MP3: $mp3Path  (total $([math]::Round($total,1))s)"
Write-Host "Now run:  node render-synced.js `"$ScriptPath`" <channel>"
