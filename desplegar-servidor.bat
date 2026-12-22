@echo off
setlocal EnableExtensions
chcp 65001 >nul

pushd "%~dp0"

rem ============================================================================
rem AgroCopiloto - Instalacion y Despliegue remoto en servidor 192.168.100.190
rem ============================================================================
rem Igual que en Subven2 (SIGESUB), despliega por SCP + SSH sin sobreescribir
rem el .env del servidor ni perder los datos de PostgreSQL ni archivos subidos.
rem
rem Personalizacion opcional en .env.deploy (excluido de Git):
rem   SERVER_USER=mm
rem   SERVER_HOST=192.168.100.190
rem   SERVER_PORT=22
rem   REMOTE_DIR=/home/mm/appAgro
rem   FRONTEND_PORT=3010
rem   PUBLIC_URL=https://agro.villartero.com
rem ============================================================================

set "SERVER_USER=mm"
set "SERVER_HOST=192.168.100.190"
set "SERVER_PORT=22"
set "REMOTE_DIR=/home/mm/appAgro"
set "FRONTEND_PORT=3010"
set "PUBLIC_URL=https://agro.villartero.com"

if exist ".env.deploy" (
    for /f "usebackq eol=# tokens=1,* delims==" %%A in (".env.deploy") do (
        if not "%%~A"=="" set "%%~A=%%~B"
    )
)

rem Leer GEMINI_API_KEY y CLOUDFLARE_TUNNEL_TOKEN del .env local para inicializar en el servidor
set "LOCAL_GEMINI_KEY="
set "LOCAL_CF_TOKEN="
if exist ".env" (
    for /f "usebackq eol=# tokens=1,* delims==" %%A in (".env") do (
        if /i "%%~A"=="GEMINI_API_KEY" set "LOCAL_GEMINI_KEY=%%~B"
        if /i "%%~A"=="CLOUDFLARE_TUNNEL_TOKEN" set "LOCAL_CF_TOKEN=%%~B"
    )
)

echo ============================================================================
echo   AgroCopiloto - Despliegue en Servidor (%SERVER_HOST%)
echo   Destino : %SERVER_USER%@%SERVER_HOST%:%REMOTE_DIR%
echo   Puerto  : %FRONTEND_PORT%  (sin conflicto con ElCrisol:3001, Aterrizamos:3002 ni Subven2:3003)
echo   URL     : %PUBLIC_URL%
echo ============================================================================
echo.

for %%T in (tar scp ssh) do (
    where %%T >nul 2>&1
    if errorlevel 1 (
        echo [ERROR] No se encuentra '%%T' en Windows.
        goto :fail
    )
)

rem ----------------------------------------------------------------------------
rem PASO 1: COPIA DE SEGURIDAD AUTOMATICA EN GITHUB (origin main)
rem ----------------------------------------------------------------------------
if exist ".git" (
    echo [1/4] Sincronizando copia de seguridad en GitHub...
    where node >nul 2>&1
    if not errorlevel 1 (
        if exist "scripts\backup-github.cjs" (
            node scripts\backup-github.cjs
            if errorlevel 1 (
                echo [AVISO] No se pudo sincronizar con GitHub ahora. Continuando despliegue...
            )
            goto :AFTER_GITHUB
        )
    )
    where git >nul 2>&1
    if not errorlevel 1 (
        git add -A
        git diff --cached --quiet
        if errorlevel 1 (
            git commit -m "deploy: actualizacion automatica AgroCopiloto"
        )
        git push -u origin main
        if errorlevel 1 (
            echo [AVISO] No se pudo subir a GitHub ahora. Continuando despliegue...
        )
    ) else (
        echo [AVISO] No se encontro 'git' en el PATH. Omitiendo sincronizacion con GitHub.
    )
) else (
    echo [1/4] Sin repositorio Git local; omitiendo respaldo en GitHub.
)
:AFTER_GITHUB
echo.

rem ----------------------------------------------------------------------------
rem PASO 2: EMPAQUETAR CODIGO (SIN .env, node_modules, .next NI TEMPORALES)
rem ----------------------------------------------------------------------------
set "ARCHIVE=%TEMP%\agrocopiloto-deploy.tar.gz"
if exist "%ARCHIVE%" del /f /q "%ARCHIVE%" >nul 2>&1

echo [2/4] Empaquetando AgroCopiloto...
tar --exclude=node_modules --exclude=.next --exclude=.git --exclude=__pycache__ --exclude=.venv --exclude=venv --exclude=.env --exclude=.env.local --exclude=.env.deploy --exclude=*.tar.gz --exclude=*.bat -czf "%ARCHIVE%" .
if errorlevel 1 (
    echo [ERROR] Fallo al crear el paquete %ARCHIVE%.
    goto :fail
)
echo [OK] Paquete creado en %ARCHIVE%.
echo.

rem ----------------------------------------------------------------------------
rem PASO 3: SUBIR PAQUETE AL SERVIDOR POR SCP
rem ----------------------------------------------------------------------------
echo [3/4] Subiendo paquete a %SERVER_USER%@%SERVER_HOST%...
scp -P %SERVER_PORT% "%ARCHIVE%" %SERVER_USER%@%SERVER_HOST%:/tmp/agrocopiloto-deploy.tar.gz
if errorlevel 1 (
    if exist "%ARCHIVE%" del /f /q "%ARCHIVE%" >nul 2>&1
    echo [ERROR] Fallo al subir el paquete por SCP.
    goto :fail
)
if exist "%ARCHIVE%" del /f /q "%ARCHIVE%" >nul 2>&1
echo [OK] Paquete subido correctamente.
echo.

rem ----------------------------------------------------------------------------
rem PASO 4: CREAR CARPETA, INICIALIZAR .env, CONSTRUIR DOCKER Y VERIFICAR SALUD
rem ----------------------------------------------------------------------------
echo [4/4] Instalando y arrancando AgroCopiloto en %REMOTE_DIR%...
ssh -o ServerAliveInterval=15 -o ServerAliveCountMax=40 -p %SERVER_PORT% %SERVER_USER%@%SERVER_HOST% "set -e; mkdir -p '%REMOTE_DIR%'; tar -tzf /tmp/agrocopiloto-deploy.tar.gz >/dev/null; rm -rf '%REMOTE_DIR%/frontend/src' '%REMOTE_DIR%/backend/app'; tar -xzf /tmp/agrocopiloto-deploy.tar.gz -C '%REMOTE_DIR%'; rm -f /tmp/agrocopiloto-deploy.tar.gz; cd '%REMOTE_DIR%'; sed -i 's/\r$//' backend/entrypoint.sh scripts/*.sh; chmod +x backend/entrypoint.sh scripts/*.sh; bash scripts/init-server-env.sh '%LOCAL_GEMINI_KEY%' '%LOCAL_CF_TOKEN%'; PROFILE_FLAG=''; if grep -qE '^CLOUDFLARE_TUNNEL_TOKEN=[^[:space:]]+' .env 2>/dev/null; then PROFILE_FLAG='--profile cloudflare'; echo '==> Cloudflare Tunnel activado automaticamente.'; fi; if ! docker compose ${PROFILE_FLAG} up -d --build; then echo '=== LOGS DE agrocopiloto-backend ==='; docker logs --tail=80 agrocopiloto-backend 2>&1 || true; exit 1; fi; docker image prune -f >/dev/null 2>&1 || true; PORT_CHECK=$(grep -E '^FRONTEND_PORT=' .env 2>/dev/null | cut -d= -f2 | tr -d '\r' || true); PORT_CHECK=${PORT_CHECK:-3010}; echo '==> Esperando a que AgroCopiloto responda en /api/health...'; OK=0; for i in $(seq 1 25); do if curl -sf http://127.0.0.1:${PORT_CHECK}/api/health >/dev/null 2>&1; then OK=1; break; fi; sleep 3; done; docker compose ${PROFILE_FLAG} ps; curl -sS http://127.0.0.1:${PORT_CHECK}/api/health; echo ''; if [ $OK -ne 1 ]; then echo '=== LOGS DE agrocopiloto-backend ==='; docker logs --tail=80 agrocopiloto-backend 2>&1 || true; echo '[ERROR] AgroCopiloto no respondio a tiempo.'; exit 1; fi"
if errorlevel 1 (
    echo.
    echo [ERROR] Ocurrio un fallo durante la instalacion/arranque en el servidor.
    goto :fail
)

echo.
echo ============================================================================
echo   [OK] AGROCOPILOTO INSTALADO Y FUNCIONANDO EN EL SERVIDOR
echo   Carpeta : %REMOTE_DIR%
echo   Acceso  : %PUBLIC_URL%
echo ============================================================================
echo.
start "" "%PUBLIC_URL%"
goto :ok

:ok
popd
pause
exit /b 0

:fail
popd
echo.
pause
exit /b 1
