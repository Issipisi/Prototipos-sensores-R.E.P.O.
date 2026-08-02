package com.lifesync.games;

import android.content.Context;
import android.hardware.Sensor;
import android.hardware.SensorManager;

import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.bridge.WritableMap;

public class StepCounterModule extends ReactContextBaseJavaModule {
    private final ReactApplicationContext reactContext;

    public StepCounterModule(ReactApplicationContext reactContext) {
        super(reactContext);
        this.reactContext = reactContext;
        StepCounterState.setReactContext(reactContext);
    }

    @Override
    public String getName() {
        return "StepCounter";
    }

    @ReactMethod
    public void isAvailable(Promise promise) {
        try {
            SensorManager sensorManager = (SensorManager) reactContext.getSystemService(Context.SENSOR_SERVICE);
            if (sensorManager == null) {
                promise.resolve(false);
                return;
            }

            Sensor stepCounter = sensorManager.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
            Sensor stepDetector = sensorManager.getDefaultSensor(Sensor.TYPE_STEP_DETECTOR);
            promise.resolve(stepCounter != null || stepDetector != null);
        } catch (Exception e) {
            promise.reject("STEP_COUNTER_AVAILABILITY_ERROR", e.getMessage(), e);
        }
    }

    @ReactMethod
    public void start(double initialSteps, Promise promise) {
        try {
            int requestedSteps = Math.max(0, (int) Math.floor(initialSteps));
            android.content.SharedPreferences prefs = StepCounterState.getPreferences(reactContext);
            int persistedSteps = prefs.getInt(StepCounterState.KEY_PERSISTED_TOTAL_STEPS, 0);
            int resolvedSteps = Math.max(requestedSteps, persistedSteps);

            prefs.edit()
                .putBoolean(StepCounterState.KEY_TRACKING_ENABLED, true)
                .putInt(StepCounterState.KEY_PERSISTED_TOTAL_STEPS, resolvedSteps)
                .putLong(StepCounterState.KEY_LAST_UPDATE, System.currentTimeMillis())
                .apply();

            WritableMap snapshot = StepCounterState.buildSnapshot(prefs);
            snapshot.putInt("deltaSteps", 0);
            promise.resolve(snapshot);
        } catch (Exception e) {
            promise.reject("STEP_COUNTER_START_ERROR", e.getMessage(), e);
        }
    }

    @ReactMethod
    public void stop(Promise promise) {
        try {
            android.content.SharedPreferences prefs = StepCounterState.getPreferences(reactContext);
            prefs.edit()
                .putBoolean(StepCounterState.KEY_TRACKING_ENABLED, false)
                .putBoolean(StepCounterState.KEY_SERVICE_RUNNING, false)
                .putLong(StepCounterState.KEY_LAST_UPDATE, System.currentTimeMillis())
                .apply();

            WritableMap snapshot = StepCounterState.buildSnapshot(prefs);
            snapshot.putInt("deltaSteps", 0);
            promise.resolve(snapshot);
        } catch (Exception e) {
            promise.reject("STEP_COUNTER_STOP_ERROR", e.getMessage(), e);
        }
    }

    @ReactMethod
    public void getCurrentStats(Promise promise) {
        try {
            android.content.SharedPreferences prefs = StepCounterState.getPreferences(reactContext);
            WritableMap snapshot = StepCounterState.buildSnapshot(prefs);
            snapshot.putInt("deltaSteps", 0);
            promise.resolve(snapshot);
        } catch (Exception e) {
            promise.reject("STEP_COUNTER_STATS_ERROR", e.getMessage(), e);
        }
    }

    @ReactMethod
    public void reset(Promise promise) {
        try {
            android.content.SharedPreferences prefs = StepCounterState.getPreferences(reactContext);
            prefs.edit()
                .putInt(StepCounterState.KEY_PERSISTED_TOTAL_STEPS, 0)
                .putBoolean(StepCounterState.KEY_HAS_BASELINE, false)
                .putFloat(StepCounterState.KEY_BASELINE_SENSOR_VALUE, 0f)
                .putFloat(StepCounterState.KEY_LAST_SENSOR_VALUE, 0f)
                .putString(StepCounterState.KEY_SENSOR_MODE, StepCounterState.MODE_NONE)
                .putLong(StepCounterState.KEY_LAST_UPDATE, System.currentTimeMillis())
                .apply();

            WritableMap snapshot = StepCounterState.buildSnapshot(prefs);
            snapshot.putInt("deltaSteps", 0);
            promise.resolve(snapshot);
        } catch (Exception e) {
            promise.reject("STEP_COUNTER_RESET_ERROR", e.getMessage(), e);
        }
    }
}
