// Detección de apps en uso usando módulo nativo de Android
import { Platform, Linking, Alert, NativeModules, NativeEventEmitter, DeviceEventEmitter } from 'react-native';

let AppUsage = null;
let appUsageEmitter = DeviceEventEmitter;
let fallbackIntervalId = null;
let lastEmittedPackage = null;
const FALLBACK_INTERVAL_MS = 20000; // 20s polling de respaldo

try {
  if (NativeModules && NativeModules.AppUsage) {
    AppUsage = NativeModules.AppUsage;
    try {
      appUsageEmitter = new NativeEventEmitter(AppUsage);
    } catch (error) {
      appUsageEmitter = DeviceEventEmitter;
    }
  }
} catch (error) {
  appUsageEmitter = DeviceEventEmitter;
}

let currentAppPackage = null;
let currentAppListeners = [];

const emitAppChanged = (packageName, timestamp = Date.now()) => {
  if (!packageName) return;
  lastEmittedPackage = packageName;
  currentAppPackage = packageName;
  DeviceEventEmitter.emit('onAppChanged', { packageName, timestamp });
};
export const checkUsageStatsPermission = async () => {
  if (Platform.OS !== 'android') {
    return { 
      granted: false, 
      simulationMode: true,
      error: 'Detección de apps no disponible en iOS con Expo managed workflow.' 
    };
  }

  if (!AppUsage) {
    return { 
      granted: false, 
      needsManualPermission: true,
      simulationMode: true,
      error: 'Módulo nativo no disponible. Se requiere expo-dev-client y módulo nativo para detección real.' 
    };
  }

  try {
    let hasAccessibility = false;
    let hasUsageStats = false;
    
    if (AppUsage?.isAccessibilityServiceEnabled) {
      try {
        hasAccessibility = await AppUsage.isAccessibilityServiceEnabled();
      } catch (error) {
        // Ignorar errores menores
      }
    }
    
    if (AppUsage?.hasUsageStatsPermission) {
      try {
        hasUsageStats = await AppUsage.hasUsageStatsPermission();
      } catch (error) {
        // Ignorar errores menores
      }
    }
    
    if (hasAccessibility || hasUsageStats) {
      return { 
        granted: true, 
        simulationMode: false,
        method: hasAccessibility ? 'accessibility' : 'usage_stats'
      };
    }
    
    return { 
      granted: false, 
      needsManualPermission: true,
      simulationMode: true,
      method: 'none',
      error: 'Permisos no otorgados. Habilita el servicio de accesibilidad o el acceso a datos de uso.' 
    };
  } catch (error) {
    return { 
      granted: false,
      simulationMode: true,
      error: 'Error al verificar permisos. Funcionando en modo simulación.' 
    };
  }
};

// Abre la configuración de datos de uso
export const openUsageStatsSettings = () => {
  if (Platform.OS === 'android') {
    try {
      if (AppUsage && AppUsage.openUsageStatsSettings) {
        AppUsage.openUsageStatsSettings();
      } else {
        Linking.openURL('android.settings.USAGE_ACCESS_SETTINGS').catch(() => {
          Linking.openURL('android.settings.APPLICATION_DETAILS_SETTINGS').catch(() => {
            Linking.openSettings();
          });
        });
      }
    } catch (error) {
      Linking.openSettings();
    }
  }
};

// Abre la configuración de accesibilidad
export const openAccessibilitySettings = () => {
  if (Platform.OS === 'android') {
    try {
      if (AppUsage && AppUsage.openAccessibilitySettings) {
        AppUsage.openAccessibilitySettings();
      } else {
        Linking.openURL('android.settings.ACCESSIBILITY_SETTINGS').catch(() => {
          Linking.openSettings();
        });
      }
    } catch (error) {
      Linking.openSettings();
    }
  }
};

// Obtiene la app que está en primer plano
export const getCurrentApp = async () => {
  if (Platform.OS !== 'android') {
    return null;
  }

  // Fallback: usar UsageStats para última app en foreground
  const fallbackFromUsageStats = async () => {
    try {
      if (!AppUsage?.getUsageStats) return null;
      const end = Date.now();
      const start = end - 10 * 60 * 1000; // últimos 10 minutos
      const events = await AppUsage.getUsageStats(start, end);
      if (!events || !events.length) return null;
      // Tomar el evento más reciente
      let latest = null;
      for (const ev of events) {
        if (!ev?.packageName || typeof ev.timestamp !== 'number') continue;
        if (!latest || ev.timestamp > latest.timestamp) {
          latest = ev;
        }
      }
      if (latest?.packageName) {
        currentAppPackage = latest.packageName;
        return latest.packageName;
      }
      return null;
    } catch (error) {
      return null;
    }
  };

  try {
    if (AppUsage && AppUsage.getCurrentApp) {
      const app = await AppUsage.getCurrentApp();
      if (app) {
        currentAppPackage = app;
        return app;
      }
    }
    // Si no hay valor directo, intentar fallback por UsageStats
    const fromStats = await fallbackFromUsageStats();
    if (fromStats) return fromStats;
    return currentAppPackage;
  } catch (error) {
    // Intentar fallback si el llamado primario falló
    const fromStats = await fallbackFromUsageStats();
    if (fromStats) return fromStats;
    return currentAppPackage || null;
  }
};

export const startUsageStatsFallback = () => {
  if (fallbackIntervalId) {
    return;
  }
  fallbackIntervalId = setInterval(async () => {
    try {
      const app = await getCurrentApp();
      if (app && app !== lastEmittedPackage) {
        emitAppChanged(app, Date.now());
      }
    } catch (error) {
      // Ignorar errores menores en el polling
    }
  }, FALLBACK_INTERVAL_MS);
};

export const stopUsageStatsFallback = () => {
  if (fallbackIntervalId) {
    clearInterval(fallbackIntervalId);
    fallbackIntervalId = null;
  }
};

// Carga el historial de apps guardado
export const getSavedAppHistory = async () => {
  if (Platform.OS !== 'android') {
    return null;
  }

  try {
    if (AppUsage && AppUsage.getSavedAppHistory) {
      const history = await AppUsage.getSavedAppHistory();
      if (history && history.currentApp) {
        currentAppPackage = history.currentApp;
        
        if (history.history && history.history.length > 0 && currentAppListeners.length > 0) {
          const recentEvents = history.history.slice(-10);
          recentEvents.forEach((entry, index) => {
            setTimeout(() => {
              const event = {
                packageName: entry.packageName,
                timestamp: entry.timestamp
              };
              currentAppListeners.forEach(listener => {
                try {
                  if (listener._listener) {
                    listener._listener(event);
                  }
                } catch (error) {
                  // Ignorar errores menores
                }
              });
            }, index * 100);
          });
        }
      }
      return history;
    }
    return null;
  } catch (error) {
    return null;
  }
};

// Procesa eventos guardados y los envía a los listeners
export const processSavedEvents = async () => {
  if (Platform.OS !== 'android') {
    return;
  }

  try {
    const history = await getSavedAppHistory();
    if (history && history.currentApp) {
      DeviceEventEmitter.emit('onAppChanged', {
        packageName: history.currentApp,
        timestamp: history.lastUpdate || Date.now()
      });
    }
  } catch (error) {
    // Ignorar errores menores
  }
};

// Escucha cambios de app
export const onAppChanged = (callback) => {
  if (!callback) {
    return () => {};
  }
  
  const deviceSubscription = DeviceEventEmitter.addListener('onAppChanged', (event) => {
    const packageName = event?.packageName || (typeof event === 'string' ? event : null);
    if (packageName) {
      currentAppPackage = packageName;
      if (callback) {
        try {
          callback(packageName);
        } catch (error) {
          // Ignorar errores menores
        }
      }
    }
  });
  
  let nativeSubscription = null;
  if (appUsageEmitter && AppUsage) {
    try {
      nativeSubscription = appUsageEmitter.addListener('onAppChanged', (event) => {
        const packageName = event?.packageName || (typeof event === 'string' ? event : null);
        if (packageName) {
          currentAppPackage = packageName;
          if (callback) {
            try {
              callback(packageName);
            } catch (error) {
              // Ignorar errores menores
            }
          }
        }
      });
      currentAppListeners.push(nativeSubscription);
    } catch (error) {
      // Ignorar errores menores
    }
  }
  
  currentAppListeners.push(deviceSubscription);
  startUsageStatsFallback();
  
  if (AppUsage && AppUsage.getCurrentApp) {
    AppUsage.getCurrentApp().then((app) => {
      if (app) {
        currentAppPackage = app;
      }
    }).catch(() => {
      // Ignorar errores menores
    });
  }
  
  return () => {
    deviceSubscription.remove();
    if (nativeSubscription) {
      nativeSubscription.remove();
    }
    currentAppListeners = currentAppListeners.filter(s => s !== deviceSubscription && s !== nativeSubscription);
  };
};

// Limpia todos los listeners
export const removeAllListeners = () => {
  currentAppListeners.forEach(subscription => {
    try {
      subscription.remove();
    } catch (error) {
      // Ignorar errores menores
    }
  });
  currentAppListeners = [];
  currentAppPackage = null;
  stopUsageStatsFallback();
};

// Obtiene estadísticas de uso
export const getUsageStats = async (startTime, endTime) => {
  try {
    if (AppUsage && AppUsage.getUsageStats) {
      return await AppUsage.getUsageStats(startTime, endTime);
    }
    return [];
  } catch (error) {
    return [];
  }
};

// Re-verifica los permisos
export const recheckPermissions = async () => {
  return await checkUsageStatsPermission();
};

export const diagnoseAppDetection = async () => {
  try {
    const permissions = await checkUsageStatsPermission();
    const currentApp = await getCurrentApp();
    return {
      permissions,
      currentApp,
      lastEmittedPackage,
      fallbackPolling: !!fallbackIntervalId,
    };
  } catch (error) {
    return { error: error?.message || String(error) };
  }
};

// Muestra instrucciones para otorgar permisos
export const showUsageStatsPermissionInfo = () => {
  if (Platform.OS === 'android') {
    Alert.alert(
      'Permisos Requeridos',
      'Este sensor necesita permisos para detectar aplicaciones.\n\n' +
      'OPCIÓN 1 - Accesibilidad (Recomendado):\n' +
      '1. Toca "Abrir Accesibilidad"\n' +
      '2. Busca "LifeSync Games"\n' +
      '3. Actívalo y regresa\n\n' +
      'OPCIÓN 2 - Datos de Uso:\n' +
      '1. Toca "Abrir Datos de Uso"\n' +
      '2. Busca "LifeSync Games"\n' +
      '3. Actívalo y regresa',
      [
        {
          text: 'Cancelar',
          style: 'cancel',
        },
        {
          text: 'Abrir Accesibilidad',
          onPress: openAccessibilitySettings,
        },
        {
          text: 'Abrir Datos de Uso',
          onPress: openUsageStatsSettings,
        },
      ]
    );
  } else {
    Alert.alert(
      'Detección de Aplicaciones',
      'La funcionalidad de detección de aplicaciones en uso no está disponible en dispositivos iOS cuando se utiliza Expo managed workflow.\n\n' +
      'Esta limitación se debe a las restricciones del sistema operativo iOS, que requiere el uso del framework ScreenTime, el cual no está disponible en el flujo de trabajo gestionado de Expo.',
      [{ text: 'Entendido' }]
    );
  }
};
