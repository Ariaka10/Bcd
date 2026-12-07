; Ajouts à l'installateur Windows (repris automatiquement par electron-builder).
; Deux installateurs sont fabriqués :
; - Installer-BCD-x.y.z.exe (64 bits, Electron récent) : le cas général. Sur un Windows 32 bits, l'installation irait
;   jusqu'au bout, puis Windows refuserait de lancer BCD avec un message obscur (« Cette application ne peut pas
;   s'exécuter sur votre PC »). On prévient tout de suite, avec la solution.
; - Installer-32bits-BCD-x.y.z.exe (32 bits, Electron 43, le dernier qui existe en 32 bits) : version de secours.
;   Sur un Windows 64 bits, on conseille l'installateur habituel, sans l'imposer.
; APP_32 / APP_64 sont définis par electron-builder selon l'architecture fabriquée.
!include LogicLib.nsh
!include x64.nsh

!macro customInit
!ifdef APP_32
  ${If} ${RunningX64}
    ${If} ${Cmd} `MessageBox MB_YESNO|MB_ICONEXCLAMATION "Ceci est la version de secours de BCD, pour les Windows 32 bits.$\r$\n$\r$\nCet ordinateur a un Windows 64 bits : prenez plutôt Installer-BCD-${VERSION}.exe, plus récent et mieux protégé.$\r$\n$\r$\nInstaller quand même la version 32 bits ?" /SD IDYES IDNO`
      Quit
    ${EndIf}
  ${EndIf}
!else
  ${IfNot} ${RunningX64}
    MessageBox MB_OK|MB_ICONSTOP "Cet installateur est pour Windows 64 bits ; le Windows de cet ordinateur est en 32 bits.$\r$\n$\r$\nDeux solutions :$\r$\n- la version de secours Installer-32bits-BCD-${VERSION}.exe, sur la même page de téléchargement ;$\r$\n- mieux : réinstaller Windows en 64 bits si le processeur le permet (Paramètres > Système > Informations système > Type du système : processeur « x64 »). Voir configuration-requise.md sur la page de BCD." /SD IDOK
    Quit
  ${EndIf}
!endif
!macroend

; « BCD dans le navigateur » : même application, ouverte dans Edge, Firefox… au lieu de sa propre fenêtre
; (menu Démarrer seulement, pour ne pas encombrer le bureau). Version zip : fichier « BCD dans le navigateur.vbs ».
!macro customInstall
  CreateShortCut "$SMPROGRAMS\BCD dans le navigateur.lnk" "$INSTDIR\BCD.exe" "--navigateur" "$INSTDIR\BCD.exe" 0
!macroend

!macro customUnInstall
  Delete "$SMPROGRAMS\BCD dans le navigateur.lnk"
!macroend
