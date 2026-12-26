; Der frühere Launcher (bis 2.1.6) wird überschrieben, nicht deinstalliert. Diese Dateien hatte nur er.
!macro NSIS_HOOK_POSTINSTALL
  Delete "$INSTDIR\salami-capture.exe"
  Delete "$INSTDIR\avcodec-62.dll"
  Delete "$INSTDIR\avformat-62.dll"
  Delete "$INSTDIR\avutil-60.dll"
  Delete "$INSTDIR\swresample-6.dll"
  Delete "$INSTDIR\graphics-hook32.dll"
  Delete "$INSTDIR\graphics-hook64.dll"
  Delete "$INSTDIR\licenses\ffmpeg-LICENSE.txt"
  Delete "$INSTDIR\licenses\ffmpeg-NOTICE.txt"
  Delete "$INSTDIR\licenses\graphics-hook-NOTICE.txt"
  RMDir "$INSTDIR\licenses"
  Delete "$INSTDIR\mods\salami-core-*.jar"
  RMDir "$INSTDIR\mods"
  Delete "$INSTDIR\referral_code.txt"
!macroend
