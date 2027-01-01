param([string]$Destination = (Join-Path $env:LOCALAPPDATA 'YRVAL-Backups'))
$ErrorActionPreference = 'Stop'
Push-Location -LiteralPath $PSScriptRoot
try {
    $id = git rev-parse --short HEAD
    if ($LASTEXITCODE) {throw 'Cannot determine Git revision'}
    $dir = Join-Path $Destination ("{0}-{1}" -f (Get-Date -Format 'yyyyMMdd-HHmmss-fff'), $id)
    New-Item -ItemType Directory -Path $dir | Out-Null
    $bundle = Join-Path $dir 'source.bundle'
    git bundle create $bundle HEAD
    if ($LASTEXITCODE) {throw 'Cannot create Git backup'}
    git bundle verify $bundle
    if ($LASTEXITCODE) {throw 'Git backup verification failed'}
    # Never include secrets, databases or an environment in the source bundle.
    # Database snapshots are separate and only recoverable by this Windows profile.
    Add-Type -AssemblyName System.Security
    $scope = [Security.Cryptography.DataProtectionScope]::CurrentUser
    foreach($name in @('yrval.sqlite','history.sqlite')){
        $db = Join-Path 'data' $name
        if (!(Test-Path -LiteralPath $db)) {continue}
        $tmp = Join-Path $env:TEMP ("yrval-"+[guid]::NewGuid().ToString()+".sqlite")
        try {
            & '.\.venv\Scripts\python.exe' -c "import sqlite3,sys,pathlib; a=sqlite3.connect(pathlib.Path(sys.argv[1]).resolve().as_uri()+'?mode=ro',uri=True); b=sqlite3.connect(sys.argv[2]); a.backup(b); assert b.execute('PRAGMA integrity_check').fetchone()[0]=='ok'; a.close(); b.close()" $db $tmp
            if ($LASTEXITCODE) {throw 'Database snapshot failed'}
            $bytes=[IO.File]::ReadAllBytes($tmp)
            $file=Join-Path $dir "$name.dpapi"
            [IO.File]::WriteAllBytes($file,[Security.Cryptography.ProtectedData]::Protect($bytes,$null,$scope))
            $restored=[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($file),$null,$scope)
            if (![Linq.Enumerable]::SequenceEqual([byte[]]$bytes,[byte[]]$restored)) {throw 'Backup mismatch'}
        } finally {
            if(Test-Path -LiteralPath $tmp){Remove-Item -LiteralPath $tmp}
        }
    }
    Write-Output "Verified backup: $dir"
} finally {
    Pop-Location
}
