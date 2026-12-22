@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

echo ============================================================
echo   AgroCopiloto - Iniciando aplicacion con Docker Compose
echo ============================================================
echo.

where docker >nul 2>&1
if errorlevel 1 (
    echo [ERROR] No se encontro Docker en este equipo.
    echo Instala Docker Desktop para Windows: https://www.docker.com/products/docker-desktop/
    echo.
    pause
    exit /b 1
)

docker info >nul 2>&1
if errorlevel 1 (
    echo [AVISO] Docker Desktop no esta en ejecucion.
    echo Abre Docker Desktop, espera a que aparezca "Engine running" y vuelve a ejecutar este archivo.
    echo.
    pause
    exit /b 1
)

if not exist ".env" (
    echo [INFO] No se encontro .env. Creando uno a partir de .env.example...
    copy /Y ".env.example" ".env" >nul
    echo [AVISO] Recuerda revisar tu GEMINI_API_KEY dentro del archivo .env.
)

echo [1/2] Construyendo y levantando contenedores (PostgreSQL + Backend + Frontend)...
docker compose up -d --build
if errorlevel 1 (
    echo.
    echo [ERROR] Ocurrio un problema al levantar los contenedores.
    echo Puedes ver los logs ejecutando: docker compose logs -f
    echo.
    pause
    exit /b 1
)

echo.
echo [2/2] Esperando a que AgroCopiloto este listo en http://localhost:3000 ...
powershell -NoProfile -Command "$ok=$false; for($i=0; $i -lt 30; $i++){ try { $r = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:3000/api/health' -TimeoutSec 2; if($r.StatusCode -eq 200){ $ok=$true; break } } catch {}; Start-Sleep -Seconds 2 }; if($ok){ exit 0 } else { exit 1 }"

if errorlevel 1 (
    echo [AVISO] Los contenedores siguen arrancando. Espera unos segundos y abre http://localhost:3000
) else (
    echo [OK] AgroCopiloto esta en marcha. Abriendo en el navegador...
    start "" "http://localhost:3000"
)

echo.
echo Para detener la aplicacion mas tarde, haz doble clic en: detener-agrocopiloto.bat
echo.
pause
endlocal
