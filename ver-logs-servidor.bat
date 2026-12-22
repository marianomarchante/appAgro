@echo off
setlocal EnableExtensions
chcp 65001 >nul
pushd "%~dp0"
set "SERVER_USER=mm"
set "SERVER_HOST=192.168.100.190"
set "SERVER_PORT=22"
if exist ".env.deploy" (
    for /f "usebackq eol=# tokens=1,* delims==" %%A in (".env.deploy") do (
        if not "%%~A"=="" set "%%~A=%%~B"
    )
)
echo === Estado de contenedores y logs en %SERVER_HOST% ===
ssh -p %SERVER_PORT% %SERVER_USER%@%SERVER_HOST% "docker ps -a --filter name=agrocopiloto; echo ''; echo '--- CLOUDFLARED LOGS ---'; docker logs --tail=40 agrocopiloto-cloudflared 2>&1; echo ''; echo '--- BACKEND LOGS ---'; docker logs --tail=40 agrocopiloto-backend 2>&1"
echo.
popd
pause
