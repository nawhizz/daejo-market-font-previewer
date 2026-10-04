; Frozen 0.1.7 hooks for backward-compatibility tests. Do not update with new hooks.
; Remove only the verified app installation tree. AppData remains governed by
; Tauri's existing "Delete app data" checkbox. Never traverse reparse points.
!include LogicLib.nsh
!include FileFunc.nsh

Var MFL_InstallDirectory
Var MFL_CleanupFailed
Var MFL_RegistryKey
Var MFL_MainBinary
Var MFL_BundleId

!macro MFL_ProtectDirectory directory
  GetFullPathName $0 "${directory}"
  StrCmp $MFL_InstallDirectory $0 mfl_unsafe_install_path
  StrLen $1 "$MFL_InstallDirectory\"
  StrCpy $2 "$0\" $1
  StrCmp $2 "$MFL_InstallDirectory\" mfl_unsafe_install_path
!macroend

Function un.MFL_VerifyInstallDirectory
  GetFullPathName $MFL_InstallDirectory "$INSTDIR"
  StrCmp $MFL_InstallDirectory "" mfl_unsafe_install_path
  StrCpy $0 $MFL_InstallDirectory 2
  StrCmp $0 "\\" mfl_unsafe_install_path
  ${GetRoot} $MFL_InstallDirectory $0
  StrCmp $MFL_InstallDirectory "$0\" mfl_unsafe_install_path
  ReadRegStr $0 SHCTX "$MFL_RegistryKey" ""
  StrCmp $0 "" mfl_unsafe_install_path
  GetFullPathName $0 "$0"
  StrCmp $MFL_InstallDirectory $0 0 mfl_unsafe_install_path
  IfFileExists "$MFL_InstallDirectory\$MFL_MainBinary.exe" 0 mfl_unsafe_install_path

  !insertmacro MFL_ProtectDirectory "$WINDIR"
  !insertmacro MFL_ProtectDirectory "$SYSDIR"
  !insertmacro MFL_ProtectDirectory "$PROGRAMFILES32"
  !insertmacro MFL_ProtectDirectory "$PROGRAMFILES64"
  !insertmacro MFL_ProtectDirectory "$COMMONFILES32"
  !insertmacro MFL_ProtectDirectory "$COMMONFILES64"
  !insertmacro MFL_ProtectDirectory "$PROFILE"
  !insertmacro MFL_ProtectDirectory "$APPDATA"
  !insertmacro MFL_ProtectDirectory "$LOCALAPPDATA"
  !insertmacro MFL_ProtectDirectory "$APPDATA\$MFL_BundleId"
  !insertmacro MFL_ProtectDirectory "$LOCALAPPDATA\$MFL_BundleId"
  !insertmacro MFL_ProtectDirectory "$DESKTOP"
  !insertmacro MFL_ProtectDirectory "$DOCUMENTS"
  !insertmacro MFL_ProtectDirectory "$TEMP"
  StrLen $1 "$WINDIR\"
  StrCpy $2 "$MFL_InstallDirectory\" $1
  StrCmp $2 "$WINDIR\" mfl_unsafe_install_path

  ; Reject redirected installation roots or ancestors.
  StrCpy $0 $MFL_InstallDirectory
  mfl_check_ancestor:
    System::Call 'kernel32::GetFileAttributesW(w r0) i .r1'
    IntCmp $1 -1 mfl_unsafe_install_path
    IntOp $2 $1 & 0x400
    IntCmp $2 0 0 mfl_unsafe_install_path mfl_unsafe_install_path
    ${GetParent} $0 $1
    StrCmp $1 "" mfl_path_verified
    StrCmp $1 $0 mfl_path_verified
    StrCpy $0 $1
    Goto mfl_check_ancestor
  mfl_path_verified:
    Return
  mfl_unsafe_install_path:
    StrCpy $MFL_InstallDirectory ""
    SetErrorLevel 2
    IfSilent +2
    MessageBox MB_ICONSTOP|MB_OK "The installation folder could not be safely verified. Uninstall was cancelled."
    Abort
FunctionEnd

; Takes a verified directory on the stack, preserving all recursive registers.
; Junctions and directory symlinks are removed as links, never enumerated.
Function un.MFL_RemoveTree
  Exch $0
  Push $1
  Push $2
  Push $3
  Push $4
  System::Call 'kernel32::GetFileAttributesW(w r0) i .r3'
  IntCmp $3 -1 mfl_remove_done
  IntOp $4 $3 & 0x400
  IntCmp $4 0 0 mfl_remove_directory mfl_remove_directory
  FindFirst $1 $2 "$0\*"
  mfl_remove_next:
    StrCmp $2 "" mfl_remove_close
    StrCmp $2 "." mfl_remove_advance
    StrCmp $2 ".." mfl_remove_advance
    System::Call 'kernel32::GetFileAttributesW(w "$0\$2") i .r3'
    IntCmp $3 -1 mfl_remove_advance
    IntOp $4 $3 & 0x10
    ${If} $4 <> 0
      Push "$0\$2"
      Call un.MFL_RemoveTree
    ${Else}
      ; Clear read-only on ordinary files; do not alter a symlink's target.
      IntOp $4 $3 & 0x400
      ${If} $4 = 0
        IntOp $3 $3 & 0xFFFFFFFE
        System::Call 'kernel32::SetFileAttributesW(w "$0\$2", i r3)'
      ${EndIf}
      ClearErrors
      Delete /REBOOTOK "$0\$2"
      IfErrors 0 +2
      StrCpy $MFL_CleanupFailed 1
    ${EndIf}
  mfl_remove_advance:
    FindNext $1 $2
    Goto mfl_remove_next
  mfl_remove_close:
    FindClose $1
  mfl_remove_directory:
    ClearErrors
    RMDir /REBOOTOK "$0"
    IfErrors 0 +2
    StrCpy $MFL_CleanupFailed 1
  mfl_remove_done:
    Pop $4
    Pop $3
    Pop $2
    Pop $1
    Pop $0
FunctionEnd

!macro NSIS_HOOK_PREUNINSTALL
  ${If} $UpdateMode <> 1
    ; Tauri includes hooks before defining product constants. Capture these at
    ; macro expansion inside its uninstall section, where they are available.
    StrCpy $MFL_RegistryKey "${MANUPRODUCTKEY}"
    StrCpy $MFL_MainBinary "${MAINBINARYNAME}"
    StrCpy $MFL_BundleId "${BUNDLEID}"
    Call un.MFL_VerifyInstallDirectory
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $UpdateMode <> 1
  ${AndIf} $MFL_InstallDirectory != ""
    SetOutPath "$TEMP"
    StrCpy $MFL_CleanupFailed 0
    Push $MFL_InstallDirectory
    Call un.MFL_RemoveTree
    ${If} $MFL_CleanupFailed = 1
      DetailPrint "Some files remain in $MFL_InstallDirectory. Close applications using this folder before removing the remaining files."
    ${EndIf}
    IfRebootFlag 0 +2
    DetailPrint "Restart Windows to finish removing locked installation files."
  ${EndIf}
!macroend
