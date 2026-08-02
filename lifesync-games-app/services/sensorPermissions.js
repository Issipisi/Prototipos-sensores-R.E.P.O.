// Manejo de permisos para sensores
import { Platform, Alert, NativeModules, PermissionsAndroid } from 'react-native';

const NativeStepCounter = NativeModules.StepCounter;

const buildStepPermissionStatus = async ({ requestPermissions = false } = {}) => {
  if (Platform.OS !== 'android' || !NativeStepCounter) {
    return {
      granted: false,
      available: false,
      needsPermission: false,
      error: 'El sensor de pasos robusto solo está disponible en Android nativo.',
      details: {
        availability: false,
        activityRecognitionGranted: false,
        notificationsGranted: false,
      },
    };
  }

  let availability = false;
  try {
    availability = await NativeStepCounter.isAvailable();
  } catch (error) {
    return {
      granted: false,
      available: false,
      needsPermission: false,
      error: 'No se pudo verificar la disponibilidad del sensor de pasos.',
      details: {
        availability: false,
        activityRecognitionGranted: false,
        notificationsGranted: false,
      },
    };
  }

  if (!availability) {
    return {
      granted: false,
      available: false,
      needsPermission: false,
      error: 'El dispositivo no tiene un sensor nativo de pasos disponible.',
      details: {
        availability: false,
        activityRecognitionGranted: false,
        notificationsGranted: false,
      },
    };
  }

  const details = {
    availability: true,
    activityRecognitionGranted: true,
    notificationsGranted: true,
  };

  if (Platform.Version >= 29) {
    const permissionName = PermissionsAndroid.PERMISSIONS.ACTIVITY_RECOGNITION;
    if (permissionName) {
      let granted = await PermissionsAndroid.check(permissionName);
      if (!granted && requestPermissions) {
        granted = (await PermissionsAndroid.request(permissionName)) === PermissionsAndroid.RESULTS.GRANTED;
      }
      details.activityRecognitionGranted = granted;
    }
  }

  if (Platform.Version >= 33) {
    const permissionName = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
    if (permissionName) {
      let granted = await PermissionsAndroid.check(permissionName);
      if (!granted && requestPermissions) {
        granted = (await PermissionsAndroid.request(permissionName)) === PermissionsAndroid.RESULTS.GRANTED;
      }
      details.notificationsGranted = granted;
    }
  }

  if (!details.activityRecognitionGranted) {
    return {
      granted: false,
      available: true,
      needsPermission: true,
      error: 'Se requiere permiso de actividad física para contar pasos.',
      details,
    };
  }

  if (!details.notificationsGranted) {
    return {
      granted: false,
      available: true,
      needsPermission: true,
      error: 'Se requiere permiso de notificaciones para mantener el conteo activo en segundo plano.',
      details,
    };
  }

  return {
    granted: true,
    available: true,
    needsPermission: false,
    gpsEnabled: false,
    backgroundGranted: true,
    details,
  };
};

export const requestSensorPermissions = async (sensorType) => {
  try {
    switch (sensorType) {
      case 'step_count':
        return await buildStepPermissionStatus({ requestPermissions: true });

      case 'app_sessions':
      case 'phone_usage':
        if (Platform.OS === 'android') {
          const { checkUsageStatsPermission } = require('./appUsageDetection');
          const permissionResult = await checkUsageStatsPermission();
          
          if (permissionResult.granted && !permissionResult.simulationMode) {
            return {
              granted: true,
              simulationMode: false,
              method: permissionResult.method || 'unknown',
            };
          }
          
          return {
            granted: false,
            error: 'Permisos de detección de apps no otorgados. Habilita el servicio de accesibilidad o el acceso a datos de uso.',
            needsPermission: true,
            simulationMode: false,
          };
        } else {
          return {
            granted: false,
            error: 'Detección real no disponible en iOS con Expo managed workflow.',
            simulationMode: false,
          };
        }

      case 'github_contributions':
        return { granted: true };

      default:
        return { granted: true };
    }
  } catch (error) {
    return {
      granted: false,
      error: error.message || 'Error al solicitar permisos',
    };
  }
};

// Verifica si un sensor está disponible
export const checkSensorAvailability = async (sensorType) => {
  try {
    switch (sensorType) {
      case 'step_count':
        return (await buildStepPermissionStatus({ requestPermissions: false })).available;
      default:
        return true;
    }
  } catch (error) {
    return false;
  }
};

export const getSensorPermissionStatus = async (sensorType) => {
  try {
    switch (sensorType) {
      case 'step_count':
        return await buildStepPermissionStatus({ requestPermissions: false });
      default:
        return await requestSensorPermissions(sensorType);
    }
  } catch (error) {
    return {
      granted: false,
      error: error.message || 'No se pudo verificar el estado de permisos',
    };
  }
};

// Muestra información sobre los permisos necesarios
export const showPermissionInfo = (sensorType) => {
  if (sensorType === 'step_count') {
    Alert.alert(
      'Información sobre el Sensor de Pasos',
      'Este sensor utiliza el contador de pasos nativo de Android para detectar y contar tus pasos con mucha más estabilidad.\n\n' +
      'SENSORES UTILIZADOS:\n' +
      '• Step Counter / Step Detector: Sensores nativos de Android\n' +
      '• Servicio foreground: Mantiene el conteo activo en segundo plano\n\n' +
      'SOBRE LOS PERMISOS:\n' +
      '• Actividad física: Necesaria para leer el contador de pasos\n' +
      '• Notificaciones: Necesarias para mantener el servicio foreground visible\n\n' +
      'La distancia se estima a partir de la cantidad de pasos, por lo que el GPS ya no es obligatorio para contar correctamente.\n\n' +
      'Si el dispositivo no trae sensor nativo de pasos, este sensor no podrá activarse.',
      [{ text: 'Entendido' }]
    );
  } else if (sensorType === 'app_sessions' || sensorType === 'phone_usage') {
    // Importar dinámicamente para evitar errores de importación circular
    const { showUsageStatsPermissionInfo } = require('./appUsageDetection');
    showUsageStatsPermissionInfo();
  }
};
