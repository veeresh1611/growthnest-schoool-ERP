@echo off
setlocal
set ROOT=%~dp0..

powershell -NoProfile -Command "try { Invoke-WebRequest -Uri 'http://127.0.0.1:8001/api/health' -UseBasicParsing -TimeoutSec 2 | Out-Null; exit 0 } catch { exit 1 }"
if errorlevel 1 (
    echo Starting School ERP by GrowthNest on http://0.0.0.0:8001 in background window...
    start "School ERP by GrowthNest Server (8001)" /D "%ROOT%\backend" cmd /k "set PYTHONPATH=. && .venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8001 --proxy-headers --forwarded-allow-ips 127.0.0.1"
    timeout /t 4 /nobreak >nul
) else (
    echo School ERP by GrowthNest is already running on http://127.0.0.1:8001.
)

set CF=
if exist "C:\Program Files (x86)\cloudflared\cloudflared.exe" set CF=C:\Program Files (x86)\cloudflared\cloudflared.exe
if exist "C:\Program Files\cloudflared\cloudflared.exe" set CF=C:\Program Files\cloudflared\cloudflared.exe
if "%CF%"=="" (
    echo cloudflared not found. Install it with: winget install --id Cloudflare.cloudflared -e
    pause
    exit /b 1
)

if exist "%~dp0tunnel_token.txt" (
    set /p CF_TOKEN=<"%~dp0tunnel_token.txt"
)
if not "%CF_TOKEN%"=="" (
    echo Starting permanent Cloudflare Tunnel via tunnel_token.txt...
    "%CF%" tunnel --protocol http2 run --token %CF_TOKEN%
    pause
    exit /b 0
)

echo.
echo ============================================================================
echo  Starting FREE Cloudflare Quick Tunnel for School ERP (http://127.0.0.1:8001)
echo  Copy the https://....trycloudflare.com URL below and share it with anyone!
echo  Keep this window open while your friend or clients are accessing the site.
echo ============================================================================
echo.
"%CF%" tunnel --protocol http2 --no-autoupdate --url http://127.0.0.1:8001
pause
