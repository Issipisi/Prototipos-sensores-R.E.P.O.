// Servicio global que mantiene los sensores activos
import { AppState, Platform } from 'react-native';
import { createSensor } from '../sensors';
import { saveSensorData, getSensorData } from './sensorStorage';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { startForegroundService, stopForegroundService } from './foregroundService';
import requestIgnoreBatteryOptimizations from './batteryOptimization';

const ACTIVE_SENSORS_KEY = '@LifeSync:activeSensors';

class SensorManager {
  constructor() {
    this.sensors = new Map();
    this.callbacks = new Map();
    this.persistedActiveSensors = {};
    this.pendingRestoreStarts = new Set();
    this.isInitialized = false;
    this.appStateSubscription = null;
    this.lastSaveTime = 0;
    this.isForegroundServiceRunning = false;
  }

  async initialize() {
    if (this.isInitialized) {
      return;
    }
    
    await this.loadActiveSensors();
    this.setupAppStateListener();
    this.isInitialized = true;

    // Sugerir ignorar optimizaciones de batería en Android cuando haya sensores activos
    setTimeout(async () => {
      if (Platform.OS === 'android' && this.hasAnyActiveSensor()) {
        await requestIgnoreBatteryOptimizations();
      }
    }, 1500);
  }

  async loadActiveSensors() {
    try {
      const activeSensorsData = await AsyncStorage.getItem(ACTIVE_SENSORS_KEY);
      if (activeSensorsData) {
        this.persistedActiveSensors = JSON.parse(activeSensorsData) || {};
      } else {
        this.persistedActiveSensors = {};
      }
    } catch (error) {
      this.persistedActiveSensors = {};
      // Ignorar errores menores
    }
  }

  async saveActiveSensors() {
    try {
      const activeSensors = {};
      const activeSensorIds = [];
      this.sensors.forEach((instance, sensorId) => {
        if (!this.isSensorActive(sensorId)) {
          return;
        }
        activeSensors[sensorId] = {
          type: instance.sensorType || sensorId,
          isActive: true,
        };
        activeSensorIds.push(sensorId);
      });
      await AsyncStorage.setItem(ACTIVE_SENSORS_KEY, JSON.stringify(activeSensors));
      this.persistedActiveSensors = activeSensors;
      
      try {
        const { NativeModules } = require('react-native');
        if (NativeModules.AppUsage && NativeModules.AppUsage.saveActiveSensors) {
          await NativeModules.AppUsage.saveActiveSensors(activeSensorIds);
        }
      } catch (error) {
        // Ignorar errores menores
      }
    } catch (error) {
      // Ignorar errores menores
    }
  }

  setupAppStateListener() {
    this.appStateSubscription = AppState.addEventListener('change', async (nextAppState) => {
      if (nextAppState === 'active') {
        await this.verifyActiveSensors();
      } else if (nextAppState === 'background' || nextAppState === 'inactive') {
        await this.saveAllSensorStates();
      }
    });
  }

  async verifyActiveSensors() {
    try {
      const { getSavedAppHistory, processSavedEvents } = require('./appUsageDetection');
      
      // Procesar eventos guardados primero
      await processSavedEvents();
      
      const savedHistory = await getSavedAppHistory();
      if (savedHistory && savedHistory.currentApp) {
        await this.processSavedAppHistory(savedHistory);
      }
    } catch (error) {
      // Ignorar errores menores
    }

    const hasActiveStepSensor = Array.from(this.sensors.entries()).some(([sensorId, sensorInstance]) => {
      return sensorInstance?.sensorType === 'step_count' && this.isSensorActive(sensorId);
    });

    if (hasActiveStepSensor) {
      await this.ensureForegroundService(true);
    }
    
    for (const [sensorId, sensorInstance] of this.sensors.entries()) {
      try {
        if (sensorInstance && typeof sensorInstance.update === 'function') {
          await sensorInstance.update();
        }
      } catch (error) {
        // Ignorar errores menores
      }
    }
  }

  async processSavedAppHistory(history) {
    if (!history || !history.history || history.history.length === 0) {
      return;
    }

    const appSensorIds = ['1', '2'];
    
    for (const [sensorId, sensorInstance] of this.sensors.entries()) {
      if (sensorInstance && appSensorIds.includes(sensorId)) {
        try {
          // El sensor procesará el historial automáticamente
        } catch (error) {
          // Ignorar errores menores
        }
      }
    }
  }

  async saveAllSensorStates() {
    for (const [sensorId, sensorInstance] of this.sensors.entries()) {
      try {
        if (sensorInstance && typeof sensorInstance.getStats === 'function') {
          const stats = sensorInstance.getStats();
          if (stats) {
            await saveSensorData(sensorId, stats);
          }
        }
      } catch (error) {
        // Ignorar errores menores
      }
    }
    await this.saveActiveSensors();
  }

  hasAnyActiveSensor() {
    for (const [sensorId] of this.sensors.entries()) {
      if (this.isSensorActive(sensorId)) {
        return true;
      }
    }
    return false;
  }

  async ensureForegroundService(forceSync = false) {
    if (Platform.OS !== 'android') return;
    if (!forceSync && this.isForegroundServiceRunning) return true;
    if (!this.hasAnyActiveSensor()) return;

    try {
      const started = await startForegroundService({
        title: 'LifeSync funcionando',
        text: 'Los sensores siguen activos en segundo plano.',
      });
      this.isForegroundServiceRunning = started === true;
      return this.isForegroundServiceRunning;
    } catch (error) {
      console.warn('[SensorManager] No se pudo iniciar foreground service:', error);
      this.isForegroundServiceRunning = false;
      return false;
    }
  }

  async stopForegroundServiceIfIdle() {
    if (Platform.OS !== 'android') return;
    if (this.hasAnyActiveSensor()) return;
    if (!this.isForegroundServiceRunning) return;

    try {
      await stopForegroundService();
    } catch (error) {
      console.warn('[SensorManager] No se pudo detener foreground service:', error);
    } finally {
      this.isForegroundServiceRunning = false;
    }
  }

  registerSensor(sensorId, sensorType, category, onDataUpdate, onPointsUpdate) {
    this.callbacks.set(sensorId, { onDataUpdate, onPointsUpdate });
    
    if (this.sensors.has(sensorId)) {
      return;
    }
    
    // Crear instancia del sensor
    const sensorInstance = createSensor(sensorType, sensorId, category, 
      (data) => {
        const callbacks = this.callbacks.get(sensorId);
        if (callbacks && callbacks.onDataUpdate) {
          callbacks.onDataUpdate(data);
        }
        // Guardar datos automáticamente (con throttling para evitar escrituras excesivas)
        if (!this.lastSaveTime || Date.now() - this.lastSaveTime > 5000) {
          this.lastSaveTime = Date.now();
          saveSensorData(sensorId, data).catch(err => 
            console.error(`[SensorManager] Error al guardar datos de ${sensorId}:`, err)
          );
        }
      },
      (points) => {
        const callbacks = this.callbacks.get(sensorId);
        if (callbacks && callbacks.onPointsUpdate) {
          callbacks.onPointsUpdate(points);
        }
      }
    );
    sensorInstance.sensorType = sensorType;
    sensorInstance.sensorCategory = category;
    
    this.sensors.set(sensorId, sensorInstance);

    if (this.persistedActiveSensors?.[sensorId]?.isActive && !this.pendingRestoreStarts.has(sensorId)) {
      this.pendingRestoreStarts.add(sensorId);
      Promise.resolve().then(async () => {
        try {
          const savedData = await getSensorData(sensorId);
          await this.startSensor(sensorId, sensorType, category, savedData);
        } catch (error) {
          // Ignorar errores menores
        } finally {
          this.pendingRestoreStarts.delete(sensorId);
        }
      });
    }
  }

  async startSensor(sensorId, sensorType, category, sensorData = null) {
    let sensorInstance = this.sensors.get(sensorId);
    
    if (!sensorInstance) {
      return false;
    }
    
    try {
      if (sensorData && typeof sensorInstance.restoreFromData === 'function') {
        sensorInstance.restoreFromData(sensorData);
      } else {
        const savedData = await getSensorData(sensorId);
        if (savedData && typeof sensorInstance.restoreFromData === 'function') {
          sensorInstance.restoreFromData(savedData);
        }
      }
      
      await sensorInstance.start();
      if (sensorType === 'step_count') {
        const serviceStarted = await this.ensureForegroundService(true);
        if (!serviceStarted) {
          if (typeof sensorInstance.stop === 'function') {
            sensorInstance.stop();
          }
          return false;
        }
        if (typeof sensorInstance.update === 'function') {
          await sensorInstance.update();
        }
      } else {
        await this.ensureForegroundService();
      }
      await this.saveActiveSensors();
      if (Platform.OS === 'android') {
        await requestIgnoreBatteryOptimizations();
      }
      
      if (sensorId === '1' && sensorType === 'app_sessions') {
        try {
          const { NativeModules } = require('react-native');
          if (NativeModules.AppUsage && NativeModules.AppUsage.startBackgroundPolling) {
            await NativeModules.AppUsage.startBackgroundPolling();
          }
        } catch (error) {
          // Ignorar errores menores
        }
      }
      
      return true;
    } catch (error) {
      return false;
    }
  }

  async stopSensor(sensorId) {
    const sensorInstance = this.sensors.get(sensorId);
    if (!sensorInstance) {
      return;
    }
    
    try {
      if (typeof sensorInstance.getStats === 'function') {
        const stats = sensorInstance.getStats();
        if (stats) {
          await saveSensorData(sensorId, stats);
        }
      }
      
      if (typeof sensorInstance.stop === 'function') {
        sensorInstance.stop();
      }
      
      await this.saveActiveSensors();
      await this.stopForegroundServiceIfIdle();
    } catch (error) {
      // Ignorar errores menores
    }
  }

  getSensor(sensorId) {
    return this.sensors.get(sensorId);
  }

  isSensorActive(sensorId) {
    const sensorInstance = this.sensors.get(sensorId);
    if (!sensorInstance) return false;
    
    return sensorInstance.intervalId != null || 
           (sensorInstance.subscription != null) ||
           (sensorInstance.appChangeListener != null) ||
           (sensorInstance.isActive === true);
  }

  updateCallbacks(sensorId, onDataUpdate, onPointsUpdate) {
    if (this.callbacks.has(sensorId)) {
      this.callbacks.set(sensorId, { onDataUpdate, onPointsUpdate });
    }
  }

  async cleanup() {
    for (const sensorId of this.sensors.keys()) {
      await this.stopSensor(sensorId);
    }
    
    this.sensors.clear();
    this.callbacks.clear();
    
    try {
      await AsyncStorage.removeItem(ACTIVE_SENSORS_KEY);
    } catch (error) {
      // Ignorar errores menores
    }
    
    if (this.appStateSubscription) {
      this.appStateSubscription.remove();
      this.appStateSubscription = null;
    }
    
    this.isInitialized = false;
    this.isForegroundServiceRunning = false;
  }
}

// Singleton instance
export const sensorManager = new SensorManager();

