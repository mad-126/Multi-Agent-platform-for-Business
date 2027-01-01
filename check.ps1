$ErrorActionPreference = 'Stop'
Push-Location -LiteralPath $PSScriptRoot
try {
    $bin = Join-Path $PSScriptRoot '.venv\Scripts'
    & "$bin\ruff.exe" check .
    if ($LASTEXITCODE) {throw 'Ruff failed'}
    foreach ($file in Get-ChildItem -LiteralPath static -Filter '*.js') {
        node --check $file.FullName
        if ($LASTEXITCODE) {throw 'JS syntax error'}
    }
    node --test test_spark.cjs
    if ($LASTEXITCODE) {throw 'JS tests failed'}
    & "$bin\python.exe" -m pytest -n 2 --cov --cov-report=term --cov-report=html:data/coverage
    if ($LASTEXITCODE) {throw 'Python tests failed'}
    git diff --check
    if ($LASTEXITCODE) {throw 'Whitespace errors'}
    git diff --cached --check
    if ($LASTEXITCODE) {throw 'Staged whitespace errors'}
} finally {
    Pop-Location
}
