/**
 * The PowerShell side of the desktop adapter. It reads one JSON request from $env:FRIDAY_REQ
 * (base64), acts through UI Automation, and prints one JSON line.
 */
export const UIA_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms
Add-Type -Namespace Friday -Name Native -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
[DllImport("user32.dll")] public static extern void mouse_event(int f, int x, int y, int d, int e);
'@
$req = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($env:FRIDAY_REQ)) | ConvertFrom-Json
$AE = [System.Windows.Automation.AutomationElement]
$CT = [System.Windows.Automation.ControlType]
$TS = [System.Windows.Automation.TreeScope]

function Out($o) { $o | ConvertTo-Json -Depth 5 -Compress; exit 0 }
function Fail($m) { @{ error = $m } | ConvertTo-Json -Compress; exit 0 }

function Windows {
  $root = $AE::RootElement
  $cond = New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, $CT::Window)
  $list = @()
  foreach ($w in $root.FindAll($TS::Children, $cond)) {
    $name = $w.Current.Name
    if (-not $name) { continue }
    $proc = ''
    try { $proc = (Get-Process -Id $w.Current.ProcessId).ProcessName } catch {}
    $list += [pscustomobject]@{ id = [string]$w.Current.NativeWindowHandle; title = $name; app = $proc; el = $w }
  }
  return $list
}

function FindWindow($q) {
  $all = Windows
  $hit = $all | Where-Object { $_.id -eq $q } | Select-Object -First 1
  if (-not $hit) { $hit = $all | Where-Object { $_.title -eq $q } | Select-Object -First 1 }
  if (-not $hit) { $hit = $all | Where-Object { $_.title -like "*$q*" -or $_.app -like "*$q*" } | Select-Object -First 1 }
  if (-not $hit) { Fail "No open window matches '$q'" }
  return $hit
}

$kinds = @('Button','Edit','Document','MenuItem','ListItem','TreeItem','Hyperlink','CheckBox','RadioButton','TabItem','ComboBox','SplitButton','DataItem','Text')
function Controls($w) {
  $out = New-Object System.Collections.ArrayList
  foreach ($el in $w.el.FindAll($TS::Descendants, [System.Windows.Automation.Condition]::TrueCondition)) {
    if ($out.Count -ge 150) { break }
    try {
      $c = $el.Current
      if ($c.IsOffscreen) { continue }
      $kind = $c.ControlType.ProgrammaticName -replace '^ControlType\.', ''
      if ($kinds -notcontains $kind) { continue }
      if (-not $c.Name -and $kind -ne 'Edit' -and $kind -ne 'Document') { continue }
      if ($kind -eq 'Text' -and $c.Name.Length -lt 2) { continue }
      [void]$out.Add([pscustomobject]@{ index = $out.Count; type = $kind; name = ($c.Name -replace '\s+', ' ').Trim(); el = $el })
    } catch {}
  }
  return $out
}

function Pick($w, $t) {
  $all = Controls $w
  if ($null -ne $t.index) { $hit = $all | Where-Object { $_.index -eq [int]$t.index } | Select-Object -First 1 }
  elseif ($t.name) {
    $hit = $all | Where-Object { $_.name -eq $t.name -and $_.type -ne 'Text' } | Select-Object -First 1
    if (-not $hit) { $hit = $all | Where-Object { $_.name -like "*$($t.name)*" } | Select-Object -First 1 }
  }
  if (-not $hit) { Fail "No control matches $($t | ConvertTo-Json -Compress) in '$($w.title)'" }
  return $hit
}

function Focus($w) {
  $h = [IntPtr][long]$w.id
  [Friday.Native]::ShowWindow($h, 9) | Out-Null
  [Friday.Native]::SetForegroundWindow($h) | Out-Null
  Start-Sleep -Milliseconds 200
}

function Escape-Keys($s) { return ($s -replace '([+^%~(){}\[\]])', '{$1}') }

switch ($req.op) {
  'windows' { Out @(Windows | ForEach-Object { @{ id = $_.id; title = $_.title; app = $_.app } }) }
  'open' {
    Start-Process -FilePath $req.target
    Start-Sleep -Milliseconds 1500
    Out @{ ok = $true }
  }
  'inspect' {
    $w = FindWindow $req.window
    $controls = @(Controls $w | ForEach-Object { @{ index = $_.index; type = $_.type; name = $_.name } })
    Out @{ window = @{ id = $w.id; title = $w.title; app = $w.app }; controls = $controls }
  }
  'click' {
    $w = FindWindow $req.window
    Focus $w
    $c = Pick $w $req.control
    $el = $c.el
    $p = $null
    if ($el.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$p)) { $p.Invoke() }
    elseif ($el.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$p)) { $p.Select() }
    elseif ($el.TryGetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern, [ref]$p)) { $p.Toggle() }
    elseif ($el.TryGetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern, [ref]$p)) { $p.Expand() }
    else {
      $r = $el.Current.BoundingRectangle
      [Friday.Native]::SetCursorPos([int]($r.X + $r.Width / 2), [int]($r.Y + $r.Height / 2)) | Out-Null
      [Friday.Native]::mouse_event(2, 0, 0, 0, 0); [Friday.Native]::mouse_event(4, 0, 0, 0, 0)
    }
    Start-Sleep -Milliseconds 400
    Out @{ ok = $true; clicked = $c.name }
  }
  'type' {
    $w = FindWindow $req.window
    Focus $w
    if ($req.control) {
      $c = Pick $w $req.control
      $p = $null
      if ($c.el.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$p) -and -not $p.Current.IsReadOnly) {
        $p.SetValue([string]$req.text)
        Out @{ ok = $true }
      }
      try { $c.el.SetFocus() } catch {}
    }
    [System.Windows.Forms.SendKeys]::SendWait((Escape-Keys ([string]$req.text)))
    Out @{ ok = $true }
  }
  'keys' {
    $w = FindWindow $req.window
    Focus $w
    [System.Windows.Forms.SendKeys]::SendWait([string]$req.keys)
    Out @{ ok = $true }
  }
  'speak' {
    Add-Type -AssemblyName System.Speech
    $s = New-Object System.Speech.Synthesis.SpeechSynthesizer
    $voice = $s.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.TwoLetterISOLanguageName -eq $req.lang } | Select-Object -First 1
    if (-not $voice) { Fail "No $($req.lang) voice is installed on Windows. Add one in Settings, Time and language, Speech." }
    $s.SelectVoice($voice.VoiceInfo.Name)
    $s.SetOutputToWaveFile($req.out)
    $s.Speak([string]$req.text)
    $s.Dispose()
    Out @{ ok = $true; voice = $voice.VoiceInfo.Name }
  }
  default { Fail "Unknown op $($req.op)" }
}
`;
