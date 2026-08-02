import { NativeModules, Platform, PermissionsAndroid } from 'react-native';

const ServiceModule = NativeModules.SensorForegroundService;

const isAvailable = Platform.OS === 'android' && !!ServiceModule;

const requestNotificationPermission = async () => {
  if (Platform.OS !== 'android') return true;
  // POST_NOTIFICATIONS es runtime desde Android 13 (API 33)
  if (Platform.Version < 33) return true;
  try {
    const result = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS
    );
    return result === PermissionsAndroid.RESULTS.GRANTED;
  } catch (error) {
    console.warn('[ForegroundService] No se pudo solicitar permiso de notificaciones:', error);
    return false;
  }
};

export const startForegroundService = async ({
  title = 'LifeSync en marcha',
  text = 'Los sensores siguen activos para registrar tu actividad.',
} = {}) => {
  if (!isAvailable) return false;
  try {
    const hasNotif = await requestNotificationPermission();
    if (!hasNotif) {
      console.warn('[ForegroundService] Permiso de notificaciones denegado, no se inicia servicio.');
      return false;
    }
    await ServiceModule.startService(title, text);
    return true;
  } catch (error) {
    console.warn('[ForegroundService] No se pudo iniciar:', error);
    return false;
  }
};

export const stopForegroundService = async () => {
  if (!isAvailable) return;
  try {
    await ServiceModule.stopService();
  } catch (error) {
    console.warn('[ForegroundService] No se pudo detener:', error);
  }
};
