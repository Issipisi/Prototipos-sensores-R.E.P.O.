# Guía para Generar APK de LifeSync Games

Esta guía te ayudará a generar un APK para instalar la aplicación en tu dispositivo Android y compartirlo con otros para testing.

## 📋 Prerrequisitos

1. **Node.js** instalado (versión 18 o superior)
2. **Java JDK** (versión 17 recomendada)
3. **Android Studio** instalado con:
   - Android SDK Platform 33 o superior
   - Android SDK Build Tools
   - Android SDK Platform Tools

## 🚀 Método Rápido: Generar APK Standalone (Sin Servidor)

**⚠️ IMPORTANTE:** Para que la app funcione sin servidor de Expo, debes generar un APK de **RELEASE**, no de debug.

### Opción 1: Usando el Script Automático (Recomendado)

```bash
# 1. Navegar a la carpeta de la app
cd "LifeSync-Games App"

# 2. Ejecutar el script
# En Windows:
generar-apk.bat

# En Linux/Mac:
chmod +x generar-apk.sh
./generar-apk.sh
```

El APK se generará en:
```
android/app/build/outputs/apk/release/app-release.apk
```

### Opción 2: Usando Gradle directamente

```bash
# 1. Navegar a la carpeta de la app
cd "LifeSync-Games App"

# 2. Navegar a la carpeta android
cd android

# 3. Generar APK de RELEASE (standalone, sin servidor)
# En Windows:
gradlew.bat assembleRelease

# En Linux/Mac:
./gradlew assembleRelease
```

El APK se generará en:
```
android/app/build/outputs/apk/release/app-release.apk
```

**Nota:** El APK de release está optimizado, no requiere servidor de Expo, y funciona completamente standalone.

### Opción 3: Usando Expo (Solo para desarrollo)

⚠️ **No recomendado para distribución** - Este método genera un APK que puede requerir servidor de desarrollo.

```bash
# Desde la raíz del proyecto
cd "LifeSync-Games App"
npx expo run:android --variant release
```

**Recomendación:** Usa el método de Gradle directamente (`assembleRelease`) para garantizar que funcione sin servidor.

## 📦 Método Avanzado: Generar APK de Release

El APK de release es más optimizado y apropiado para distribución. Requiere configuración de firma.

### Paso 1: Generar un Keystore (Solo la primera vez)

```bash
# Navegar a la carpeta android/app
cd "LifeSync-Games App/android/app"

# Generar keystore (reemplaza los valores con tus datos)
keytool -genkeypair -v -storetype PKCS12 -keystore lifesync-release.keystore -alias lifesync-key -keyalg RSA -keysize 2048 -validity 10000

# Te pedirá:
# - Contraseña del keystore (guárdala bien)
# - Información personal (nombre, organización, etc.)
```

**⚠️ IMPORTANTE:** Guarda el archivo `lifesync-release.keystore` y la contraseña en un lugar seguro. Sin ellos no podrás actualizar la app.

### Paso 2: Configurar el Keystore en Gradle

Edita el archivo `android/app/build.gradle` y agrega la configuración de release:

```gradle
signingConfigs {
    debug {
        storeFile file('debug.keystore')
        storePassword 'android'
        keyAlias 'androiddebugkey'
        keyPassword 'android'
    }
    release {
        storeFile file('lifesync-release.keystore')
        storePassword 'TU_CONTRASEÑA_AQUI'
        keyAlias 'lifesync-key'
        keyPassword 'TU_CONTRASEÑA_AQUI'
    }
}
buildTypes {
    release {
        signingConfig signingConfigs.release
        // ... resto de la configuración
    }
}
```

**⚠️ SEGURIDAD:** Para producción, usa variables de entorno en lugar de poner la contraseña directamente:

1. Crea un archivo `android/gradle.properties` (si no existe) y agrega:
```properties
LIFESYNC_RELEASE_STORE_FILE=lifesync-release.keystore
LIFESYNC_RELEASE_KEY_ALIAS=lifesync-key
LIFESYNC_RELEASE_STORE_PASSWORD=tu_contraseña
LIFESYNC_RELEASE_KEY_PASSWORD=tu_contraseña
```

2. Luego en `build.gradle` usa:
```gradle
release {
    storeFile file(LIFESYNC_RELEASE_STORE_FILE)
    storePassword LIFESYNC_RELEASE_STORE_PASSWORD
    keyAlias LIFESYNC_RELEASE_KEY_ALIAS
    keyPassword LIFESYNC_RELEASE_KEY_PASSWORD
}
```

### Paso 3: Generar APK de Release

```bash
# Desde la carpeta android
cd "LifeSync-Games App/android"

# En Windows:
gradlew.bat assembleRelease

# En Linux/Mac:
./gradlew assembleRelease
```

El APK se generará en:
```
android/app/build/outputs/apk/release/app-release.apk
```

## 📱 Instalar el APK en tu Dispositivo

### Método 1: Transferencia USB

1. Conecta tu dispositivo Android a la computadora con un cable USB
2. Habilita "Depuración USB" en tu dispositivo:
   - Ve a Configuración > Acerca del teléfono
   - Toca 7 veces en "Número de compilación"
   - Regresa y ve a Configuración > Opciones de desarrollador
   - Activa "Depuración USB"
3. Copia el archivo APK a tu dispositivo
4. Abre el archivo APK en tu dispositivo y permite la instalación desde "Fuentes desconocidas" si es necesario

### Método 2: Instalación Directa con ADB

```bash
# Asegúrate de tener ADB instalado (viene con Android Studio)
# Conecta tu dispositivo y ejecuta:
adb install android/app/build/outputs/apk/debug/app-debug.apk
```

### Método 3: Compartir por Internet

1. Sube el APK a Google Drive, Dropbox, o similar
2. Comparte el enlace con los testers
3. Los testers deben descargar el APK y permitir instalación desde "Fuentes desconocidas"

## 🔧 Solución de Problemas

### Error: "SDK not found"
```bash
# Configura la variable de entorno ANDROID_HOME
# Windows:
set ANDROID_HOME=C:\Users\TU_USUARIO\AppData\Local\Android\Sdk

# Linux/Mac:
export ANDROID_HOME=$HOME/Library/Android/sdk
```

### Error: "Gradle sync failed"
```bash
cd android
gradlew clean
cd ..
npx expo prebuild --clean
```

### Error: "Keystore file not found"
- Verifica que el archivo keystore esté en `android/app/`
- Verifica la ruta en `build.gradle`

### El APK no se instala en el dispositivo
- Verifica que "Fuentes desconocidas" esté habilitado
- Desinstala versiones anteriores de la app primero
- Verifica que el dispositivo tenga suficiente espacio

## 📊 Comparación: Debug vs Release

| Característica | Debug APK | Release APK |
|---------------|-----------|-------------|
| Tamaño | Más grande | Optimizado (más pequeño) |
| Rendimiento | Más lento | Más rápido |
| Firma | Debug keystore | Release keystore |
| Uso | Testing interno | Distribución |
| Minificación | No | Sí (opcional) |
| **Requiere servidor Expo** | **Sí** ⚠️ | **No** ✅ |
| **Funciona standalone** | **No** | **Sí** ✅ |

**⚠️ IMPORTANTE:** El APK de **debug** puede requerir conexión al servidor de desarrollo de Expo. Para que funcione completamente sin servidor, **siempre genera un APK de RELEASE**.

## 📝 Notas Importantes

1. **APK de Debug:** Perfecto para testing rápido. No requiere configuración adicional.
2. **APK de Release:** Mejor para compartir con testers externos. Requiere keystore.
3. **Primera compilación:** Puede tardar 5-10 minutos mientras descarga dependencias.
4. **Compilaciones subsecuentes:** 1-3 minutos normalmente.
5. **Tamaño del APK:** Espera entre 30-80 MB dependiendo de las dependencias.

## 🎯 Scripts Rápidos

Puedes crear scripts para automatizar el proceso:

### Windows (generar-apk.bat)
```batch
@echo off
cd android
call gradlew.bat assembleDebug
echo.
echo APK generado en: android\app\build\outputs\apk\debug\app-debug.apk
pause
```

### Linux/Mac (generar-apk.sh)
```bash
#!/bin/bash
cd android
./gradlew assembleDebug
echo ""
echo "APK generado en: android/app/build/outputs/apk/debug/app-debug.apk"
```

