import { NativeModules, Platform } from 'react-native';

const requestIgnoreBatteryOptimizations = async () => {
  if (Platform.OS !== 'android') return { supported: false, granted: false };
  try {
    const Intent = NativeModules.IntentLauncher || NativeModules.IntentLauncherModule;
    if (!Intent || !Intent.startActivity) {
      return { supported: false, granted: false };
    }
    // ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS
    await Intent.startActivity({
      action: 'android.settings.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
      data: 'package:' + Intent.getPackageName?.(),
    });
    return { supported: true, granted: true }; // El usuario decidirá en el sistema
  } catch (error) {
    console.warn('[BatteryOptimization] No se pudo solicitar ignorar optimizaciones:', error);
    return { supported: false, granted: false };
  }
};

export default requestIgnoreBatteryOptimizations;
