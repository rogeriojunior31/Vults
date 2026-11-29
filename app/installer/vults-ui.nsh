; Vults' own installer and uninstaller pages: a frameless dark window, the art drawn by
; scripts/installer-art.mjs, and live text in the installer's language over it.
; scripts/brand-installer.mjs puts this into the installer.nsi Tauri generates, in place of
; MUI's welcome, reinstall, directory, finish and confirm pages.
; Text sits only on flat colour, painted opaque in that colour: a transparent label would leave
; its old text behind when it changes.

!include nsDialogs.nsh
!include LogicLib.nsh
!include WinMessages.nsh

!define VI_TEXT 0x54000080 ; WS_CHILD|WS_VISIBLE|WS_CLIPSIBLINGS|SS_NOPREFIX
!define VI_CLICK 0x54000180 ; ...|SS_NOTIFY
!define VI_BUTTON 0x54000381 ; ...|SS_NOTIFY|SS_CENTER|SS_CENTERIMAGE
!define VI_PATH 0x54008080 ; ...|SS_PATHELLIPSIS
!define VI_IMAGE 0x5400010E ; WS_CHILD|WS_VISIBLE|WS_CLIPSIBLINGS|SS_NOTIFY|SS_BITMAP
!define VI_BG 000000
!define VI_FG F5F6F8
!define VI_DIM 9398A1
!define VI_RAISED 1C1E22

Var viDpi
Var viScale
Var viFontTitle
Var viFontBody
Var viFontButton
Var viFontLink
Var viFontClose
Var viDialog
Var viState ; new, same, update or older
Var viOld
Var viDetail
Var viOpen
Var viCheck
Var viCheckImage
Var viBg

; $R6..$R9 = a layout rectangle in this window's pixels.
!macro VI_RECT NAME
  IntOp $R6 ${VI_${NAME}_X} * $viDpi
  IntOp $R6 $R6 / 96
  IntOp $R7 ${VI_${NAME}_Y} * $viDpi
  IntOp $R7 $R7 / 96
  IntOp $R8 ${VI_${NAME}_W} * $viDpi
  IntOp $R8 $R8 / 96
  IntOp $R9 ${VI_${NAME}_H} * $viDpi
  IntOp $R9 $R9 / 96
!macroend

!macro VI_SETBMP CTL FILE
  System::Call 'user32::LoadImageW(p 0, w "${FILE}", i 0, i 0, i 0, i 0x10) p.r9'
  SendMessage ${CTL} 0x172 0 $9 ; STM_SETIMAGE
!macroend

; Pushes a static control on the current nsDialogs page.
!macro VI_LABEL NAME STYLE TEXT FONT FG BG
  !insertmacro VI_RECT ${NAME}
  nsDialogs::CreateControl STATIC ${STYLE} 0 $R6 $R7 $R8 $R9 "${TEXT}"
  Pop $R5
  SendMessage $R5 ${WM_SETFONT} ${FONT} 1
  SetCtlColors $R5 ${FG} ${BG}
  Push $R5
!macroend

!macro VI_FUNCTIONS UN
; MUI shows its header and buttons again on each page; ours replace them all.
Function ${UN}viHideChrome
  StrCpy $0 0
  loop:
    FindWindow $0 "" "" $HWNDPARENT $0
    StrCmp $0 0 done
    System::Call 'user32::GetDlgCtrlID(p r0) i .r1'
    ${If} $1 != 1018
      ShowWindow $0 ${SW_HIDE}
    ${EndIf}
    Goto loop
  done:
FunctionEnd

Function ${UN}VultsGuiInit
  System::Call 'user32::GetDpiForWindow(p $HWNDPARENT) i .r0'
  ${If} $0 < 96
    StrCpy $0 96
  ${EndIf}
  StrCpy $viDpi $0
  IntOp $1 $0 * 100
  IntOp $1 $1 / 96
  ${If} $1 >= 188
    StrCpy $viScale 200
  ${ElseIf} $1 >= 163
    StrCpy $viScale 175
  ${ElseIf} $1 >= 138
    StrCpy $viScale 150
  ${ElseIf} $1 >= 113
    StrCpy $viScale 125
  ${Else}
    StrCpy $viScale 100
  ${EndIf}
  InitPluginsDir
  ${Select} $viScale
    ${Case} 200
      !insertmacro VI_EXTRACT 200
    ${Case} 175
      !insertmacro VI_EXTRACT 175
    ${Case} 150
      !insertmacro VI_EXTRACT 150
    ${Case} 125
      !insertmacro VI_EXTRACT 125
    ${CaseElse}
      !insertmacro VI_EXTRACT 100
  ${EndSelect}

  ; A popup with no frame: the art is the whole window.
  System::Call 'user32::SetWindowLongW(p $HWNDPARENT, i -16, i 0x820A0000)' ; WS_POPUP|WS_CLIPCHILDREN|WS_SYSMENU|WS_MINIMIZEBOX
  System::Call 'user32::SetWindowLongW(p $HWNDPARENT, i -20, i 0x00040000)' ; WS_EX_APPWINDOW
  IntOp $2 ${VI_W} * $viDpi
  IntOp $2 $2 / 96
  IntOp $3 ${VI_H} * $viDpi
  IntOp $3 $3 / 96
  System::Call '*(i, i, i, i) p .r4'
  System::Call 'user32::SystemParametersInfoW(i 0x30, i 0, p r4, i 0)' ; SPI_GETWORKAREA
  System::Call '*$4(i .r5, i .r6, i .r7, i .r8)'
  System::Free $4
  IntOp $7 $7 - $5
  IntOp $7 $7 - $2
  IntOp $7 $7 / 2
  IntOp $5 $5 + $7
  IntOp $8 $8 - $6
  IntOp $8 $8 - $3
  IntOp $8 $8 / 2
  IntOp $6 $6 + $8
  System::Call 'user32::SetWindowPos(p $HWNDPARENT, p 0, i r5, i r6, i r2, i r3, i 0x24)' ; SWP_NOZORDER|SWP_FRAMECHANGED
  GetDlgItem $0 $HWNDPARENT 1018
  System::Call 'user32::SetWindowPos(p r0, p 0, i 0, i 0, i r2, i r3, i 0x4)'
  ; Windows 11: rounded corners, a dark border and dark system menus; older Windows ignores them.
  System::Call 'dwmapi::DwmSetWindowAttribute(p $HWNDPARENT, i 20, *i 1, i 4)'
  System::Call 'dwmapi::DwmSetWindowAttribute(p $HWNDPARENT, i 33, *i 2, i 4)'
  System::Call 'dwmapi::DwmSetWindowAttribute(p $HWNDPARENT, i 34, *i 0x00272120, i 4)'

  CreateFont $viFontTitle "Segoe UI Semibold" 19 600
  CreateFont $viFontBody "Segoe UI" 10 400
  CreateFont $viFontButton "Segoe UI Semibold" 10 600
  CreateFont $viFontLink "Segoe UI" 10 400 /UNDERLINE
  CreateFont $viFontClose "Segoe UI Symbol" 11 400
  Call ${UN}viHideChrome
FunctionEnd

; A new page: its art behind everything, dragging the window from any bare spot.
Function ${UN}viPage
  Exch $R0
  Call ${UN}viHideChrome
  nsDialogs::Create 1018
  Pop $viDialog
  SetCtlColors $viDialog "" ${VI_BG}
  IntOp $R8 ${VI_W} * $viDpi
  IntOp $R8 $R8 / 96
  IntOp $R9 ${VI_H} * $viDpi
  IntOp $R9 $R9 / 96
  nsDialogs::CreateControl STATIC ${VI_IMAGE} 0 0 0 $R8 $R9 ""
  Pop $viBg
  !insertmacro VI_SETBMP $viBg "$PLUGINSDIR\$R0.bmp"
  GetFunctionAddress $R2 ${UN}viDrag
  nsDialogs::OnClick $viBg $R2
  Pop $R0
FunctionEnd

; Each new control goes under the ones before it, so the art goes to the bottom only now.
Function ${UN}viShow
  System::Call 'user32::SetWindowPos(p $viBg, p 1, i 0, i 0, i 0, i 0, i 0x13)' ; HWND_BOTTOM
  nsDialogs::Show
FunctionEnd

Function ${UN}viDrag
  Pop $0
  System::Call 'user32::ReleaseCapture()'
  SendMessage $HWNDPARENT ${WM_NCLBUTTONDOWN} 2 0 ; HTCAPTION
FunctionEnd

Function ${UN}viClose
  Pop $0
  SendMessage $HWNDPARENT ${WM_COMMAND} 2 0 ; IDCANCEL
FunctionEnd

Function ${UN}viNext
  Pop $0
  SendMessage $HWNDPARENT ${WM_COMMAND} 1 0 ; IDOK: the page's leave function runs
FunctionEnd

; The close mark, a glyph rather than art: a transparent label would not repaint its own area.
Function ${UN}viCloseMark
  !insertmacro VI_RECT CLOSE
  nsDialogs::CreateControl STATIC ${VI_BUTTON} 0 $R6 $R7 $R8 $R9 "✕"
  Pop $R5
  SendMessage $R5 ${WM_SETFONT} $viFontClose 1
  SetCtlColors $R5 ${VI_DIM} ${VI_BG}
  GetFunctionAddress $R4 ${UN}viClose
  nsDialogs::OnClick $R5 $R4
FunctionEnd

; Title and body text under the wire.
Function ${UN}viWords
  Exch $R1 ; body
  Exch
  Exch $R0 ; title
  !insertmacro VI_LABEL TITLE ${VI_TEXT} $R0 $viFontTitle ${VI_FG} ${VI_BG}
  Pop $R5
  !insertmacro VI_LABEL BODY ${VI_TEXT} $R1 $viFontBody ${VI_DIM} ${VI_BG}
  Pop $R5
  Pop $R0
  Pop $R1
FunctionEnd

; Primary (light) or secondary (raised) button: a label over the shape in the art.
Function ${UN}viPrimary
  Exch $R0 ; callback address
  Exch
  Exch $R1 ; text
  !insertmacro VI_RECT PRIMARY
  IntOp $R6 $R6 + 4
  IntOp $R7 $R7 + 4
  IntOp $R8 $R8 - 8
  IntOp $R9 $R9 - 8
  nsDialogs::CreateControl STATIC ${VI_BUTTON} 0 $R6 $R7 $R8 $R9 $R1
  Pop $R5
  SendMessage $R5 ${WM_SETFONT} $viFontButton 1
  SetCtlColors $R5 ${VI_BG} ${VI_FG}
  nsDialogs::OnClick $R5 $R0
  Pop $R1
  Pop $R0
FunctionEnd

Function ${UN}viSecondary
  Exch $R0
  Exch
  Exch $R1
  !insertmacro VI_RECT SECONDARY
  IntOp $R6 $R6 + 4
  IntOp $R7 $R7 + 4
  IntOp $R8 $R8 - 8
  IntOp $R9 $R9 - 8
  nsDialogs::CreateControl STATIC ${VI_BUTTON} 0 $R6 $R7 $R8 $R9 $R1
  Pop $R5
  SendMessage $R5 ${WM_SETFONT} $viFontButton 1
  SetCtlColors $R5 ${VI_FG} ${VI_RAISED}
  nsDialogs::OnClick $R5 $R0
  Pop $R1
  Pop $R0
FunctionEnd

; A tick box drawn in the art's style, with its label; both toggle $viCheck.
Function ${UN}viCheckBox
  Exch $R0 ; label
  !insertmacro VI_RECT CHECK
  nsDialogs::CreateControl STATIC ${VI_IMAGE} 0 $R6 $R7 $R8 $R9 ""
  Pop $viCheckImage
  ${If} $viCheck = 1
    !insertmacro VI_SETBMP $viCheckImage "$PLUGINSDIR\chk-on.bmp"
  ${Else}
    !insertmacro VI_SETBMP $viCheckImage "$PLUGINSDIR\chk-off.bmp"
  ${EndIf}
  GetFunctionAddress $R4 ${UN}viToggle
  nsDialogs::OnClick $viCheckImage $R4
  !insertmacro VI_LABEL CHECKLABEL ${VI_CLICK} $R0 $viFontBody ${VI_FG} ${VI_BG}
  Pop $R5
  nsDialogs::OnClick $R5 $R4
  Pop $R0
FunctionEnd

Function ${UN}viToggle
  Pop $0
  ${If} $viCheck = 1
    StrCpy $viCheck 0
    !insertmacro VI_SETBMP $viCheckImage "$PLUGINSDIR\chk-off.bmp"
  ${Else}
    StrCpy $viCheck 1
    !insertmacro VI_SETBMP $viCheckImage "$PLUGINSDIR\chk-on.bmp"
  ${EndIf}
FunctionEnd

; The stock files page, dressed: its real progress bar and status line, its log hidden.
Function ${UN}viProgress
  Exch $R0 ; title
  Call ${UN}viHideChrome
  FindWindow $R1 "#32770" "" $HWNDPARENT
  SetCtlColors $R1 "" ${VI_BG}
  IntOp $R8 ${VI_W} * $viDpi
  IntOp $R8 $R8 / 96
  IntOp $R9 ${VI_H} * $viDpi
  IntOp $R9 $R9 / 96
  System::Call 'user32::SetWindowPos(p R1, p 0, i 0, i 0, i R8, i R9, i 0x4)'
  System::Call 'user32::CreateWindowExW(i 0, w "STATIC", w "", i ${VI_IMAGE}, i 0, i 0, i R8, i R9, p R1, p 0, p 0, p 0) p .R2'
  !insertmacro VI_SETBMP $R2 "$PLUGINSDIR\progress.bmp"

  !insertmacro VI_RECT TITLE
  System::Call 'user32::CreateWindowExW(i 0, w "STATIC", w R0, i ${VI_TEXT}, i R6, i R7, i R8, i R9, p R1, p 0, p 0, p 0) p .R3'
  SendMessage $R3 ${WM_SETFONT} $viFontTitle 1
  SetCtlColors $R3 ${VI_FG} ${VI_BG}

  GetDlgItem $R3 $R1 1004 ; the progress bar, flat: light on raised
  System::Call 'uxtheme::SetWindowTheme(p R3, w "", w "")'
  System::Call 'user32::SetWindowLongW(p R3, i -16, i 0x50000001)' ; WS_CHILD|WS_VISIBLE|PBS_SMOOTH
  System::Call 'user32::SetWindowLongW(p R3, i -20, i 0)'
  !insertmacro VI_RECT PROGRESS
  System::Call 'user32::SetWindowPos(p R3, p 0, i R6, i R7, i R8, i R9, i 0x24)'
  SendMessage $R3 0x409 0 0x00F8F6F5 ; PBM_SETBARCOLOR
  SendMessage $R3 0x2001 0 0x00221E1C ; PBM_SETBKCOLOR

  GetDlgItem $R3 $R1 1006 ; the status line
  !insertmacro VI_RECT STATUS
  System::Call 'user32::SetWindowPos(p R3, p 0, i R6, i R7, i R8, i R9, i 0x4)'
  SendMessage $R3 ${WM_SETFONT} $viFontBody 1
  SetCtlColors $R3 ${VI_DIM} ${VI_BG}
  GetDlgItem $R3 $R1 1016
  ShowWindow $R3 ${SW_HIDE}
  GetDlgItem $R3 $R1 1027
  ShowWindow $R3 ${SW_HIDE}
  System::Call 'user32::SetWindowPos(p R2, p 1, i 0, i 0, i 0, i 0, i 0x13)'
  Pop $R0
FunctionEnd
!macroend

!macro VI_EXTRACT S
  SetOutPath $PLUGINSDIR
  !ifndef __UNINSTALL__
    File "/oname=welcome.bmp" "${VI_ART}\welcome@${S}.bmp"
    File "/oname=done.bmp" "${VI_ART}\done@${S}.bmp"
    File "/oname=progress.bmp" "${VI_ART}\progress@${S}.bmp"
  !else
    File "/oname=unconfirm.bmp" "${VI_ART}\unconfirm@${S}.bmp"
    File "/oname=progress.bmp" "${VI_ART}\unprogress@${S}.bmp"
    File "/oname=unbye.bmp" "${VI_ART}\unbye@${S}.bmp"
  !endif
  File "/oname=chk-on.bmp" "${VI_ART}\chk-on@${S}.bmp"
  File "/oname=chk-off.bmp" "${VI_ART}\chk-off@${S}.bmp"
!macroend

!insertmacro VI_FUNCTIONS ""
!insertmacro VI_FUNCTIONS "un." ; makensis defines __UNINSTALL__ inside un. functions

; ---- Installer ----

Function VultsWelcome
  ${IfThen} $PassiveMode = 1 ${|} Abort ${|}
  StrCpy $viState new
  ReadRegStr $viOld SHCTX "${UNINSTKEY}" "DisplayVersion"
  ReadRegStr $R0 SHCTX "${UNINSTKEY}" "UninstallString"
  ${If} $R0 != ""
    nsis_tauri_utils::SemverCompare "${VERSION}" $viOld
    Pop $R0
    ${If} $R0 = 0
      StrCpy $viState same
    ${ElseIf} $R0 = 1
      StrCpy $viState update
    ${Else}
      StrCpy $viState older
    ${EndIf}
  ${EndIf}

  Push welcome
  Call viPage
  Call viCloseMark
  ${Select} $viState
    ${Case} new
      Push "$(viNewTitle)"
      Push "$(viNewBody)"
      StrCpy $R2 "$(viInstall)"
    ${Case} same
      Push "$(viSameTitle)"
      Push "$(viSameBody)"
      StrCpy $R2 "$(viRepair)"
    ${Case} update
      Push "$(viUpdateTitle)"
      Push "$(viUpdateBody)"
      StrCpy $R2 "$(viUpdate)"
    ${CaseElse}
      Push "$(viOlderTitle)"
      Push "$(viOlderBody)"
      StrCpy $R2 "$(viInstallAnyway)"
  ${EndSelect}
  Call viWords

  ${If} $viState == new
    !insertmacro VI_LABEL DETAIL ${VI_PATH} "$(viInstallsIn)" $viFontBody ${VI_DIM} ${VI_BG}
    Pop $viDetail
    !insertmacro VI_LABEL LINK ${VI_CLICK} "$(viChangeFolder)" $viFontLink ${VI_FG} ${VI_BG}
    Pop $R5
    GetFunctionAddress $R4 viPickFolder
    nsDialogs::OnClick $R5 $R4
  ${Else}
    !insertmacro VI_LABEL DETAIL ${VI_PATH} "$(viInstalledIn)" $viFontBody ${VI_DIM} ${VI_BG}
    Pop $viDetail
    !insertmacro VI_LABEL FOOTLINK ${VI_CLICK} "$(viUninstallLink)" $viFontLink ${VI_DIM} ${VI_BG}
    Pop $R5
    GetFunctionAddress $R4 viRunUninstaller
    nsDialogs::OnClick $R5 $R4
  ${EndIf}

  Push $R2
  GetFunctionAddress $R4 viNext
  Push $R4
  Call viPrimary
  Call viShow
FunctionEnd

Function VultsWelcomeLeave
FunctionEnd

Function viPickFolder
  Pop $0
  nsDialogs::SelectFolderDialog "$(viChooseFolder)" $INSTDIR
  Pop $0
  ${If} $0 == error
  ${OrIf} $0 == ""
    Return
  ${EndIf}
  ; Like the stock directory page: a chosen parent folder gets its own Vults folder.
  ${GetFileName} $0 $1
  ${If} $1 != "${PRODUCTNAME}"
    StrCpy $0 "$0\${PRODUCTNAME}"
  ${EndIf}
  StrCpy $INSTDIR $0
  SendMessage $viDetail ${WM_SETTEXT} 0 "STR:$(viInstallsIn)"
FunctionEnd

Function viRunUninstaller
  Pop $0
  ; The uninstaller asks for a language when none is saved, in a dialog this window would hide.
  WriteRegStr HKCU "${MANUPRODUCTKEY}" "Installer Language" $LANGUAGE
  ReadRegStr $0 SHCTX "${UNINSTKEY}" "UninstallString"
  Exec $0
  ; Quit does nothing inside a click callback: the window's own cancel closes it.
  SendMessage $HWNDPARENT ${WM_COMMAND} 2 0
FunctionEnd

Function VultsProgressShow
  ${Select} $viState
    ${Case} same
      Push "$(viRepairing)"
    ${Case} update
      Push "$(viUpdating)"
    ${CaseElse}
      Push "$(viInstalling)"
  ${EndSelect}
  Call viProgress
FunctionEnd

Function VultsDone
  ${IfThen} $PassiveMode = 1 ${|} Abort ${|}
  Push done
  Call viPage
  Call viCloseMark
  ${If} $viState == new
    Push "$(viDoneTitle)"
    Push "$(viDoneBody)"
  ${Else}
    Push "$(viUpdatedTitle)"
    Push "$(viUpdatedBody)"
  ${EndIf}
  Call viWords
  ${If} $viState == new
    StrCpy $viCheck 1
    Push "$(viShortcut)"
    Call viCheckBox
  ${Else}
    StrCpy $viCheck 0
  ${EndIf}
  StrCpy $viOpen 1
  Push "$(viOpen)"
  GetFunctionAddress $R4 viNext
  Push $R4
  Call viPrimary
  Push "$(viClose)"
  GetFunctionAddress $R4 viDoneClose
  Push $R4
  Call viSecondary
  Call viShow
FunctionEnd

Function viDoneClose
  Pop $0
  StrCpy $viOpen 0
  SendMessage $HWNDPARENT ${WM_COMMAND} 1 0
FunctionEnd

Function VultsDoneLeave
  ${If} $viCheck = 1
    Call CreateOrUpdateDesktopShortcut
  ${EndIf}
  ${If} $viOpen = 1
    Call RunMainBinary
  ${EndIf}
FunctionEnd

; With the buttons hidden, a failed install would leave no way out: say why, then close.
Function .onInstFailed
  ${IfNot} ${Silent}
    MessageBox MB_ICONSTOP "$(viFailed)"
  ${EndIf}
FunctionEnd

!macro NSIS_HOOK_POSTINSTALL
  ; The uninstaller speaks the installer's language instead of asking for one.
  WriteRegStr HKCU "${MANUPRODUCTKEY}" "Installer Language" $LANGUAGE
  SetAutoClose true
!macroend

; ---- Uninstaller ----

Function un.VultsConfirm
  ${IfThen} $PassiveMode = 1 ${|} Abort ${|}
  Push unconfirm
  Call un.viPage
  Call un.viCloseMark
  Push "$(viUnTitle)"
  Push "$(viUnBody)"
  Call un.viWords
  StrCpy $viCheck 0
  Push "$(viUnData)"
  Call un.viCheckBox
  !insertmacro VI_LABEL CHECKNOTE ${VI_TEXT} "$(viUnDataNote)" $viFontBody ${VI_DIM} ${VI_BG}
  Pop $R5
  Push "$(viUninstall)"
  GetFunctionAddress $R4 un.viNext
  Push $R4
  Call un.viPrimary
  Push "$(viKeep)"
  GetFunctionAddress $R4 un.viClose
  Push $R4
  Call un.viSecondary
  Call un.viShow
FunctionEnd

Function un.VultsConfirmLeave
  StrCpy $DeleteAppDataCheckboxState $viCheck
FunctionEnd

Function un.VultsProgressShow
  Push "$(viUninstalling)"
  Call un.viProgress
FunctionEnd

Function un.VultsBye
  ${IfThen} $PassiveMode = 1 ${|} Abort ${|}
  ${IfThen} $UpdateMode = 1 ${|} Abort ${|}
  Push unbye
  Call un.viPage
  Call un.viCloseMark
  Push "$(viByeTitle)"
  Push "$(viByeBody)"
  Call un.viWords
  Push "$(viClose)"
  GetFunctionAddress $R4 un.viNext
  Push $R4
  Call un.viPrimary
  Call un.viShow
FunctionEnd

Function un.onUninstFailed
  ${IfNot} ${Silent}
    MessageBox MB_ICONSTOP "$(viUnFailed)"
  ${EndIf}
FunctionEnd

!macro NSIS_HOOK_POSTUNINSTALL
  ; Tauri's box deletes only the webview's folders: Vults keeps its settings and data under its
  ; name (app/src/paths.rs, settings.rs), so the box deletes those too, as it says.
  ${If} $DeleteAppDataCheckboxState = 1
  ${AndIf} $UpdateMode <> 1
    SetShellVarContext current
    RmDir /r "$APPDATA\${PRODUCTNAME}"
    RmDir /r "$LOCALAPPDATA\${PRODUCTNAME}"
  ${EndIf}
  SetAutoClose true
!macroend

!include "${VI_LANG}"
