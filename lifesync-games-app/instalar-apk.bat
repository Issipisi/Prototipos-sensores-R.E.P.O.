@echo off
setlocal EnableExtensions EnableDelayedExpansion
echo ========================================
echo   Instalador de APK - LifeSync Games
echo ========================================
echo.

cd /d "%~dp0"

REM Resolver ruta de adb (rutas comunes y luego PATH)
set "ADB="
if exist "%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe" set "ADB=%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe"
if not defined ADB if exist "%USERPROFILE%\AppData\Local\Android\Sdk\platform-tools\adb.exe" set "ADB=%USERPROFILE%\AppData\Local\Android\Sdk\platform-tools\adb.exe"
if not defined ADB for /f "delims=" %%P in ('where adb 2^>nul') do if not defined ADB set "ADB=%%P"
if not defined ADB (
    echo ERROR: adb no encontrado. Instala Platform Tools o agrega adb al PATH.
    echo Descarga: https://developer.android.com/tools/releases/platform-tools
    pause
    exit /b 1
)
echo Usando adb: %ADB%

REM Target (-e para emulador si se pasa como primer argumento)
set "ADB_TARGET="
if "%~1"=="-e" set "ADB_TARGET=-e"

REM Seleccionar APK: release si existe, si no debug (bloques simples para evitar errores de sintaxis)
set "APK_RELEASE=android\app\build\outputs\apk\release\app-release.apk"
set "APK_DEBUG=android\app\build\outputs\apk\debug\app-debug.apk"
set "APK_PATH="
if exist "%APK_RELEASE%" (
    set "APK_PATH=%APK_RELEASE%"
) else (
    if exist "%APK_DEBUG%" (
        set "APK_PATH=%APK_DEBUG%"
    )
)
if not defined APK_PATH (
    echo ERROR: No se encuentra APK ni en release ni en debug.
    echo Esperado: %APK_RELEASE% o %APK_DEBUG%
    echo Ejecuta: generar-apk.bat ^(release^) o ./gradlew.bat assembleDebug
    pause
    exit /b 1
)
echo Usando APK: %APK_PATH%

echo Verificando dispositivos conectados...
"%ADB%" devices

echo.
echo Instalando APK en el dispositivo...
REM Desinstalar versión previa para evitar conflictos de firma/datos
"%ADB%" %ADB_TARGET% uninstall com.lifesync.games >nul 2>&1
REM Limpiar caché de app antes de reinstalar (si está instalada)
"%ADB%" %ADB_TARGET% shell pm clear com.lifesync.games >nul 2>&1
REM Instalar/reinstalar APK
"%ADB%" %ADB_TARGET% install -r "%APK_PATH%"

if errorlevel 1 (
    echo.
    echo ========================================
    echo   ERROR al instalar el APK
    echo ========================================
    echo.
    echo Asegurate de:
    echo 1. Tener un dispositivo Android conectado por USB
    echo 2. Tener "Depuracion USB" habilitada
    echo 3. Aceptar el dialogo de depuracion USB en el dispositivo
    echo.
) else (
    echo.
    echo ========================================
    echo   APK instalado exitosamente!
    echo ========================================
    echo.
)

pause
endlocal
