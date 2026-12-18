# Salami Client - Helfer fuer das Modul "Musik" (Quelle "Laeuft auf dem PC").
# Liest ueber die Mediensteuerung von Windows, was gerade laeuft, und schickt Pause/Weiter/Naechster/Zurueck.
# Spricht nur mit Windows selbst - kein Netz, keine Dateien. Das Spiel schreibt ein Wort pro Zeile
# (poll, toggle, next, prev, quit) und liest eine Zeile Antwort.
# Nur ASCII: Windows PowerShell liest Dateien ohne BOM nicht als UTF-8.
$ErrorActionPreference = 'Stop'

# Medientasten als Rueckfall, wenn Windows keine Mediensitzung herausgibt
$keys = $null
try {
	$keys = Add-Type -Name SalamiMediaKeys -Namespace Salami -PassThru -MemberDefinition '[DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, System.UIntPtr extra);'
} catch {}
function Send-MediaKey([byte]$vk) {
	if ($keys) {
		$keys::keybd_event($vk, 0, 1, [System.UIntPtr]::Zero)
		$keys::keybd_event($vk, 0, 3, [System.UIntPtr]::Zero)
	}
}
function ConvertTo-Base64([string]$text) {
	if ($null -eq $text) { $text = '' }
	[Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($text))
}

$manager = $null
$asTask = $null
$propertiesType = $null
function Wait-Operation($operation, [Type]$resultType) {
	$task = $asTask.MakeGenericMethod($resultType).Invoke($null, @($operation))
	if (-not $task.Wait(3000)) { throw 'timeout' }
	$task.Result
}
try {
	Add-Type -AssemblyName System.Runtime.WindowsRuntime
	$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
		$_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
	})[0]
	$managerType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
	$propertiesType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType = WindowsRuntime]
	$manager = Wait-Operation ($managerType::RequestAsync()) $managerType
} catch {
	$manager = $null
}

[Console]::Out.WriteLine('READY')
[Console]::Out.Flush()
while ($true) {
	$line = [Console]::In.ReadLine()
	if ($null -eq $line -or $line -eq 'quit') { break }
	$answer = 'X'
	try {
		$session = $null
		if ($manager) { $session = $manager.GetCurrentSession() }
		if ($line -eq 'toggle') {
			if ($session) { [void](Wait-Operation ($session.TryTogglePlayPauseAsync()) ([bool])) } else { Send-MediaKey 0xB3 }
		} elseif ($line -eq 'next') {
			if ($session) { [void](Wait-Operation ($session.TrySkipNextAsync()) ([bool])) } else { Send-MediaKey 0xB0 }
		} elseif ($line -eq 'prev') {
			if ($session) { [void](Wait-Operation ($session.TrySkipPreviousAsync()) ([bool])) } else { Send-MediaKey 0xB1 }
		}
		if ($manager) {
			if ($session) {
				$media = Wait-Operation ($session.TryGetMediaPropertiesAsync()) $propertiesType
				$status = [int]$session.GetPlaybackInfo().PlaybackStatus
				$timeline = $session.GetTimelineProperties()
				$position = [long]$timeline.Position.TotalMilliseconds
				$length = [long]$timeline.EndTime.TotalMilliseconds
				$age = [long]([DateTimeOffset]::Now - $timeline.LastUpdatedTime).TotalMilliseconds
				if ($age -lt 0 -or $age -gt 86400000) { $age = 0 }
				$answer = 'S' + "`t" + $status + "`t" + (ConvertTo-Base64 $media.Title) + "`t" + (ConvertTo-Base64 $media.Artist) + "`t" + $position + "`t" + $length + "`t" + $age + "`t" + (ConvertTo-Base64 $session.SourceAppUserModelId)
			} else {
				$answer = 'N'
			}
		}
	} catch {
		$answer = 'E'
	}
	[Console]::Out.WriteLine($answer)
	[Console]::Out.Flush()
}
