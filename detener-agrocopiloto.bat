@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

echo ============================================================
echo   AgroCopiloto - Deteniendo contenedores
echo ============================================================
echo.

docker compose down
if errorlevel 1 (
    echo [ERROR] No se pudieron detener los contenedores. Comprueba que Docker Desktop este abierto.
) else (
    echo.
    echo [OK] AgroCopiloto detenido. Tus datos de PostgreSQL y facturas se conservan intactos.
)

echo.
pause
endlocal
