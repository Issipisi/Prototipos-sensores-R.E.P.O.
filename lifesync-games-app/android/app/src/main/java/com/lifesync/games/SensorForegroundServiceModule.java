package com.lifesync.games;

import android.content.Intent;
import android.os.Build;

import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;

public class SensorForegroundServiceModule extends ReactContextBaseJavaModule {
    private final ReactApplicationContext reactContext;

    public SensorForegroundServiceModule(ReactApplicationContext reactContext) {
        super(reactContext);
        this.reactContext = reactContext;
    }

    @Override
    public String getName() {
        return "SensorForegroundService";
    }

    @ReactMethod
    public void startService(String title, String text, Promise promise) {
        try {
            Intent intent = new Intent(reactContext, ForegroundSensorService.class);
            intent.putExtra("title", title);
            intent.putExtra("text", text);

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                reactContext.startForegroundService(intent);
            } else {
                reactContext.startService(intent);
            }
            promise.resolve(true);
        } catch (Exception e) {
            promise.reject("SERVICE_START_ERROR", e.getMessage());
        }
    }

    @ReactMethod
    public void stopService(Promise promise) {
        try {
            Intent intent = new Intent(reactContext, ForegroundSensorService.class);
            boolean stopped = reactContext.stopService(intent);
            promise.resolve(stopped);
        } catch (Exception e) {
            promise.reject("SERVICE_STOP_ERROR", e.getMessage());
        }
    }
}
