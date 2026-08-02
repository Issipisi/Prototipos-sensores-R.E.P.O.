# Generar APK Standalone (Sin Servidor de Expo)

Esta guía te ayudará a generar un APK que funcione completamente sin necesidad de un servidor de Expo.

## ⚠️ Problema Común

Si al abrir la app te pide un servidor de Expo, significa que estás usando un APK de **debug** que requiere conexión al servidor de desarrollo.

## ✅ Solución: Generar APK de Release

El APK de **release** funciona completamente standalone, sin necesidad de servidor.

## 🚀 Pasos para Generar APK Standalone

### Método 1: Script Automático (Más Fácil)

```bash
cd "LifeSync-Games App"
generar-apk.bat    # Windows
./generar-apk.sh   # Linux/Mac
```

### Método 2: Manual con Gradle

```bash
cd "LifeSync-Games App/android"
gradlew.bat assembleRelease    # Windows
./gradlew assembleRelease      # Linux/Mac
```

## 📍 Ubicación del APK

El APK standalone se generará en:
```
android/app/build/outputs/apk/release/app-release.apk
```

## 🔑 Configuración de Firma

Por defecto, el APK de release usa el keystore de debug para facilitar el testing. Para producción, deberías generar tu propio keystore (ver `GENERAR_APK.md`).

## ✅ Verificación

Después de instalar el APK de release:
- ✅ La app debe abrirse sin pedir servidor de Expo
- ✅ Debe funcionar completamente offline
- ✅ No requiere conexión al servidor de desarrollo

## 🔧 Configuración Aplicada

Para que funcione sin servidor, se han configurado:

1. **app.json**: Actualizaciones de Expo deshabilitadas
   ```json
   "updates": {
     "enabled": false
   }
   ```

2. **AndroidManifest.xml**: Actualizaciones deshabilitadas
   ```xml
   <meta-data android:name="expo.modules.updates.ENABLED" android:value="false"/>
   <meta-data android:name="expo.modules.updates.EXPO_UPDATES_CHECK_ON_LAUNCH" android:value="NEVER"/>
   ```

3. **Build Type**: Release (no debug)

## 📝 Notas Importantes

- **Siempre usa `assembleRelease`** para generar APKs de distribución
- El APK de release está optimizado y es más pequeño
- No requiere servidor de desarrollo
- Funciona completamente standalone

## 🐛 Solución de Problemas

### La app sigue pidiendo servidor de Expo

1. Verifica que estés usando el APK de **release**, no de debug
2. Desinstala versiones anteriores de la app
3. Limpia el build y recompila:
   ```bash
   cd android
   gradlew clean
   gradlew assembleRelease
   ```

### Error al compilar release

Si tienes problemas con la firma, el build.gradle está configurado para usar el keystore de debug por defecto. Esto es suficiente para testing, pero para producción deberías generar tu propio keystore.

