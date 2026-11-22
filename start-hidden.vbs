Option Explicit

Dim fso, shell, scriptDir
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
shell.CurrentDirectory = scriptDir
shell.Run "powershell.exe -ExecutionPolicy Bypass -NoProfile -STA -WindowStyle Hidden -File """ & scriptDir & "\start-with-progress.ps1""", 0, False
