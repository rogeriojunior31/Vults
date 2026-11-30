; Vults' own installer and uninstaller pages: a frameless dark window, the art drawn by
; scripts/installer-art.mjs (Zeca animated frame by frame, the buttons' shapes in two states), and
; live text in the installer's language over it. scripts/brand-installer.mjs puts this into the
; installer.nsi Tauri generates, in place of MUI's welcome, reinstall, directory, finish and
; confirm pages.
; Text sits only on flat colour, painted opaque in that colour: a transparent label would leave
; its old text behind when it changes. Controls made later sit under earlier ones, so a page's art
; goes to the bottom just before it shows (viShow).

!include nsDialogs.nsh
!include LogicLib.nsh
!include WinMessages.nsh

!define VI_TEXT 0x54000080 ; WS_CHILD|WS_VISIBLE|WS_CLIPSIBLINGS|SS_NOPREFIX
!define VI_CLICK 0x54000180 ; ...|SS_NOTIFY
!define VI_BUTTON 0x54000381 ; ...|SS_NOTIFY|SS_CENTER|SS_CENTERIMAGE
!define VI_PATH 0x54008080 ; ...|SS_PATHELLIPSIS
!define VI_IMAGE 0x5400010E ; WS_CHILD|WS_VISIBLE|WS_CLIPSIBLINGS|SS_NOTIFY|SS_BITMAP
; The same with WS_TABSTOP: Tab reaches it; Enter or Space presses it (viTick).
!define VI_TAB_CLICK 0x54010180
!define VI_TAB_BUTTON 0x54010381
!define VI_BG 000000
!define VI_FG F5F6F8
!define VI_DIM 9398A1
!define VI_WARN F5A524
!define VI_RAISED 1C1E22
!define VI_RAISED_HOVER 383B43
!define VI_FG_HOVER D4D7DD

Var viDpi
Var viScale
Var viMotion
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
Var viRunning
Var viCheck
Var viCheckImage
Var viBg
; Zeca's frames: the control, its page's frames, the timeline (a frame per tick), where it loops.
Var viBird
Var viFrames
Var viSeq
Var viLoop
Var viPos
Var viShown
Var viTicks
; What the pointer is over, and the controls that answer it.
Var viHot
Var viPrimary
Var viPrimaryShape
Var viSecondary
Var viSecondaryShape
Var viCloseMark
Var viLinkA
Var viLinkB
Var viCheckLabel
; What each hot spot shows now (1 lit), the control holding the focus, and Space a tick ago.
Var viLitPrimary
Var viLitSecondary
Var viLitClose
Var viLitLinkA
Var viLitLinkB
Var viLitCheck
Var viFocus
Var viSafe ; 1: the page starts on its secondary (Keep, before Uninstall)
Var viSpace ; a key held at the last tick: one press, one action

; $R6..$R9 = a layout rectangle in this window's pixels: floor(v * scale / 100), as the art.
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

; Shows an image file in a static control, freeing the one it replaces.
!macro VI_SETBMP CTL FILE
  System::Call 'user32::LoadImageW(p 0, w "${FILE}", i 0, i 0, i 0, i 0x10) p.r9'
  SendMessage ${CTL} 0x172 0 $9 $9 ; STM_SETIMAGE
  ${If} $9 <> 0
    System::Call 'gdi32::DeleteObject(p r9)'
  ${EndIf}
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

; Zeca on this page, frame by frame (see viTick).
!macro VI_ANIMATE PAGE
  StrCpy $viFrames "$PLUGINSDIR\${PAGE}-z"
  StrCpy $viSeq "${VI_${PAGE}_SEQ}"
  StrCpy $viLoop ${VI_${PAGE}_LOOP}
  StrCpy $viPos 0
  StrCpy $viShown ""
  !insertmacro VI_RECT ${PAGE}_BIRD
  nsDialogs::CreateControl STATIC ${VI_IMAGE} 0 $R6 $R7 $R8 $R9 ""
  Pop $viBird
  !insertmacro VI_SETBMP $viBird "$viFrames0@$viScale.bmp"
!macroend

; Every image of one scale; the pages name them by $viScale.
!macro VI_EXTRACT S
  SetOutPath $PLUGINSDIR
  File "${VI_ART}\*@${S}.bmp"
!macroend

; Paints hot spot ID lit when the pointer is over it or it has the focus, only when that changes.
!macro VI_LIGHT ID LIT UN
  StrCpy $1 0
  ${IfThen} $viHot == ${ID} ${|} StrCpy $1 1 ${|}
  ${IfThen} $viFocus == ${ID} ${|} StrCpy $1 1 ${|}
  ${If} $1 <> ${LIT}
    StrCpy ${LIT} $1
    StrCpy $0 ${ID}
    Call ${UN}viPaintHot
  ${EndIf}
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
  ; The layout follows the art's scale, so between two scales every piece still meets.
  IntOp $viDpi $viScale * 96
  IntOp $viDpi $viDpi / 100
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
  ; Windows' "Show animations" off: Zeca holds still.
  StrCpy $viMotion 1
  System::Call 'user32::SystemParametersInfoW(i 0x1042, i 0, *i .r0, i 0)' ; SPI_GETCLIENTAREAANIMATION
  ${IfThen} $0 = 0 ${|} StrCpy $viMotion 0 ${|}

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
  System::Call 'dwmapi::DwmSetWindowAttribute(p $HWNDPARENT, i 34, *i 0x002D2726, i 4)'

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
  StrCpy $viBird ""
  StrCpy $viPrimary ""
  StrCpy $viSecondary ""
  StrCpy $viCloseMark ""
  StrCpy $viLinkA ""
  StrCpy $viLinkB ""
  StrCpy $viCheckLabel ""
  StrCpy $viHot ""
  StrCpy $viFocus ""
  StrCpy $viSafe 0
  ; A key still held from the last page (Enter on Install) waits to be let go.
  StrCpy $viSpace 1
  StrCpy $viLitPrimary 0
  StrCpy $viLitSecondary 0
  StrCpy $viLitClose 0
  StrCpy $viLitLinkA 0
  StrCpy $viLitLinkB 0
  StrCpy $viLitCheck 0
  StrCpy $viTicks 0
  nsDialogs::Create 1018
  Pop $viDialog
  SetCtlColors $viDialog "" ${VI_BG}
  IntOp $R8 ${VI_W} * $viDpi
  IntOp $R8 $R8 / 96
  IntOp $R9 ${VI_H} * $viDpi
  IntOp $R9 $R9 / 96
  nsDialogs::CreateControl STATIC ${VI_IMAGE} 0 0 0 $R8 $R9 ""
  Pop $viBg
  !insertmacro VI_SETBMP $viBg "$PLUGINSDIR\$R0@$viScale.bmp"
  GetFunctionAddress $R2 ${UN}viDrag
  nsDialogs::OnClick $viBg $R2
  Pop $R0
FunctionEnd

; The art to the bottom, the timer on, then the page.
Function ${UN}viShow
  System::Call 'user32::SetWindowPos(p $viBg, p 1, i 0, i 0, i 0, i 0, i 0x13)' ; HWND_BOTTOM
  GetFunctionAddress $0 ${UN}viTick
  nsDialogs::CreateTimer $0 50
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

; $0 = 1 when the pointer ($R2, $R3) is over control $0.
Function ${UN}viOver
  ${If} $0 == ""
    StrCpy $0 0
    Return
  ${EndIf}
  System::Call '*(i, i, i, i) p .r1'
  System::Call 'user32::GetWindowRect(p r0, p r1)'
  System::Call '*$1(i .r4, i .r5, i .r6, i .r7)'
  System::Free $1
  StrCpy $0 0
  ${If} $R2 >= $4
  ${AndIf} $R2 < $6
  ${AndIf} $R3 >= $5
  ${AndIf} $R3 < $7
    StrCpy $0 1
  ${EndIf}
FunctionEnd

; Paints one hot spot as hovered ($1 = 1) or at rest ($1 = 0).
Function ${UN}viPaintHot
  ${Select} $0
    ${Case} primary
      ${If} $1 = 1
        !insertmacro VI_SETBMP $viPrimaryShape "$PLUGINSDIR\primary-hover@$viScale.bmp"
        SetCtlColors $viPrimary ${VI_BG} ${VI_FG_HOVER}
      ${Else}
        !insertmacro VI_SETBMP $viPrimaryShape "$PLUGINSDIR\primary@$viScale.bmp"
        SetCtlColors $viPrimary ${VI_BG} ${VI_FG}
      ${EndIf}
      System::Call 'user32::InvalidateRect(p $viPrimary, p 0, i 1)'
    ${Case} secondary
      ${If} $1 = 1
        !insertmacro VI_SETBMP $viSecondaryShape "$PLUGINSDIR\secondary-hover@$viScale.bmp"
        SetCtlColors $viSecondary ${VI_FG} ${VI_RAISED_HOVER}
      ${Else}
        !insertmacro VI_SETBMP $viSecondaryShape "$PLUGINSDIR\secondary@$viScale.bmp"
        SetCtlColors $viSecondary ${VI_FG} ${VI_RAISED}
      ${EndIf}
      System::Call 'user32::InvalidateRect(p $viSecondary, p 0, i 1)'
    ${Case} close
      ${If} $1 = 1
        SetCtlColors $viCloseMark ${VI_FG} ${VI_BG}
      ${Else}
        SetCtlColors $viCloseMark ${VI_DIM} ${VI_BG}
      ${EndIf}
      System::Call 'user32::InvalidateRect(p $viCloseMark, p 0, i 1)'
    ${Case} linka
      ${If} $1 = 1
        SetCtlColors $viLinkA ${VI_FG} ${VI_BG}
      ${Else}
        SetCtlColors $viLinkA ${VI_DIM} ${VI_BG}
      ${EndIf}
      System::Call 'user32::InvalidateRect(p $viLinkA, p 0, i 1)'
    ${Case} linkb
      ${If} $1 = 1
        SetCtlColors $viLinkB ${VI_FG} ${VI_BG}
      ${Else}
        SetCtlColors $viLinkB ${VI_DIM} ${VI_BG}
      ${EndIf}
      System::Call 'user32::InvalidateRect(p $viLinkB, p 0, i 1)'
    ${Case} check
      StrCpy $viLitCheck $1
      Call ${UN}viCheckArt
  ${EndSelect}
FunctionEnd

; Every 50 ms: the hover follows the pointer; every other tick Zeca takes his next frame.
Function ${UN}viTick
  System::Call '*(i, i) p .r1'
  System::Call 'user32::GetCursorPos(p r1)'
  System::Call '*$1(i .R2, i .R3)'
  System::Free $1
  StrCpy $R4 ""
  StrCpy $0 $viPrimaryShape
  Call ${UN}viOver
  ${IfThen} $0 = 1 ${|} StrCpy $R4 primary ${|}
  StrCpy $0 $viSecondaryShape
  Call ${UN}viOver
  ${IfThen} $0 = 1 ${|} StrCpy $R4 secondary ${|}
  StrCpy $0 $viCloseMark
  Call ${UN}viOver
  ${IfThen} $0 = 1 ${|} StrCpy $R4 close ${|}
  StrCpy $0 $viLinkA
  Call ${UN}viOver
  ${IfThen} $0 = 1 ${|} StrCpy $R4 linka ${|}
  StrCpy $0 $viLinkB
  Call ${UN}viOver
  ${IfThen} $0 = 1 ${|} StrCpy $R4 linkb ${|}
  StrCpy $0 $viCheckLabel
  Call ${UN}viOver
  ${IfThen} $0 = 1 ${|} StrCpy $R4 check ${|}
  StrCpy $viHot $R4

  ; The control holding the keyboard's focus is lit too, and Space presses it.
  System::Call 'user32::GetFocus() p .r0'
  StrCpy $R5 ""
  StrCpy $R3 0
  ${If} $0 <> 0
    ${If} $0 = $viPrimary
      StrCpy $R5 primary
    ${ElseIf} $0 = $viSecondary
      StrCpy $R5 secondary
    ${ElseIf} $0 = $viCloseMark
      StrCpy $R5 close
    ${ElseIf} $0 = $viLinkA
      StrCpy $R5 linka
    ${ElseIf} $0 = $viLinkB
      StrCpy $R5 linkb
    ${ElseIf} $0 = $viCheckLabel
      StrCpy $R5 check
    ${EndIf}
    StrCpy $R3 $0
  ${EndIf}
  StrCpy $viFocus $R5

  !insertmacro VI_LIGHT primary $viLitPrimary "${UN}"
  !insertmacro VI_LIGHT secondary $viLitSecondary "${UN}"
  !insertmacro VI_LIGHT close $viLitClose "${UN}"
  !insertmacro VI_LIGHT linka $viLitLinkA "${UN}"
  !insertmacro VI_LIGHT linkb $viLitLinkB "${UN}"
  !insertmacro VI_LIGHT check $viLitCheck "${UN}"

  ; Keys reach the page's own dialog, which drops Enter and Escape: read them here instead.
  ; Enter and Space press the focused control (the primary when none is), Escape closes.
  System::Call 'user32::GetForegroundWindow() p .r1'
  StrCpy $2 0
  System::Call 'user32::GetAsyncKeyState(i 0x20) i .r3'
  IntOp $3 $3 & 0x8000
  ${IfThen} $3 <> 0 ${|} StrCpy $2 1 ${|}
  System::Call 'user32::GetAsyncKeyState(i 0x0D) i .r3'
  IntOp $3 $3 & 0x8000
  ${IfThen} $3 <> 0 ${|} StrCpy $2 2 ${|}
  System::Call 'user32::GetAsyncKeyState(i 0x1B) i .r3'
  IntOp $3 $3 & 0x8000
  ${IfThen} $3 <> 0 ${|} StrCpy $2 3 ${|}
  ${If} $2 <> 0
    ${If} $viSpace = 0
    ${AndIf} $1 = $HWNDPARENT
      ${If} $2 = 3
        SendMessage $HWNDPARENT ${WM_COMMAND} 2 0 ; IDCANCEL
      ${Else}
        ${If} $viFocus == ""
          StrCpy $R3 $viPrimary
        ${EndIf}
        ${If} $R3 != ""
        ${AndIf} $R3 <> 0
          ; A click on the label: its own handler runs, as with the mouse.
          System::Call 'user32::PostMessageW(p R3, i 0x201, p 1, p 0x50005)'
          System::Call 'user32::PostMessageW(p R3, i 0x202, p 0, p 0x50005)'
        ${EndIf}
      ${EndIf}
    ${EndIf}
    StrCpy $viSpace 1
  ${Else}
    StrCpy $viSpace 0
  ${EndIf}

  IntOp $viTicks $viTicks + 1
  ${If} $viTicks = 1
    ${If} $viSafe = 1
    ${AndIf} $viSecondary != ""
      System::Call 'user32::SetFocus(p $viSecondary)'
    ${ElseIf} $viPrimary != ""
      System::Call 'user32::SetFocus(p $viPrimary)'
    ${EndIf}
  ${EndIf}
  IntOp $0 $viTicks % 2
  ${If} $0 = 0
  ${AndIf} $viBird != ""
  ${AndIf} $viMotion = 1
    StrLen $1 $viSeq
    ${If} $viPos >= $1
      StrCpy $viPos $viLoop
    ${EndIf}
    StrCpy $2 $viSeq 1 $viPos
    IntOp $viPos $viPos + 1
    ${If} $2 != $viShown
      StrCpy $viShown $2
      ; The timeline names frames 0-9, a-z, A-Z.
      StrCpy $3 "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"
      StrCpy $4 0
      ${Do}
        StrCpy $5 $3 1 $4
        ${IfThen} $5 S== $2 ${|} ${ExitDo} ${|}
        IntOp $4 $4 + 1
      ${LoopUntil} $4 >= 62
      !insertmacro VI_SETBMP $viBird "$viFrames$4@$viScale.bmp"
    ${EndIf}
  ${EndIf}
FunctionEnd

; The close mark, a glyph rather than art: a transparent label would not repaint its own area.
Function ${UN}viCloseMark
  !insertmacro VI_RECT CLOSE
  nsDialogs::CreateControl STATIC ${VI_TAB_BUTTON} 0 $R6 $R7 $R8 $R9 "✕"
  Pop $viCloseMark
  SendMessage $viCloseMark ${WM_SETFONT} $viFontClose 1
  SetCtlColors $viCloseMark ${VI_DIM} ${VI_BG}
  GetFunctionAddress $R4 ${UN}viClose
  nsDialogs::OnClick $viCloseMark $R4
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

; A button: its label first (later controls sit under it), then its shape from the art.
Function ${UN}viPrimary
  Exch $R0 ; callback address
  Exch
  Exch $R1 ; text
  !insertmacro VI_RECT PRIMARY
  IntOp $R6 $R6 + 4
  IntOp $R7 $R7 + 4
  IntOp $R8 $R8 - 8
  IntOp $R9 $R9 - 8
  nsDialogs::CreateControl STATIC ${VI_TAB_BUTTON} 0 $R6 $R7 $R8 $R9 $R1
  Pop $viPrimary
  SendMessage $viPrimary ${WM_SETFONT} $viFontButton 1
  SetCtlColors $viPrimary ${VI_BG} ${VI_FG}
  nsDialogs::OnClick $viPrimary $R0
  !insertmacro VI_RECT PRIMARY
  nsDialogs::CreateControl STATIC ${VI_IMAGE} 0 $R6 $R7 $R8 $R9 ""
  Pop $viPrimaryShape
  !insertmacro VI_SETBMP $viPrimaryShape "$PLUGINSDIR\primary@$viScale.bmp"
  nsDialogs::OnClick $viPrimaryShape $R0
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
  nsDialogs::CreateControl STATIC ${VI_TAB_BUTTON} 0 $R6 $R7 $R8 $R9 $R1
  Pop $viSecondary
  SendMessage $viSecondary ${WM_SETFONT} $viFontButton 1
  SetCtlColors $viSecondary ${VI_FG} ${VI_RAISED}
  nsDialogs::OnClick $viSecondary $R0
  !insertmacro VI_RECT SECONDARY
  nsDialogs::CreateControl STATIC ${VI_IMAGE} 0 $R6 $R7 $R8 $R9 ""
  Pop $viSecondaryShape
  !insertmacro VI_SETBMP $viSecondaryShape "$PLUGINSDIR\secondary@$viScale.bmp"
  nsDialogs::OnClick $viSecondaryShape $R0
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
    !insertmacro VI_SETBMP $viCheckImage "$PLUGINSDIR\chk-on@$viScale.bmp"
  ${Else}
    !insertmacro VI_SETBMP $viCheckImage "$PLUGINSDIR\chk-off@$viScale.bmp"
  ${EndIf}
  GetFunctionAddress $R4 ${UN}viToggle
  nsDialogs::OnClick $viCheckImage $R4
  !insertmacro VI_LABEL CHECKLABEL ${VI_TAB_CLICK} $R0 $viFontBody ${VI_FG} ${VI_BG}
  Pop $viCheckLabel
  nsDialogs::OnClick $viCheckLabel $R4
  Pop $R0
FunctionEnd

Function ${UN}viToggle
  Pop $0
  ${If} $viCheck = 1
    StrCpy $viCheck 0
  ${Else}
    StrCpy $viCheck 1
  ${EndIf}
  Call ${UN}viCheckArt
FunctionEnd

; The box's art: ticked or not, ringed while it is lit (pointer or focus).
Function ${UN}viCheckArt
  StrCpy $5 "off"
  ${IfThen} $viCheck = 1 ${|} StrCpy $5 "on" ${|}
  ${If} $viLitCheck = 1
    !insertmacro VI_SETBMP $viCheckImage "$PLUGINSDIR\chk-$5-focus@$viScale.bmp"
  ${Else}
    !insertmacro VI_SETBMP $viCheckImage "$PLUGINSDIR\chk-$5@$viScale.bmp"
  ${EndIf}
FunctionEnd

; The stock files page, dressed: its real progress bar and status line, its log hidden. It has no
; nsDialogs timer, so Zeca holds the art's frame here.
Function ${UN}viProgress
  Exch $R0 ; title
  Exch
  Exch $R4 ; art
  Call ${UN}viHideChrome
  FindWindow $R1 "#32770" "" $HWNDPARENT
  SetCtlColors $R1 "" ${VI_BG}
  IntOp $R8 ${VI_W} * $viDpi
  IntOp $R8 $R8 / 96
  IntOp $R9 ${VI_H} * $viDpi
  IntOp $R9 $R9 / 96
  System::Call 'user32::SetWindowPos(p R1, p 0, i 0, i 0, i R8, i R9, i 0x4)'
  System::Call 'user32::CreateWindowExW(i 0, w "STATIC", w "", i ${VI_IMAGE}, i 0, i 0, i R8, i R9, p R1, p 0, p 0, p 0) p .R2'
  !insertmacro VI_SETBMP $R2 "$PLUGINSDIR\$R4@$viScale.bmp"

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
  Pop $R4
FunctionEnd
!macroend

!insertmacro VI_FUNCTIONS ""
!insertmacro VI_FUNCTIONS "un."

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
  nsis_tauri_utils::FindProcessCurrentUser "${MAINBINARYNAME}.exe"
  Pop $viRunning ; 0: running

  Push welcome
  Call viPage
  !insertmacro VI_ANIMATE WELCOME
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
    !insertmacro VI_LABEL LINK ${VI_TAB_CLICK} "$(viChangeFolder)" $viFontLink ${VI_DIM} ${VI_BG}
    Pop $viLinkA
    GetFunctionAddress $R4 viPickFolder
    nsDialogs::OnClick $viLinkA $R4
  ${Else}
    !insertmacro VI_LABEL DETAIL ${VI_PATH} "$(viInstalledIn)" $viFontBody ${VI_DIM} ${VI_BG}
    Pop $viDetail
    !insertmacro VI_LABEL FOOTLINK ${VI_TAB_CLICK} "$(viUninstallLink)" $viFontLink ${VI_DIM} ${VI_BG}
    Pop $viLinkB
    GetFunctionAddress $R4 viRunUninstaller
    nsDialogs::OnClick $viLinkB $R4
  ${EndIf}
  ${If} $viRunning = 0
    !insertmacro VI_LABEL NOTICE ${VI_TEXT} "$(viRunningNote)" $viFontBody ${VI_WARN} ${VI_BG}
    Pop $R5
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

; The installer sees the uninstall through: it runs the uninstaller in place and waits, hidden.
; Started and left, the uninstaller's window came up behind everything once this one closed.
Function viRunUninstaller
  Pop $0
  ; The uninstaller asks for a language when none is saved.
  WriteRegStr HKCU "${MANUPRODUCTKEY}" "Installer Language" $LANGUAGE
  ReadRegStr $1 SHCTX "${MANUPRODUCTKEY}" ""
  ${IfThen} $1 == "" ${|} StrCpy $1 $INSTDIR ${|}
  ${IfNot} ${FileExists} "$1\uninstall.exe"
    MessageBox MB_ICONSTOP "$(viUnFailed)"
    Return
  ${EndIf}
  GetFunctionAddress $2 viTick
  nsDialogs::KillTimer $2
  System::Call 'user32::AllowSetForegroundWindow(i -1)'
  HideWindow
  ClearErrors
  ExecWait '"$1\uninstall.exe" _?=$1' $0
  ${If} ${Errors}
  ${OrIf} $0 <> 0
    ; Kept, or failed: back to this page.
    ShowWindow $HWNDPARENT ${SW_SHOW}
    BringToFront
    GetFunctionAddress $0 viTick
    nsDialogs::CreateTimer $0 50
    Return
  ${EndIf}
  ; Run in place, it could not delete itself.
  Delete "$1\uninstall.exe"
  RMDir "$1"
  SendMessage $HWNDPARENT ${WM_COMMAND} 2 0
FunctionEnd

Function VultsProgressShow
  Push progress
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
  !insertmacro VI_ANIMATE DONE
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

; With the buttons hidden, a failed install would leave no way out: say why.
Function .onInstFailed
  ${IfNot} ${Silent}
    MessageBox MB_ICONSTOP "$(viFailed)"
  ${EndIf}
FunctionEnd

!macro NSIS_HOOK_PREINSTALL
  ; An open Vults holds its files. The first page said it closes; Tauri's own check would ask
  ; again in a system box.
  nsis_tauri_utils::KillProcessCurrentUser "${MAINBINARYNAME}.exe"
  Pop $0
  Sleep 300
  ; The status line says what happens, not each file's name.
  SetDetailsPrint textonly
  DetailPrint "$(viCopying)"
  SetDetailsPrint none
!macroend

!macro NSIS_HOOK_POSTINSTALL
  SetDetailsPrint textonly
  DetailPrint "$(viFinishing)"
  ; The uninstaller speaks the installer's language instead of asking for one.
  WriteRegStr HKCU "${MANUPRODUCTKEY}" "Installer Language" $LANGUAGE
  SetAutoClose true
!macroend

; ---- Uninstaller ----

Function un.VultsConfirm
  ${IfThen} $PassiveMode = 1 ${|} Abort ${|}
  nsis_tauri_utils::FindProcessCurrentUser "${MAINBINARYNAME}.exe"
  Pop $viRunning
  Push unconfirm
  Call un.viPage
  !insertmacro VI_ANIMATE UNCONFIRM
  Call un.viCloseMark
  Push "$(viUnTitle)"
  Push "$(viUnBody)"
  Call un.viWords
  StrCpy $viCheck 0
  Push "$(viUnData)"
  Call un.viCheckBox
  !insertmacro VI_LABEL CHECKNOTE ${VI_TEXT} "$(viUnDataNote)" $viFontBody ${VI_DIM} ${VI_BG}
  Pop $R5
  ${If} $viRunning = 0
    !insertmacro VI_LABEL FOOTLINK ${VI_TEXT} "$(viRunningShort)" $viFontBody ${VI_WARN} ${VI_BG}
    Pop $R5
  ${EndIf}
  Push "$(viUninstall)"
  GetFunctionAddress $R4 un.viNext
  Push $R4
  Call un.viPrimary
  Push "$(viKeep)"
  GetFunctionAddress $R4 un.viClose
  Push $R4
  Call un.viSecondary
  ; Removing asks for a deliberate press: Enter right away keeps Vults.
  StrCpy $viSafe 1
  ; Opened by the installer, it may start behind other windows.
  BringToFront
  Call un.viShow
FunctionEnd

Function un.VultsConfirmLeave
  StrCpy $DeleteAppDataCheckboxState $viCheck
FunctionEnd

Function un.VultsProgressShow
  Push unprogress
  Push "$(viUninstalling)"
  Call un.viProgress
FunctionEnd

Function un.VultsBye
  ${IfThen} $PassiveMode = 1 ${|} Abort ${|}
  ${IfThen} $UpdateMode = 1 ${|} Abort ${|}
  Push unbye
  Call un.viPage
  !insertmacro VI_ANIMATE UNBYE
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

!macro NSIS_HOOK_PREUNINSTALL
  nsis_tauri_utils::KillProcessCurrentUser "${MAINBINARYNAME}.exe"
  Pop $0
  Sleep 300
  SetDetailsPrint textonly
  DetailPrint "$(viRemoving)"
  SetDetailsPrint none
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  ; Tauri's box deletes only the webview's folders: Vults keeps its settings and data under its
  ; name (app/src/paths.rs, settings.rs), so the box deletes those too, as it says.
  ${If} $DeleteAppDataCheckboxState = 1
  ${AndIf} $UpdateMode <> 1
    SetShellVarContext current
    RmDir /r "$APPDATA\${PRODUCTNAME}"
    RmDir /r "$LOCALAPPDATA\${PRODUCTNAME}"
  ${EndIf}
  SetDetailsPrint textonly
  DetailPrint "$(viFinishing)"
  SetAutoClose true
!macroend

!include "${VI_LANG}"
