@echo off
echo ========================================
echo   Generador de APK - LifeSync Games
echo ========================================
echo.

cd /d "%~dp0"

REM Limpiar cache de Metro/Expo y nativo (opcional pero recomendado)
echo [0/3] Limpiando caches de Metro/Expo...
if exist "%LOCALAPPDATA%\Temp\metro-cache" rd /s /q "%LOCALAPPDATA%\Temp\metro-cache" >nul 2>&1
if exist "%LOCALAPPDATA%\Temp\haste-map-*" rd /s /q "%LOCALAPPDATA%\Temp\haste-map-*" >nul 2>&1
if exist ".expo" rd /s /q ".expo" >nul 2>&1
if exist "node_modules\.cache" rd /s /q "node_modules\.cache" >nul 2>&1

echo [1/3] Verificando dependencias...
if not exist "android\gradlew.bat" (
    echo ERROR: No se encuentra Gradle. Asegurate de estar en la carpeta correcta.
    pause
    exit /b 1
)

echo [2/3] Limpiando builds anteriores...
cd android
call gradlew.bat clean >nul 2>&1

echo [3/3] Generando APK de release (standalone, sin servidor)...
call gradlew.bat assembleRelease

if %ERRORLEVEL% EQU 0 (
    echo.
    echo ========================================
    echo   APK generado exitosamente!
    echo ========================================
    echo.
    echo Ubicacion: android\app\build\outputs\apk\release\app-release.apk
    echo.
    echo Para instalar en tu dispositivo:
    echo 1. Conecta tu dispositivo por USB
    echo 2. Ejecuta: adb install android\app\build\outputs\apk\release\app-release.apk
    echo    O copia el APK manualmente a tu dispositivo
    echo.
) else (
    echo.
    echo ========================================
    echo   ERROR al generar el APK
    echo ========================================
    echo.
    echo Revisa los errores arriba y consulta GENERAR_APK.md para ayuda
    echo.
)

pause

