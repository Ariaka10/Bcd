; Ajouts à l'installateur Windows (repris automatiquement par electron-builder).
; BCD n'existe qu'en 64 bits (Electron ne fabrique plus de version 32 bits pour Windows) : sur un Windows 32 bits,
; l'installation irait jusqu'au bout, puis Windows refuserait de lancer BCD avec un message obscur
; (« Cette application ne peut pas s'exécuter sur votre PC »). On prévient tout de suite, avec la solution.
!include LogicLib.nsh
!include x64.nsh

!macro customInit
  ${IfNot} ${RunningX64}
    MessageBox MB_OK|MB_ICONSTOP "BCD ne peut pas fonctionner sur cet ordinateur : son Windows est en 32 bits.$\r$\n$\r$\nBCD a besoin de Windows 10 ou 11 en 64 bits.$\r$\n$\r$\nPour le vérifier : Paramètres > Système > Informations système > Type du système. Si le processeur est « x64 », Windows peut être réinstallé en 64 bits (la même licence fonctionne). Voir le fichier configuration-requise.md sur la page de BCD." /SD IDOK
    Quit
  ${EndIf}
!macroend
