Option Explicit

' Silent launcher for DSH Pet (Windows).
' Electron resolution order: %DSH_ELECTRON% -> %USERPROFILE%\.dsh\electron\electron.exe

Dim shell, fso, root, appDir, electron, override
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

root = fso.GetParentFolderName(WScript.ScriptFullName)
appDir = fso.BuildPath(root, "packages\dsh-pet-win")

override = shell.ExpandEnvironmentStrings("%DSH_ELECTRON%")
If override = "%DSH_ELECTRON%" Then override = ""
If override <> "" Then
  electron = override
Else
  electron = fso.BuildPath(shell.ExpandEnvironmentStrings("%USERPROFILE%"), ".dsh\electron\electron.exe")
End If

If Not fso.FileExists(electron) Then
  MsgBox "Electron runtime not found:" & vbCrLf & electron & vbCrLf & vbCrLf & "Set DSH_ELECTRON to an electron.exe file and try again.", vbExclamation, "DSH Pet"
  WScript.Quit 1
End If

If Not fso.FileExists(fso.BuildPath(appDir, "main.js")) Then
  MsgBox "App files not found in: " & appDir, vbExclamation, "DSH Pet"
  WScript.Quit 1
End If

shell.CurrentDirectory = appDir
shell.Run """" & electron & """ """ & appDir & """", 1, False
