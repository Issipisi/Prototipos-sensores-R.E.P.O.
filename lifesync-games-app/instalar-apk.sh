#!/bin/bash

echo "========================================"
echo "  Instalador de APK - LifeSync Games"
echo "========================================"
echo ""

# Cambiar al directorio del script
cd "$(dirname "$0")"

APK_PATH="android/app/build/outputs/apk/release/app-release.apk"

if [ ! -f "$APK_PATH" ]; then
    echo "ERROR: No se encuentra el APK en $APK_PATH"
    echo ""
    echo "Ejecuta primero: ./generar-apk.sh"
    exit 1
fi

echo "Verificando dispositivos conectados..."
adb devices

echo ""
echo "Instalando APK en el dispositivo..."
adb install -r "$APK_PATH"

if [ $? -eq 0 ]; then
    echo ""
    echo "========================================"
    echo "  APK instalado exitosamente!"
    echo "========================================"
    echo ""
else
    echo ""
    echo "========================================"
    echo "  ERROR al instalar el APK"
    echo "========================================"
    echo ""
    echo "Asegúrate de:"
    echo "1. Tener un dispositivo Android conectado por USB"
    echo "2. Tener 'Depuración USB' habilitada"
    echo "3. Aceptar el diálogo de depuración USB en el dispositivo"
    echo ""
    exit 1
fi

