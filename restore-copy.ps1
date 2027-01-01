param([Parameter(Mandatory=$true)][string]$Snapshot,[Parameter(Mandatory=$true)][string]$NewFile)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Security
$raw=[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes((Resolve-Path -LiteralPath $Snapshot).Path),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)
$stream=[IO.File]::Open($NewFile,[IO.FileMode]::CreateNew)
try { $stream.Write($raw,0,$raw.Length) } finally { $stream.Dispose() }
