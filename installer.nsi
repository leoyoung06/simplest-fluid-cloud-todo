; Build from the verified Windows application extracted from the published ZIP.
Unicode true
RequestExecutionLevel user
SetCompressor zlib
Name "流体云 1.4.0 专注版"
OutFile "out\FluidCloud-v1.4.0-focus-setup.exe"
InstallDir "$LOCALAPPDATA\Programs\FluidCloud-Todo-Focus"
VIProductVersion "1.4.0.0"
VIAddVersionKey "ProductName" "流体云专注版"
VIAddVersionKey "FileDescription" "流体云 1.4.0 专注版安装程序"
VIAddVersionKey "FileVersion" "1.4.0"
VIAddVersionKey "LegalCopyright" "FluidCloud Todo"

!include "MUI2.nsh"
!include "x64.nsh"
!define MUI_WELCOMEPAGE_TITLE "安装流体云 1.4.0 专注版"
!define MUI_WELCOMEPAGE_TEXT "请先导出存档，并从系统托盘退出旧版。$\r$\n$\r$\n专注版使用现有存档，安装到独立目录，在桌面和开始菜单创建「流体云专注版」快捷方式。$\r$\n$\r$\n安装不会启动程序或更改旧版的自启动设置。"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_TEXT "请从桌面或开始菜单打开「流体云专注版」。若旧版仍在运行，请先从托盘退出。"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"

!define RegKey "Software\Microsoft\Windows\CurrentVersion\Uninstall\FluidCloud-Todo-Focus"
Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "请在 64 位 Windows 上安装。"
    Abort
  ${EndIf}
  StrCpy $INSTDIR "$LOCALAPPDATA\Programs\FluidCloud-Todo-Focus"
FunctionEnd

Section "流体云专注版"
  SetShellVarContext current
  SetOutPath "$INSTDIR"
  File "out\fluid-cloud-todo.exe"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$DESKTOP\流体云专注版.lnk" "$INSTDIR\fluid-cloud-todo.exe"
  CreateShortcut "$SMPROGRAMS\流体云专注版.lnk" "$INSTDIR\fluid-cloud-todo.exe"
  WriteRegStr HKCU "${RegKey}" "DisplayName" "流体云专注版"
  WriteRegStr HKCU "${RegKey}" "DisplayVersion" "1.4.0"
  WriteRegStr HKCU "${RegKey}" "DisplayIcon" "$INSTDIR\fluid-cloud-todo.exe"
  WriteRegStr HKCU "${RegKey}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${RegKey}" "NoModify" 1
  WriteRegDWORD HKCU "${RegKey}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  Delete "$INSTDIR\fluid-cloud-todo.exe"
  Delete "$DESKTOP\流体云专注版.lnk"
  Delete "$SMPROGRAMS\流体云专注版.lnk"
  DeleteRegKey HKCU "${RegKey}"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
