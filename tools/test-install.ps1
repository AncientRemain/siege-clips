# Tests the built installer without touching the real install: installs into a temp folder (twice),
# updates it the way the app updates itself, checks a failed update keeps the old version, then
# uninstalls it. Run after `npm run installer`: npm run test:installer
param([string]$Setup)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
if (-not $Setup) { $Setup = (Get-ChildItem (Join-Path $root 'dist') -Filter 'Siege-Clips-Setup-*.exe' | Sort-Object LastWriteTime | Select-Object -Last 1).FullName }
if (-not $Setup) { 'No installer in dist\. Run npm run installer first.'; exit 1 }
"Testing $(Split-Path $Setup -Leaf)"
$base = Join-Path ([IO.Path]::GetTempPath()) 'siege-clips-install-test'
$dir = Join-Path $base 'Siege Clips'
$links = "$dir-shortcuts"
$fails = 0
function Check([string]$what, [bool]$ok) { if ($ok) { "PASS $what" } else { "FAIL $what"; $script:fails++ } }

Remove-Item -Recurse -Force $base -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force $base | Out-Null

# State that a test install must not touch.
$settings = Join-Path $env:APPDATA 'Siege Clips\settings.json'
$settingsHash = if (Test-Path $settings) { (Get-FileHash $settings).Hash } else { 'none' }
$runBefore = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' | Out-String)
$userApp = @(Get-Process -Name 'Siege Clips' -ErrorAction SilentlyContinue | ForEach-Object Id)

# 1. A folder with other files in it is refused.
$other = Join-Path $base 'other'
New-Item -ItemType Directory -Force $other | Out-Null
Set-Content (Join-Path $other 'keep.txt') 'keep'
$p = Start-Process -FilePath $Setup -ArgumentList @('--test-dir', "`"$other`"", '--quiet', '--log', "`"$base\refused.log`"") -Wait -PassThru
Check 'a folder with other files is refused' ($p.ExitCode -eq 1 -and (Get-Content "$base\refused.log" -Raw) -match 'already has other files' -and (Test-Path (Join-Path $other 'keep.txt')))

# 2. Install, then install again over it (an update).
foreach ($round in 1, 2) {
  $sw = [Diagnostics.Stopwatch]::StartNew()
  $p = Start-Process -FilePath $Setup -ArgumentList @('--test-dir', "`"$dir`"", '--quiet', '--log', "`"$base\install$round.log`"") -Wait -PassThru
  Check "install $round exits 0 ($([int]$sw.Elapsed.TotalSeconds) s)" ($p.ExitCode -eq 0)
  Get-Content "$base\install$round.log" | Select-Object -Last 2 | ForEach-Object { "     $_" }
}

# 3. Files: the same as the packed app, plus the record for the uninstaller.
$src = (Resolve-Path (Join-Path $root 'dist\app\win-unpacked')).Path
$a = Get-ChildItem $src -Recurse -File | ForEach-Object { $_.FullName.Substring($src.Length) + '|' + $_.Length } | Sort-Object
$b = Get-ChildItem $dir -Recurse -File | Where-Object Name -ne 'uninstall.ini' | ForEach-Object { $_.FullName.Substring($dir.Length) + '|' + $_.Length } | Sort-Object
Check "all $($a.Count) files installed with the right sizes" ($null -eq (Compare-Object $a $b))
Check 'siege-dock.exe is the new helper' ((Get-FileHash "$dir\resources\app.asar.unpacked\native\siege-dock.exe").Hash -eq (Get-FileHash (Join-Path $root 'native\siege-dock.exe')).Hash)
Check 'ffmpeg and the stats.cc launcher are in' ((Test-Path "$dir\resources\ffmpeg\ffmpeg.exe") -and (Test-Path "$dir\resources\stats.cc without ads.exe"))
$ini = Get-Content "$dir\uninstall.ini"
Check 'uninstall.ini lists 3 shortcuts and the test key' (($ini | Where-Object { $_ -like 'shortcut=*' }).Count -eq 3 -and ($ini -contains 'regkey=SiegeClips-Test'))

# 4. Shortcuts, with the app ID Siege Clips' notifications use.
$shell = New-Object -ComObject Shell.Application
function LinkInfo([string]$lnk) {
  $f = $shell.NameSpace((Split-Path $lnk)).ParseName((Split-Path $lnk -Leaf))
  $w = (New-Object -ComObject WScript.Shell).CreateShortcut($lnk)
  [pscustomobject]@{ Target = $w.TargetPath; Id = $f.ExtendedProperty('System.AppUserModel.ID') }
}
$m = LinkInfo "$links\Programs\Siege Clips.lnk"
Check "Start menu shortcut -> Siege Clips.exe, app ID '$($m.Id)'" ($m.Target -eq "$dir\Siege Clips.exe" -and $m.Id -eq 'Siege Clips')
$d = LinkInfo "$links\DesktopDirectory\Siege Clips.lnk"
Check 'desktop shortcut' ($d.Target -eq "$dir\Siege Clips.exe" -and $d.Id -eq 'Siege Clips')
$l = LinkInfo "$links\Programs\stats.cc without ads.lnk"
Check 'stats.cc without ads shortcut' ($l.Target -eq "$dir\resources\stats.cc without ads.exe")

# 4b. How the app updates itself: waits for the old app, swaps folders, would start it again.
$waiter = Start-Process -FilePath powershell.exe -ArgumentList @('-NoProfile', '-Command', 'Start-Sleep -Seconds 3') -WindowStyle Hidden -PassThru
$sw = [Diagnostics.Stopwatch]::StartNew()
$p = Start-Process -FilePath $Setup -ArgumentList @('--test-dir', "`"$dir`"", '--quiet', '--update', '--wait-pid', $waiter.Id, '--relaunch', '--log', "`"$base\update.log`"") -Wait -PassThru
$ulog = Get-Content "$base\update.log" -Raw
Check "self-update exits 0 after the old app closed ($([math]::Round($sw.Elapsed.TotalSeconds, 1)) s)" ($p.ExitCode -eq 0 -and $sw.Elapsed.TotalSeconds -ge 2.5)
Check 'it would start Siege Clips again in the tray' ($ulog -match [regex]::Escape("would start: $dir\Siege Clips.exe --hidden"))
Check 'no .new or .old folder left' (-not (Test-Path "$dir.new") -and -not (Test-Path "$dir.old"))
Check 'desktop shortcut kept' (Test-Path "$links\DesktopDirectory\Siege Clips.lnk")

# 4c. A desktop shortcut the user deleted stays deleted after an update.
Remove-Item "$links\DesktopDirectory\Siege Clips.lnk"
$p = Start-Process -FilePath $Setup -ArgumentList @('--test-dir', "`"$dir`"", '--quiet', '--update', '--log', "`"$base\update2.log`"") -Wait -PassThru
Check 'update keeps the desktop shortcut deleted' ($p.ExitCode -eq 0 -and -not (Test-Path "$links\DesktopDirectory\Siege Clips.lnk") -and ((Get-Content "$dir\uninstall.ini") | Where-Object { $_ -like 'shortcut=*' }).Count -eq 2)

# 4d. An update that cannot swap the folders (a file held open) fails and leaves the old version working.
$lock = [IO.File]::Open("$dir\version", 'Open', 'Read', 'None')
try {
  $before = (Get-Item "$dir\Siege Clips.exe").LastWriteTimeUtc
  $p = Start-Process -FilePath $Setup -ArgumentList @('--test-dir', "`"$dir`"", '--quiet', '--update', '--log', "`"$base\update3.log`"") -Wait -PassThru
} finally { $lock.Close() }
$flog = Get-Content "$base\update3.log" -Raw
Check 'a blocked update fails with a reason' ($p.ExitCode -eq 1 -and $flog -match 'in use')
Check 'the old version is still there and complete' ((Test-Path "$dir\Siege Clips.exe") -and (Test-Path "$dir\resources\app.asar") -and -not (Test-Path "$dir.new") -and -not (Test-Path "$dir.old"))

# 5. Installed-apps entry.
$k = Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\SiegeClips-Test' -ErrorAction SilentlyContinue
Check "installed-apps entry: $($k.DisplayName) $($k.DisplayVersion), $([int]($k.EstimatedSize / 1024)) MB" ($k -and $k.InstallLocation -eq $dir -and $k.UninstallString -eq "`"$dir\Uninstall Siege Clips.exe`"")

# 6. Nothing else touched.
Check 'settings.json unchanged' ($settingsHash -eq $(if (Test-Path $settings) { (Get-FileHash $settings).Hash } else { 'none' }))
Check 'start-with-Windows entries unchanged' ($runBefore -eq (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' | Out-String))
$still = @($userApp | Where-Object { Get-Process -Id $_ -ErrorAction SilentlyContinue })
Check "your running Siege Clips left alone ($($still.Count) of $($userApp.Count) processes)" ($still.Count -eq $userApp.Count)

# 7. Uninstall.
$un = "$dir\Uninstall Siege Clips.exe"
$p = Start-Process -FilePath $un -ArgumentList @('--quiet', '--log', "`"$base\uninstall.log`"") -Wait -PassThru
Check 'uninstaller hands over and exits 0' ($p.ExitCode -eq 0)
$sw = [Diagnostics.Stopwatch]::StartNew()
while ($sw.Elapsed.TotalSeconds -lt 90 -and -not ((Test-Path "$base\uninstall.log") -and (Get-Content "$base\uninstall.log" -Raw) -match '(removed|FAILED)')) { Start-Sleep -Milliseconds 250 }
$log = if (Test-Path "$base\uninstall.log") { Get-Content "$base\uninstall.log" } else { @() }
Check "uninstall finished ($([math]::Round($sw.Elapsed.TotalSeconds, 1)) s)" (($log -join "`n") -match 'removed ')
$log | ForEach-Object { "     $_" }
Check 'install folder removed' (-not (Test-Path $dir))
Check 'shortcuts removed' (-not (Test-Path $links))
Check 'installed-apps entry removed' (-not (Test-Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\SiegeClips-Test'))
Start-Sleep -Seconds 4
$left = @(Get-ChildItem ([IO.Path]::GetTempPath()) -Filter 'Uninstall Siege Clips *.exe' -ErrorAction SilentlyContinue)
Check "uninstaller's temp copy deleted itself ($($left.Count) left)" ($left.Count -eq 0)
Check 'settings.json still unchanged' ($settingsHash -eq $(if (Test-Path $settings) { (Get-FileHash $settings).Hash } else { 'none' }))
$still = @($userApp | Where-Object { Get-Process -Id $_ -ErrorAction SilentlyContinue })
Check 'your running Siege Clips still running' ($still.Count -eq $userApp.Count)

Remove-Item -Recurse -Force $base -ErrorAction SilentlyContinue
if ($fails) { "$fails FAILED"; exit 1 } else { 'ALL PASSED' }
