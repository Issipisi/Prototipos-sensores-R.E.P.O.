package com.lifesync.games;

import android.content.Context;
import android.content.Intent;
import android.provider.Settings;
import android.accessibilityservice.AccessibilityServiceInfo;
import android.view.accessibility.AccessibilityManager;
import android.app.AppOpsManager;
import android.os.Build;
import android.app.usage.UsageStatsManager;
import android.app.usage.UsageEvents;
import android.app.usage.UsageEvents.Event;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.Looper;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.Arguments;
import com.facebook.react.bridge.WritableArray;
import com.facebook.react.bridge.WritableMap;
import com.facebook.react.modules.core.DeviceEventManagerModule;

import java.util.List;

public class AppUsageModule extends ReactContextBaseJavaModule {
    private ReactApplicationContext reactContext;
    private static final String TAG = "AppUsageModule";
    private static final String PREFS_NAME = "LifeSyncAppUsage";
    private static final String KEY_CURRENT_APP = "currentApp";
    private static final String KEY_APP_HISTORY = "appHistory";
    private static final String KEY_LAST_UPDATE = "lastUpdate";
    private HandlerThread pollingThread = null;
    private Handler pollingHandler = null;
    private String lastEmittedPackage = null;
    
    public AppUsageModule(ReactApplicationContext reactContext) {
        super(reactContext);
        this.reactContext = reactContext;
        AppAccessibilityService.setReactContext(reactContext);
        android.util.Log.d(TAG, "AppUsageModule inicializado");
    }
    
    @Override
    public String getName() {
        return "AppUsage";
    }
    
    @ReactMethod
    public void isAccessibilityServiceEnabled(Promise promise) {
        try {
            AccessibilityManager am = (AccessibilityManager) 
                reactContext.getSystemService(Context.ACCESSIBILITY_SERVICE);
            List<AccessibilityServiceInfo> enabledServices = 
                am.getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_ALL_MASK);
            
            String serviceName = reactContext.getPackageName() + "/.AppAccessibilityService";
            boolean isEnabled = false;
            
            for (AccessibilityServiceInfo service : enabledServices) {
                String enabledService = service.getId();
                if (enabledService.equals(serviceName)) {
                    isEnabled = true;
                    break;
                }
            }
            
            promise.resolve(isEnabled);
        } catch (Exception e) {
            promise.reject("ERROR", e.getMessage());
        }
    }
    
    @ReactMethod
    public void openAccessibilitySettings() {
        try {
            Intent intent = new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            reactContext.startActivity(intent);
            android.util.Log.d(TAG, "Abriendo configuración de accesibilidad");
        } catch (Exception e) {
            android.util.Log.e(TAG, "Error al abrir configuración de accesibilidad", e);
            // Fallback: abrir configuración general
            try {
                Intent intent = new Intent(Settings.ACTION_SETTINGS);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                reactContext.startActivity(intent);
            } catch (Exception e2) {
                android.util.Log.e(TAG, "Error al abrir configuración general", e2);
            }
        }
    }
    
    @ReactMethod
    public void openUsageStatsSettings() {
        try {
            Intent intent = new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            reactContext.startActivity(intent);
            android.util.Log.d(TAG, "Abriendo configuración de datos de uso");
        } catch (Exception e) {
            android.util.Log.e(TAG, "Error al abrir configuración de datos de uso", e);
            // Fallback: abrir configuración de aplicaciones
            try {
                Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                intent.setData(android.net.Uri.parse("package:" + reactContext.getPackageName()));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                reactContext.startActivity(intent);
            } catch (Exception e2) {
                android.util.Log.e(TAG, "Error al abrir configuración de aplicación", e2);
            }
        }
    }
    
    @ReactMethod
    public void hasUsageStatsPermission(Promise promise) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.KITKAT) {
                AppOpsManager appOps = (AppOpsManager) reactContext.getSystemService(Context.APP_OPS_SERVICE);
                int mode = appOps.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS,
                        android.os.Process.myUid(), reactContext.getPackageName());
                promise.resolve(mode == AppOpsManager.MODE_ALLOWED);
            } else {
                promise.resolve(false);
            }
        } catch (Exception e) {
            promise.reject("ERROR", e.getMessage());
        }
    }
    
    @ReactMethod
    public void getCurrentApp(Promise promise) {
        String currentApp = AppAccessibilityService.getCurrentApp();
        if (currentApp != null) {
            promise.resolve(currentApp);
        } else {
            promise.resolve(null);
        }
    }
    
    @ReactMethod
    public void getSavedAppHistory(Promise promise) {
        try {
            SharedPreferences prefs = reactContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String currentApp = prefs.getString(KEY_CURRENT_APP, null);
            String historyJson = prefs.getString(KEY_APP_HISTORY, "[]");
            long lastUpdate = prefs.getLong(KEY_LAST_UPDATE, 0);
            
            WritableMap result = Arguments.createMap();
            result.putString("currentApp", currentApp);
            result.putString("history", historyJson);
            result.putDouble("lastUpdate", (double) lastUpdate);
            
            promise.resolve(result);
        } catch (Exception e) {
            promise.reject("ERROR", e.getMessage());
        }
    }

    @ReactMethod
    public void getUsageStats(double startTimeMs, double endTimeMs, Promise promise) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                UsageStatsManager usm = (UsageStatsManager) reactContext.getSystemService(Context.USAGE_STATS_SERVICE);
                UsageEvents events = usm.queryEvents((long) startTimeMs, (long) endTimeMs);
                WritableArray arr = Arguments.createArray();
                Event event = new Event();
                while (events != null && events.hasNextEvent()) {
                    events.getNextEvent(event);
                    if (event.getEventType() == Event.MOVE_TO_FOREGROUND) {
                        WritableMap m = Arguments.createMap();
                        m.putString("packageName", event.getPackageName());
                        m.putDouble("timestamp", (double) event.getTimeStamp());
                        arr.pushMap(m);
                    }
                }
                promise.resolve(arr);
            } else {
                promise.resolve(Arguments.createArray());
            }
        } catch (Exception e) {
            promise.reject("ERROR", e.getMessage());
        }
    }

    @ReactMethod
    public void startBackgroundPolling(Promise promise) {
        try {
            if (pollingThread == null) {
                pollingThread = new HandlerThread("AppUsagePolling");
                pollingThread.start();
                pollingHandler = new Handler(pollingThread.getLooper());
                lastEmittedPackage = AppAccessibilityService.getCurrentApp();
            }

            pollingHandler.removeCallbacksAndMessages(null);
            pollingHandler.post(pollRunnable);
            promise.resolve(true);
        } catch (Exception e) {
            promise.reject("ERROR", e.getMessage());
        }
    }

    @ReactMethod
    public void stopBackgroundPolling(Promise promise) {
        try {
            if (pollingHandler != null) {
                pollingHandler.removeCallbacksAndMessages(null);
            }
            if (pollingThread != null) {
                pollingThread.quitSafely();
                pollingThread = null;
                pollingHandler = null;
            }
            promise.resolve(true);
        } catch (Exception e) {
            promise.reject("ERROR", e.getMessage());
        }
    }

    private final Runnable pollRunnable = new Runnable() {
        @Override
        public void run() {
            try {
                String latest = queryLatestForegroundApp();
                if (latest != null && !latest.equals(lastEmittedPackage)) {
                    lastEmittedPackage = latest;
                    emitOnAppChanged(latest, System.currentTimeMillis());
                }
            } catch (Exception ignored) {
            } finally {
                if (pollingHandler != null) {
                    pollingHandler.postDelayed(this, 5000); // cada 5s
                }
            }
        }
    };

    private void emitOnAppChanged(String packageName, long ts) {
        try {
            WritableMap params = Arguments.createMap();
            params.putString("packageName", packageName);
            params.putLong("timestamp", ts);
            reactContext
                .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter.class)
                .emit("onAppChanged", params);
        } catch (Exception ignored) {
        }
    }

    private String queryLatestForegroundApp() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.LOLLIPOP) return null;
        try {
            UsageStatsManager usm = (UsageStatsManager) reactContext.getSystemService(Context.USAGE_STATS_SERVICE);
            long end = System.currentTimeMillis();
            long start = end - 30 * 60 * 1000; // últimos 30 minutos
            UsageEvents events = usm.queryEvents(start, end);
            UsageEvents.Event event = new UsageEvents.Event();
            String latest = null;
            long latestTs = 0;
            while (events != null && events.hasNextEvent()) {
                events.getNextEvent(event);
                if (event.getEventType() == UsageEvents.Event.MOVE_TO_FOREGROUND) {
                    if (event.getTimeStamp() > latestTs && event.getPackageName() != null) {
                        latestTs = event.getTimeStamp();
                        latest = event.getPackageName();
                    }
                }
            }
            return latest;
        } catch (Exception e) {
            return null;
        }
    }
}

