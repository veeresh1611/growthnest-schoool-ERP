@echo off
setlocal
set ROOT=%~dp0..

echo.
echo ============================================================================
echo  Starting School ERP by GrowthNest on http://0.0.0.0:8001 ...
echo  Local access: http://localhost:8001
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /i "IPv4"') do (
    for /f "tokens=* delims= " %%b in ("%%a") do echo  Office LAN access: http://%%b:8001
)
echo ============================================================================
echo.

cd /d "%ROOT%\backend"
set PYTHONPATH=.
".venv\Scripts\python.exe" -m uvicorn app.main:app --host 0.0.0.0 --port 8001 --proxy-headers --forwarded-allow-ips 127.0.0.1
pause
