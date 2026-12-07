' BCD dans le navigateur : lance BCD sans fenetre et l'ouvre dans le navigateur habituel (Edge, Firefox...).
' Pour l'arreter : bouton "Fermer BCD" dans la page, ou icone BCD pres de l'horloge.
Set fso = CreateObject("Scripting.FileSystemObject")
exe = fso.BuildPath(fso.GetParentFolderName(WScript.ScriptFullName), "BCD.exe")
CreateObject("WScript.Shell").Run """" & exe & """ --navigateur", 0, False
