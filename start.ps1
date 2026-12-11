$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$BackendDir = Join-Path $Root "backend"
$FrontendDir = Join-Path $Root "frontend"

Write-Host "Starting Resume Ledger backend on http://127.0.0.1:8000 ..."
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd `"$BackendDir`"; python -m uvicorn app.main:app --host 127.0.0.1 --port 8000"

Write-Host "Starting Resume Ledger frontend on http://127.0.0.1:3000 ..."
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd `"$FrontendDir`"; `$env:NODE_OPTIONS='--use-system-ca'; npm run dev"
