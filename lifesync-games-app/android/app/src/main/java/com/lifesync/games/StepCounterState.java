package com.lifesync.games;

import android.content.Context;
import android.content.SharedPreferences;

import com.facebook.react.bridge.Arguments;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.WritableMap;
import com.facebook.react.modules.core.DeviceEventManagerModule;

public final class StepCounterState {
    public static final String PREFS_NAME = "LifeSyncStepCounter";
    public static final String KEY_TRACKING_ENABLED = "trackingEnabled";
    public static final String KEY_PERSISTED_TOTAL_STEPS = "persistedTotalSteps";
    public static final String KEY_HAS_BASELINE = "hasBaseline";
    public static final String KEY_BASELINE_SENSOR_VALUE = "baselineSensorValue";
    public static final String KEY_LAST_SENSOR_VALUE = "lastSensorValue";
    public static final String KEY_LAST_UPDATE = "lastUpdate";
    public static final String KEY_SENSOR_MODE = "sensorMode";
    public static final String KEY_SERVICE_RUNNING = "serviceRunning";
    public static final String EVENT_UPDATE = "StepCounterUpdate";
    public static final String MODE_COUNTER = "step_counter";
    public static final String MODE_DETECTOR = "step_detector";
    public static final String MODE_NONE = "none";

    private static volatile ReactApplicationContext reactContext;

    private StepCounterState() {
    }

    public static void setReactContext(ReactApplicationContext context) {
        reactContext = context;
    }

    public static SharedPreferences getPreferences(Context context) {
        return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static WritableMap buildSnapshot(SharedPreferences prefs) {
        WritableMap map = Arguments.createMap();
        map.putInt("steps", prefs.getInt(KEY_PERSISTED_TOTAL_STEPS, 0));
        map.putBoolean("trackingEnabled", prefs.getBoolean(KEY_TRACKING_ENABLED, false));
        map.putBoolean("serviceRunning", prefs.getBoolean(KEY_SERVICE_RUNNING, false));
        map.putString("sensorMode", prefs.getString(KEY_SENSOR_MODE, MODE_NONE));
        map.putDouble("lastUpdate", (double) prefs.getLong(KEY_LAST_UPDATE, 0));
        map.putDouble("lastSensorValue", (double) prefs.getFloat(KEY_LAST_SENSOR_VALUE, 0f));
        map.putBoolean("hasBaseline", prefs.getBoolean(KEY_HAS_BASELINE, false));
        map.putDouble("baselineSensorValue", (double) prefs.getFloat(KEY_BASELINE_SENSOR_VALUE, 0f));
        return map;
    }

    public static void emitSnapshot(WritableMap payload) {
        ReactApplicationContext currentContext = reactContext;
        if (currentContext == null || !currentContext.hasActiveReactInstance()) {
            return;
        }

        currentContext
            .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter.class)
            .emit(EVENT_UPDATE, payload);
    }
}
