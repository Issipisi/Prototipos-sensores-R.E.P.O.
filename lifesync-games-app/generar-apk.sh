#!/bin/bash

echo "========================================"
echo "  Generador de APK - LifeSync Games"
echo "========================================"
echo ""

# Cambiar al directorio del script
cd "$(dirname "$0")"

echo "[1/3] Verificando dependencias..."
if [ ! -f "android/gradlew" ]; then
    echo "ERROR: No se encuentra Gradle. Asegúrate de estar en la carpeta correcta."
    exit 1
fi

echo "[2/3] Limpiando builds anteriores..."
cd android
./gradlew clean > /dev/null 2>&1

echo "[3/3] Generando APK de release (standalone, sin servidor)..."
./gradlew assembleRelease

if [ $? -eq 0 ]; then
    echo ""
    echo "========================================"
    echo "  APK generado exitosamente!"
    echo "========================================"
    echo ""
    echo "Ubicación: android/app/build/outputs/apk/release/app-release.apk"
    echo ""
    echo "Para instalar en tu dispositivo:"
    echo "1. Conecta tu dispositivo por USB"
    echo "2. Ejecuta: adb install android/app/build/outputs/apk/release/app-release.apk"
    echo "   O copia el APK manualmente a tu dispositivo"
    echo ""
else
    echo ""
    echo "========================================"
    echo "  ERROR al generar el APK"
    echo "========================================"
    echo ""
    echo "Revisa los errores arriba y consulta GENERAR_APK.md para ayuda"
    echo ""
    exit 1
fi

