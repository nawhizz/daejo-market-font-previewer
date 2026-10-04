# Exercise the production NSIS hooks with a tiny isolated installer. No production
# application, shortcuts, registry keys or databases are installed or removed.
$ErrorActionPreference = 'Stop'
$repoDirectory = (Get-Location).Path
$testId = [guid]::NewGuid().ToString()
$testDirectory = [IO.Path]::GetFullPath((Join-Path $repoDirectory ".tools/installer-smoke-$testId"))
$registryKey = "Software\MarketFontLabInstallerSmoke-$testId"
$compiler = Join-Path $env:LOCALAPPDATA 'tauri/NSIS/Bin/makensis.exe'
if (-not (Test-Path -LiteralPath $compiler)) { throw 'Build the native installer once to provision NSIS.' }
New-Item -ItemType Directory -Path $testDirectory | Out-Null
$fixture = Join-Path $testDirectory 'fixture.exe'
Set-Content -LiteralPath $fixture -Value 'isolated installer fixture'
$hook = Join-Path $repoDirectory 'src-tauri/windows/hooks.nsh'
$legacyHook = Join-Path $repoDirectory 'tests/fixtures/nsis/hooks-0.1.7.nsh'
$output = Join-Path $testDirectory 'fixture-installer.exe'
$legacyOutput = Join-Path $testDirectory 'legacy-installer.exe'
$script = Join-Path $testDirectory 'installer.nsi'
$dataDirectory = [IO.Path]::GetFullPath((Join-Path $env:APPDATA "com.marketfontlab.installer-smoke-$testId"))
New-Item -ItemType Directory -Path $dataDirectory | Out-Null
Set-Content -LiteralPath (Join-Path $dataDirectory 'database-marker.sqlite') -Value 'preserve this data'

$template = @'
Unicode true
!include LogicLib.nsh
!include FileFunc.nsh
; Match Tauri's ordering: hooks are included before product constants.
!include "@HOOK@"
!define MAINBINARYNAME "fixture"
!define MANUPRODUCTKEY "@REGISTRY@"
!define UNINSTKEY "@REGISTRY@\Uninstall"
!define BUNDLEID "@BUNDLEID@"
Var UpdateMode
Var PassiveMode
Name "Market Font Lab isolated installer test"
OutFile "@OUTPUT@"
RequestExecutionLevel user
SilentInstall silent
SilentUnInstall silent
Function .onInit
  SetShellVarContext current
  SetRegView 64
  @REMOVE_ENTRY@
FunctionEnd
Function un.onInit
  SetShellVarContext current
  SetRegView 64
  ${GetOptions} $CMDLINE "/UPDATE" $UpdateMode
  ${IfNot} ${Errors}
    StrCpy $UpdateMode 1
  ${EndIf}
  FileOpen $0 "@RUN_LOG@" w
  FileWrite $0 "$EXEPATH$\r$\n$CMDLINE$\r$\n"
  FileClose $0
  IfFileExists "$INSTDIR\cancel.marker" 0 +3
    SetErrorLevel 1
    Quit
  IfFileExists "$INSTDIR\delay.marker" 0 +2
    Sleep 250
FunctionEnd
Section
  SetOutPath "$INSTDIR"
  File /oname=fixture.exe "@FIXTURE@"
  WriteRegStr HKCU "${MANUPRODUCTKEY}" "" $INSTDIR
  WriteRegStr HKCU "${UNINSTKEY}" "UninstallString" '$\"$INSTDIR\uninstall.exe$\"'
  WriteUninstaller "$INSTDIR\uninstall.exe"
SectionEnd
Section Uninstall
  !insertmacro NSIS_HOOK_PREUNINSTALL
  Delete "$INSTDIR\fixture.exe"
  Delete "$INSTDIR\uninstall.exe"
  DeleteRegKey HKCU "${MANUPRODUCTKEY}"
  !insertmacro NSIS_HOOK_POSTUNINSTALL
SectionEnd
'@
$removeEntry = @'
  ${GetOptions} $CMDLINE "/REMOVE" $0
  ${IfNot} ${Errors}
    ${GetOptions} $CMDLINE "/UPDATE" $UpdateMode
    ${IfNot} ${Errors}
      StrCpy $UpdateMode 1
    ${EndIf}
    ${GetOptions} $CMDLINE "/P" $PassiveMode
    ${IfNot} ${Errors}
      StrCpy $PassiveMode 1
    ${EndIf}
    StrCpy $INSTDIR "$TEMP\MFL-chosen-new-folder"
    StrCpy $1 "preserved register"
    !insertmacro MFL_RUN_REGISTERED_UNINSTALLER
    StrCmp $INSTDIR "$TEMP\MFL-chosen-new-folder" +2
      StrCpy $0 2
    StrCmp $1 "preserved register" +2
      StrCpy $0 2
    SetErrorLevel $0
    Quit
  ${EndIf}
'@
$runLog = Join-Path $dataDirectory 'last-uninstall.txt'
function Write-FixtureScript([string]$ScriptPath, [string]$OutputPath, [string]$HookPath, [string]$Entry) {
    $source = $template.Replace('@REGISTRY@', $registryKey).Replace('@BUNDLEID@', "com.marketfontlab.installer-smoke-$testId").Replace('@OUTPUT@', $OutputPath).Replace('@HOOK@', $HookPath).Replace('@FIXTURE@', $fixture).Replace('@REMOVE_ENTRY@', $Entry).Replace('@RUN_LOG@', $runLog)
    Set-Content -LiteralPath $ScriptPath -Value $source -Encoding utf8
}
Write-FixtureScript $script $output $hook $removeEntry

function Invoke-Fixture([string]$Executable, [string]$Arguments) {
    Write-Host "Running: $Executable $Arguments"
    $process = Start-Process -FilePath $Executable -ArgumentList $Arguments -WindowStyle Hidden -Wait -PassThru
    if ($process.ExitCode -ne 0) { throw "Fixture exited with code $($process.ExitCode): $Executable" }
}
function Assert-Condition([bool]$Condition, [string]$Message) {
    if (-not $Condition) { throw $Message }
}
function Wait-Removed([string]$Path) {
    for ($attempt = 0; $attempt -lt 50 -and (Test-Path -LiteralPath $Path); $attempt++) { Start-Sleep -Milliseconds 100 }
    Assert-Condition (-not (Test-Path -LiteralPath $Path)) "Folder was not removed: $Path"
}
function Assert-TemporaryUninstaller {
    $lines = Get-Content -LiteralPath $runLog
    Assert-Condition ($lines[0].EndsWith('\MFL-uninstall.exe')) 'Caller must execute the private temporary copy.'
    Assert-Condition (-not (Test-Path -LiteralPath $lines[0])) 'Temporary executable must be removed after child exit.'
    Assert-Condition ($lines[1].Contains('/S')) 'Silent mode must be forwarded.'
}
function Invoke-RejectedRemoval([int]$ExpectedCode = 2) {
    $process = Start-Process -FilePath $output -ArgumentList '/S /REMOVE' -WindowStyle Hidden -Wait -PassThru
    Assert-Condition ($process.ExitCode -eq $ExpectedCode) "Expected removal exit code $ExpectedCode, got $($process.ExitCode)."
    Assert-Condition (Test-Path -LiteralPath (Join-Path $install 'fixture.exe')) 'Failed removal must not proceed to installation or delete the app.'
}
try {
    & $compiler '/V2' $script
    if ($LASTEXITCODE -ne 0) { throw 'NSIS hook compilation failed.' }
    $legacyScript = Join-Path $testDirectory 'legacy.nsi'
    Write-FixtureScript $legacyScript $legacyOutput $legacyHook ''
    & $compiler '/V2' $legacyScript
    if ($LASTEXITCODE -ne 0) { throw 'Legacy NSIS fixture compilation failed.' }
    $install = Join-Path $testDirectory 'installed app'
    $external = Join-Path $testDirectory 'external files'
    New-Item -ItemType Directory -Path $external | Out-Null
    Set-Content -LiteralPath (Join-Path $external 'keep.txt') -Value 'external data'
    Invoke-Fixture $output "/S /D=$install"
    New-Item -ItemType Directory -Path (Join-Path $install 'extra/nested') | Out-Null
    Set-Content -LiteralPath (Join-Path $install 'extra/nested/user-file.txt') -Value 'remove this extra file'
    (Get-Item -LiteralPath (Join-Path $install 'extra/nested/user-file.txt')).IsReadOnly = $true
    New-Item -ItemType Junction -Path (Join-Path $install 'outside-link') -Target $external | Out-Null
    Invoke-Fixture (Join-Path $install 'uninstall.exe') '/S'
    Wait-Removed $install
    Assert-Condition (Test-Path -LiteralPath (Join-Path $external 'keep.txt')) 'Junction target must survive.'
    Assert-Condition (Test-Path -LiteralPath (Join-Path $dataDirectory 'database-marker.sqlite')) 'AppData must survive default uninstall.'
    Write-Host 'Passed: complete folder removal, nested extra files, junction isolation and AppData preservation.'

    # The new installer must also remove a 0.1.7-style uninstaller from outside
    # the install tree, waiting for the real child rather than its NSIS launcher.
    Invoke-Fixture $legacyOutput "/S /D=$install"
    Set-Content -LiteralPath (Join-Path $install 'delay.marker') -Value 'wait for the child'
    Invoke-Fixture $output '/S /REMOVE /P'
    Assert-Condition (-not (Test-Path -LiteralPath $install)) 'Legacy uninstall must remove the folder before the caller returns.'
    Assert-TemporaryUninstaller
    Assert-Condition ((Get-Content -LiteralPath $runLog -Raw).Contains('/P')) 'Passive mode must be forwarded.'
    Assert-Condition (Test-Path -LiteralPath (Join-Path $dataDirectory 'database-marker.sqlite')) 'Legacy removal must preserve AppData.'
    Write-Host 'Passed: installer-driven legacy removal, synchronous completion and temporary-copy cleanup.'

    Invoke-Fixture $output "/S /D=$install"
    New-Item -ItemType Directory -Path (Join-Path $install 'extra/nested') | Out-Null
    Set-Content -LiteralPath (Join-Path $install 'extra/nested/read-only.txt') -Value 'remove me'
    (Get-Item -LiteralPath (Join-Path $install 'extra/nested/read-only.txt')).IsReadOnly = $true
    New-Item -ItemType Junction -Path (Join-Path $install 'outside-link') -Target $external | Out-Null
    Invoke-Fixture $output '/S /REMOVE'
    Assert-Condition (-not (Test-Path -LiteralPath $install)) 'Installer-driven removal must remove the folder immediately.'
    Assert-TemporaryUninstaller
    Assert-Condition (Test-Path -LiteralPath (Join-Path $external 'keep.txt')) 'Installer-driven removal must not traverse junctions.'

    Invoke-Fixture $output "/S /D=$install"
    Set-Content -LiteralPath (Join-Path $install 'cancel.marker') -Value 'simulate user cancellation'
    Invoke-RejectedRemoval 1
    Assert-TemporaryUninstaller
    Remove-Item -LiteralPath (Join-Path $install 'cancel.marker')
    $locked = [IO.File]::Open((Join-Path $install 'uninstall.exe'), [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::None)
    try { Invoke-RejectedRemoval } finally { $locked.Dispose() }
    $savedUninstaller = Join-Path $testDirectory 'valid-uninstaller.exe'
    Copy-Item -LiteralPath (Join-Path $install 'uninstall.exe') -Destination $savedUninstaller
    Set-Content -LiteralPath (Join-Path $install 'uninstall.exe') -Value 'not a valid executable'
    Invoke-RejectedRemoval
    Copy-Item -LiteralPath $savedUninstaller -Destination (Join-Path $install 'uninstall.exe') -Force
    $key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey("$registryKey\Uninstall", $true)
    try { $key.SetValue('UninstallString', 'unverified-command.exe') } finally { $key.Close() }
    Invoke-RejectedRemoval
    $key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey("$registryKey\Uninstall", $true)
    try { $key.SetValue('UninstallString', '"' + (Join-Path $install 'uninstall.exe') + '"') } finally { $key.Close() }
    Write-Host 'Passed: cancellation, copy failure, launch failure and mismatched command do not proceed.'

    Invoke-Fixture $output "/S /D=$install"
    Set-Content -LiteralPath (Join-Path $install 'update-marker.txt') -Value 'keep on update'
    Invoke-Fixture $output '/S /REMOVE /UPDATE'
    for ($attempt = 0; $attempt -lt 50 -and (Test-Path -LiteralPath (Join-Path $install 'uninstall.exe')); $attempt++) { Start-Sleep -Milliseconds 100 }
    Assert-Condition (-not (Test-Path -LiteralPath (Join-Path $install 'uninstall.exe'))) 'Update uninstaller must finish before reinstalling.'
    Assert-Condition (Test-Path -LiteralPath (Join-Path $install 'update-marker.txt')) 'Update must skip recursive cleanup.'
    Assert-TemporaryUninstaller
    Assert-Condition ((Get-Content -LiteralPath $runLog -Raw).Contains('/UPDATE')) 'Update mode must be forwarded.'
    # Reinstallation rewrites the metadata removed by the fixture's update uninstall.
    Invoke-Fixture $output "/S /D=$install"
    Start-Sleep -Milliseconds 500
    Assert-Condition (Test-Path -LiteralPath (Join-Path $install 'fixture.exe')) 'Completed removal must not delete the newly installed app.'
    Assert-Condition (Test-Path -LiteralPath (Join-Path $install 'uninstall.exe')) 'Completed removal must not delete the new uninstaller.'
    Assert-Condition (Test-Path -LiteralPath (Join-Path $dataDirectory 'database-marker.sqlite')) 'Reinstallation must preserve AppData.'

    $moved = Join-Path $testDirectory 'moved uninstaller'
    New-Item -ItemType Directory -Path $moved | Out-Null
    Copy-Item -LiteralPath (Join-Path $install 'uninstall.exe') -Destination $moved
    Copy-Item -LiteralPath $fixture -Destination $moved
    # Run rejected targets in place so NSIS returns the real child exit code.
    $rejected = Start-Process -FilePath (Join-Path $moved 'uninstall.exe') -ArgumentList "/S _?=$moved" -WindowStyle Hidden -Wait -PassThru
    Assert-Condition ($rejected.ExitCode -ne 0) 'A moved uninstaller must be rejected.'
    Assert-Condition (Test-Path -LiteralPath (Join-Path $moved 'fixture.exe')) 'Rejected target must remain untouched.'
    Assert-Condition (Test-Path -LiteralPath (Join-Path $install 'fixture.exe')) 'Registered installation must remain untouched.'

    $alias = Join-Path $testDirectory 'redirected install'
    New-Item -ItemType Junction -Path $alias -Target $install | Out-Null
    $key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey($registryKey, $true)
    try { $key.SetValue('', $alias) } finally { $key.Close() }
    $rejected = Start-Process -FilePath (Join-Path $alias 'uninstall.exe') -ArgumentList "/S _?=$alias" -WindowStyle Hidden -Wait -PassThru
    Assert-Condition ($rejected.ExitCode -ne 0) 'A redirected installation root must be rejected.'
    Assert-Condition (Test-Path -LiteralPath (Join-Path $install 'fixture.exe')) 'Redirected target must remain untouched.'
    Invoke-RejectedRemoval
    # Unlink only the test junction, then restore the verified registry location.
    Assert-Condition ([IO.Path]::GetFullPath($alias).StartsWith($testDirectory + '\')) 'Unsafe junction cleanup path.'
    [IO.Directory]::Delete($alias)
    $key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey($registryKey, $true)
    try { $key.SetValue('', $install) } finally { $key.Close() }

    # Treat an app-data directory as a deliberately invalid install location.
    Copy-Item -LiteralPath (Join-Path $install 'uninstall.exe') -Destination $dataDirectory
    Copy-Item -LiteralPath $fixture -Destination $dataDirectory
    $key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey($registryKey, $true)
    try { $key.SetValue('', $dataDirectory) } finally { $key.Close() }
    $rejected = Start-Process -FilePath (Join-Path $dataDirectory 'uninstall.exe') -ArgumentList "/S _?=$dataDirectory" -WindowStyle Hidden -Wait -PassThru
    Assert-Condition ($rejected.ExitCode -ne 0) 'An app-data directory cannot be recursively uninstalled.'
    Assert-Condition (Test-Path -LiteralPath (Join-Path $dataDirectory 'database-marker.sqlite')) 'Protected DB must remain untouched.'
    Invoke-RejectedRemoval
    Assert-Condition (Test-Path -LiteralPath (Join-Path $dataDirectory 'database-marker.sqlite')) 'Installer-side verification must preserve the protected DB.'
    $key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey($registryKey, $true)
    try { $key.SetValue('', $install) } finally { $key.Close() }
    Invoke-Fixture (Join-Path $install 'uninstall.exe') '/S'
    Wait-Removed $install
    Write-Host 'Passed: update/reinstallation preservation, moved-uninstaller rejection, redirected-root rejection and app-data path protection.'
} catch {
    if ($install -and (Test-Path -LiteralPath $install)) { Get-ChildItem -LiteralPath $install -Force | Select-Object Name, Length | Out-Host }
    if (Test-Path -LiteralPath $runLog) { Get-Content -LiteralPath $runLog | Out-Host }
    throw
} finally {
    Remove-Item -LiteralPath "HKCU:\$registryKey" -Recurse -Force -ErrorAction SilentlyContinue
    foreach ($target in @($testDirectory, $dataDirectory)) {
        $resolved = [IO.Path]::GetFullPath($target)
        if ($resolved -ne $testDirectory -and $resolved -ne $dataDirectory) { throw 'Unexpected cleanup target.' }
        if ($resolved -eq $testDirectory -and -not $resolved.StartsWith([IO.Path]::GetFullPath((Join-Path $repoDirectory '.tools')) + '\')) { throw 'Unsafe test cleanup path.' }
        if ($resolved -eq $dataDirectory -and (Split-Path $resolved -Leaf) -ne "com.marketfontlab.installer-smoke-$testId") { throw 'Unsafe AppData cleanup path.' }
        if (Test-Path -LiteralPath $resolved) { Remove-Item -LiteralPath $resolved -Recurse -Force }
    }
}
