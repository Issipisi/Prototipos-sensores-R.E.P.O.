import { DeviceEventEmitter, NativeModules, Platform } from 'react-native';
import { startForegroundService } from '../services/foregroundService';

const NativeStepCounter = NativeModules.StepCounter;
const STEP_COUNTER_EVENT = 'StepCounterUpdate';
const DEFAULT_STEP_LENGTH_METERS = 0.7;
const CALORIES_PER_STEP = 0.04;

export class StepCounterSensor {
  constructor(sensorId, category, onDataUpdate, onPointsUpdate) {
    this.sensorId = sensorId;
    this.category = category;
    this.onDataUpdate = onDataUpdate;
    this.onPointsUpdate = onPointsUpdate;
    this.subscription = null;
    this.stepCount = 0;
    this.lastUpdate = 0;
    this.sensorMode = 'none';
    this.isActive = false;
  }

  restoreFromData(data) {
    this.stepCount = this.normalizeInteger(data?.steps);
    this.lastUpdate = this.normalizeNumber(data?.lastUpdate);
    this.sensorMode = data?.sensorMode || this.sensorMode;
  }

  async start() {
    if (Platform.OS !== 'android' || !NativeStepCounter) {
      throw new Error('El sensor de pasos robusto solo está disponible en Android nativo.');
    }

    const isAvailable = await NativeStepCounter.isAvailable();
    if (!isAvailable) {
      throw new Error('El dispositivo no tiene sensor nativo de pasos disponible.');
    }

    if (this.subscription) {
      this.subscription.remove();
      this.subscription = null;
    }

    this.subscription = DeviceEventEmitter.addListener(STEP_COUNTER_EVENT, (payload) => {
      this.processNativeUpdate(payload);
    });

    await NativeStepCounter.start(this.stepCount);
    const snapshot = await NativeStepCounter.getCurrentStats();
    this.isActive = true;
    this.processNativeUpdate(snapshot);
    return true;
  }

  async update() {
    if (Platform.OS !== 'android' || !NativeStepCounter) {
      return this.getStats();
    }

    await startForegroundService({
      title: 'LifeSync funcionando',
      text: 'El conteo de pasos sigue sincronizado en segundo plano.',
    });

    const snapshot = await NativeStepCounter.getCurrentStats();
    this.processNativeUpdate(snapshot);
    return this.buildData(this.stepCount, snapshot);
  }

  stop() {
    if (this.subscription) {
      this.subscription.remove();
      this.subscription = null;
    }

    this.isActive = false;
    if (NativeStepCounter?.stop) {
      NativeStepCounter.stop().catch(() => {
        // Ignorar errores menores al detener el bridge nativo.
      });
    }
    this.onDataUpdate(this.getStats());
  }

  getStepCount() {
    return this.stepCount;
  }

  setStepCount(count) {
    this.stepCount = count;
  }

  reset() {
    this.stepCount = 0;
    this.lastUpdate = 0;
    this.sensorMode = 'none';
    if (NativeStepCounter?.reset) {
      NativeStepCounter.reset().catch(() => {
        // Ignorar errores menores al resetear.
      });
    }
  }

  getStats() {
    return this.buildData(this.stepCount, {
      lastUpdate: this.lastUpdate,
      sensorMode: this.sensorMode,
    });
  }

  processNativeUpdate(payload = {}) {
    const previousSteps = this.stepCount;
    const nextSteps = Math.max(previousSteps, this.normalizeInteger(payload.steps, previousSteps));
    const crossedThresholds = Math.floor(nextSteps / 500) - Math.floor(previousSteps / 500);

    this.stepCount = nextSteps;
    this.lastUpdate = this.normalizeNumber(payload.lastUpdate, this.lastUpdate);
    this.sensorMode = payload.sensorMode || this.sensorMode;

    this.onDataUpdate(this.buildData(nextSteps, payload));

    if (crossedThresholds > 0) {
      this.onPointsUpdate(crossedThresholds);
    }
  }

  buildData(stepCount, payload = {}) {
    const normalizedSteps = this.normalizeInteger(stepCount);
    const distanceMeters = this.normalizeNumber(
      payload.distanceMeters,
      normalizedSteps * DEFAULT_STEP_LENGTH_METERS
    );
    const calories = Math.floor(normalizedSteps * CALORIES_PER_STEP);

    return {
      steps: normalizedSteps,
      distance: (distanceMeters / 1000).toFixed(2),
      distanceMeters,
      calories,
      speed: '0.0',
      speedKmh: 0,
      gpsEnabled: undefined,
      trackingEnabled: Boolean(payload.trackingEnabled),
      serviceRunning: Boolean(payload.serviceRunning),
      syncHealthy: Boolean(payload.trackingEnabled) && Boolean(payload.serviceRunning),
      lastUpdate: this.normalizeNumber(payload.lastUpdate, this.lastUpdate),
      sensorMode: payload.sensorMode || this.sensorMode || 'none',
    };
  }

  normalizeInteger(value, fallback = 0) {
    const numericValue = Number(value);
    if (!Number.isFinite(numericValue)) {
      return fallback;
    }
    return Math.max(0, Math.floor(numericValue));
  }

  normalizeNumber(value, fallback = 0) {
    const numericValue = Number(value);
    if (!Number.isFinite(numericValue)) {
      return fallback;
    }
    return numericValue;
  }
}
