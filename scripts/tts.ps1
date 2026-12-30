param(
  [Parameter(Mandatory = $true)][string]$TextB64,
  [string]$Voice = "Microsoft David Desktop",
  [int]$Rate = 1,
  [int]$Volume = 100
)

Add-Type -AssemblyName System.Speech
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer

# Pick the configured voice if it is installed, otherwise keep the system default.
try {
  $installed = $synth.GetInstalledVoices() | ForEach-Object { $_.VoiceInfo.Name }
  if ($Voice -and ($installed -contains $Voice)) { $synth.SelectVoice($Voice) }
} catch { }

$synth.Rate = [Math]::Max(-10, [Math]::Min(10, $Rate))
$synth.Volume = [Math]::Max(0, [Math]::Min(100, $Volume))

$text = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($TextB64))
$synth.Speak($text)
$synth.Dispose()
