package com.lifesync.games;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Build;
import android.os.IBinder;

import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;

import com.facebook.react.bridge.WritableMap;

public class ForegroundSensorService extends Service implements SensorEventListener {
    public static final String CHANNEL_ID = "lifesync_sensors";
    private static final String CHANNEL_NAME = "Sensores activos";
    private static final int NOTIFICATION_ID = 2024;
    private SensorManager sensorManager;
    private Sensor activeStepSensor;
    private SharedPreferences stepPrefs;
    private String activeSensorMode = StepCounterState.MODE_NONE;

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannel();
        sensorManager = (SensorManager) getSystemService(Context.SENSOR_SERVICE);
        stepPrefs = StepCounterState.getPreferences(this);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String title = intent != null && intent.hasExtra("title")
                ? intent.getStringExtra("title")
                : "LifeSync en marcha";
        String text = intent != null && intent.hasExtra("text")
                ? intent.getStringExtra("text")
                : "Los sensores siguen activos para registrar tu actividad.";

        Notification notification = buildNotification(title, text);
        startForeground(NOTIFICATION_ID, notification);
        syncStepTracking();
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        unregisterStepSensor();
        if (stepPrefs != null) {
            stepPrefs.edit()
                .putBoolean(StepCounterState.KEY_SERVICE_RUNNING, false)
                .putLong(StepCounterState.KEY_LAST_UPDATE, System.currentTimeMillis())
                .apply();
        }
        super.onDestroy();
        stopForeground(true);
    }

    @Override
    public void onSensorChanged(SensorEvent event) {
        if (stepPrefs == null || event == null || event.sensor == null || event.values.length == 0) {
            return;
        }

        if (!stepPrefs.getBoolean(StepCounterState.KEY_TRACKING_ENABLED, false)) {
            unregisterStepSensor();
            stepPrefs.edit()
                .putBoolean(StepCounterState.KEY_SERVICE_RUNNING, false)
                .putString(StepCounterState.KEY_SENSOR_MODE, StepCounterState.MODE_NONE)
                .putLong(StepCounterState.KEY_LAST_UPDATE, System.currentTimeMillis())
                .apply();
            return;
        }

        int currentTotal = stepPrefs.getInt(StepCounterState.KEY_PERSISTED_TOTAL_STEPS, 0);
        int newTotal = currentTotal;
        int deltaSteps = 0;
        long now = System.currentTimeMillis();

        if (event.sensor.getType() == Sensor.TYPE_STEP_COUNTER) {
            float currentValue = event.values[0];
            boolean hasBaseline = stepPrefs.getBoolean(StepCounterState.KEY_HAS_BASELINE, false);
            float baselineValue = stepPrefs.getFloat(StepCounterState.KEY_BASELINE_SENSOR_VALUE, 0f);

            if (!hasBaseline || currentValue < baselineValue) {
                baselineValue = currentValue - currentTotal;
                hasBaseline = true;
            }

            newTotal = Math.max(0, Math.round(currentValue - baselineValue));
            deltaSteps = Math.max(0, newTotal - currentTotal);

            stepPrefs.edit()
                .putBoolean(StepCounterState.KEY_HAS_BASELINE, hasBaseline)
                .putFloat(StepCounterState.KEY_BASELINE_SENSOR_VALUE, baselineValue)
                .putFloat(StepCounterState.KEY_LAST_SENSOR_VALUE, currentValue)
                .putString(StepCounterState.KEY_SENSOR_MODE, StepCounterState.MODE_COUNTER)
                .putBoolean(StepCounterState.KEY_SERVICE_RUNNING, true)
                .putLong(StepCounterState.KEY_LAST_UPDATE, now)
                .putInt(StepCounterState.KEY_PERSISTED_TOTAL_STEPS, newTotal)
                .apply();
        } else if (event.sensor.getType() == Sensor.TYPE_STEP_DETECTOR) {
            deltaSteps = Math.max(1, Math.round(event.values[0]));
            newTotal = currentTotal + deltaSteps;

            stepPrefs.edit()
                .putFloat(StepCounterState.KEY_LAST_SENSOR_VALUE, event.values[0])
                .putString(StepCounterState.KEY_SENSOR_MODE, StepCounterState.MODE_DETECTOR)
                .putBoolean(StepCounterState.KEY_SERVICE_RUNNING, true)
                .putLong(StepCounterState.KEY_LAST_UPDATE, now)
                .putInt(StepCounterState.KEY_PERSISTED_TOTAL_STEPS, newTotal)
                .apply();
        }

        WritableMap payload = StepCounterState.buildSnapshot(stepPrefs);
        payload.putInt("deltaSteps", deltaSteps);
        StepCounterState.emitSnapshot(payload);
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {
        // No-op.
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID,
                    CHANNEL_NAME,
                    NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Mantiene los sensores activos en segundo plano");

            NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null) {
                manager.createNotificationChannel(channel);
            }
        }
    }

    private Notification buildNotification(String title, String text) {
        Intent notificationIntent = getPackageManager().getLaunchIntentForPackage(getPackageName());
        PendingIntent pendingIntent = null;
        if (notificationIntent != null) {
            notificationIntent.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP);
            pendingIntent = PendingIntent.getActivity(
                    this,
                    0,
                    notificationIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0)
            );
        }

        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CHANNEL_ID)
                .setContentTitle(title)
                .setContentText(text)
                .setSmallIcon(getApplicationInfo().icon)
                .setOngoing(true)
                .setPriority(NotificationCompat.PRIORITY_LOW);

        if (pendingIntent != null) {
            builder.setContentIntent(pendingIntent);
        }

        return builder.build();
    }

    private void syncStepTracking() {
        if (stepPrefs == null) {
            return;
        }

        boolean trackingEnabled = stepPrefs.getBoolean(StepCounterState.KEY_TRACKING_ENABLED, false);
        if (!trackingEnabled) {
            unregisterStepSensor();
            stepPrefs.edit()
                .putBoolean(StepCounterState.KEY_SERVICE_RUNNING, false)
                .putString(StepCounterState.KEY_SENSOR_MODE, StepCounterState.MODE_NONE)
                .putLong(StepCounterState.KEY_LAST_UPDATE, System.currentTimeMillis())
                .apply();
            WritableMap payload = StepCounterState.buildSnapshot(stepPrefs);
            payload.putInt("deltaSteps", 0);
            StepCounterState.emitSnapshot(payload);
            return;
        }

        if (activeStepSensor != null) {
            return;
        }

        Sensor nextSensor = null;
        String nextMode = StepCounterState.MODE_NONE;
        if (sensorManager != null) {
            nextSensor = sensorManager.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
            if (nextSensor != null) {
                nextMode = StepCounterState.MODE_COUNTER;
            } else {
                nextSensor = sensorManager.getDefaultSensor(Sensor.TYPE_STEP_DETECTOR);
                if (nextSensor != null) {
                    nextMode = StepCounterState.MODE_DETECTOR;
                }
            }
        }

        if (nextSensor == null) {
            stepPrefs.edit()
                .putBoolean(StepCounterState.KEY_SERVICE_RUNNING, false)
                .putString(StepCounterState.KEY_SENSOR_MODE, StepCounterState.MODE_NONE)
                .putLong(StepCounterState.KEY_LAST_UPDATE, System.currentTimeMillis())
                .apply();
            WritableMap payload = StepCounterState.buildSnapshot(stepPrefs);
            payload.putInt("deltaSteps", 0);
            StepCounterState.emitSnapshot(payload);
            return;
        }

        activeStepSensor = nextSensor;
        activeSensorMode = nextMode;
        sensorManager.registerListener(this, activeStepSensor, SensorManager.SENSOR_DELAY_NORMAL);

        stepPrefs.edit()
            .putBoolean(StepCounterState.KEY_SERVICE_RUNNING, true)
            .putString(StepCounterState.KEY_SENSOR_MODE, activeSensorMode)
            .putLong(StepCounterState.KEY_LAST_UPDATE, System.currentTimeMillis())
            .apply();

        WritableMap payload = StepCounterState.buildSnapshot(stepPrefs);
        payload.putInt("deltaSteps", 0);
        StepCounterState.emitSnapshot(payload);
    }

    private void unregisterStepSensor() {
        if (sensorManager != null && activeStepSensor != null) {
            sensorManager.unregisterListener(this, activeStepSensor);
        }
        activeStepSensor = null;
        activeSensorMode = StepCounterState.MODE_NONE;
    }
}
