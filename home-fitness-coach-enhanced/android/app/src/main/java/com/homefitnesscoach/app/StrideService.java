package com.homefitnesscoach.app;

import android.app.*;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.hardware.*;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import com.getcapacitor.JSArray;
import java.util.ArrayList;
import android.os.*;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import com.getcapacitor.JSObject;

/** One explicit activity segment. State is confined to the main thread.
 * The device-wide counter baseline, account name and routes are never persisted. */
public final class StrideService extends Service implements SensorEventListener, LocationListener {
    private static final int NOTICE = 7123;
    private static final String CHANNEL = "stride";
    private static final String PAUSE = "com.homefitnesscoach.app.PAUSE_STRIDE";
    private static StrideService live;
    private static String id = "", status = "missing", source = "";
    private static long start, elapsed, steps;
    private long baseline = -1, lastUpdate;
    private SensorManager sensors;
    private boolean running, gps;
    private LocationManager locations;
    private static int sequence;
    private static final ArrayList<JSArray> fixes = new ArrayList<>();
    private static boolean noSignal;

    static boolean reserve(String token) {
        if ("active".equals(status) || "starting".equals(status)) return false;
        id = token;
        status = "starting";
        elapsed = steps = 0;
        sequence = 0; fixes.clear(); noSignal = false;
        source = "";
        return true;
    }

    static void cancel(String token) {
        if (id.equals(token)) status = "paused";
    }

    static JSObject read(String token, boolean pause, int after) {
        JSObject result = new JSObject();
        if (token.isEmpty() || !token.equals(id)) { result.put("status", "missing"); return result; }
        if (pause) {
            if (live != null) live.finishSegment("paused");
            else cancel(token);
        }
        result.put("status", status);
        result.put("source", source);
        result.put("ms", "active".equals(status) ? SystemClock.elapsedRealtime() - start : elapsed);
        result.put("steps", steps);
        if (sequence > after) {
            JSArray batch = new JSArray();
            for (int i = Math.max(0, fixes.size() - (sequence - after)); i < fixes.size(); i++) batch.put(fixes.get(i));
            result.put("fixes", batch);
        }
        // Keep only unacknowledged points. A final pause hands off ownership to the journal.
        int acknowledged = Math.min(fixes.size(), Math.max(0, fixes.size() - (sequence - after)));
        if (pause) fixes.clear();
        else if (acknowledged > 0) fixes.subList(0, acknowledged).clear();
        result.put("sequence", sequence);
        result.put("noSignal", noSignal);
        return result;
    }

    private Notification notice() {
        int flags = PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT;
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        Intent pause = new Intent(this, StrideService.class).setAction(PAUSE).putExtra("token", id);
        return new NotificationCompat.Builder(this, CHANNEL)
            .setContentTitle(running ? "Apex Pulse · Running" : "Apex Pulse · Walking")
            .setContentText(steps + (gps ? " steps · GPS route on" : " steps · Tap to return"))
            .setSmallIcon(android.R.drawable.ic_media_play)
            .setContentIntent(PendingIntent.getActivity(this, NOTICE, open, flags))
            .setOngoing(true).setOnlyAlertOnce(true).setSilent(true)
            .setWhen(System.currentTimeMillis() - (SystemClock.elapsedRealtime() - start))
            .setUsesChronometer(true).setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .addAction(android.R.drawable.ic_media_pause,"Pause",PendingIntent.getService(this, NOTICE, pause, flags))
            .build();
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) { stopSelf(); return START_NOT_STICKY; }
        String token = intent.getStringExtra("token");
        if (PAUSE.equals(intent.getAction())) {
            if (id.equals(token) && live == this) finishSegment("paused");
            else if (live == null) stopSelf();
            return START_NOT_STICKY;
        }
        if (!id.equals(token) || !"starting".equals(status)) {
            if (live == null) stopSelf();
            return START_NOT_STICKY;
        }
        live = this;
        running = intent.getBooleanExtra("run", false);
        gps = intent.getBooleanExtra("gps", false);
        start = lastUpdate = SystemClock.elapsedRealtime();
        baseline = -1;
        try {
            getSystemService(NotificationManager.class).createNotificationChannel(
                new NotificationChannel(CHANNEL, "Runs and walks", NotificationManager.IMPORTANCE_LOW));
            int type = Build.VERSION.SDK_INT >= 34 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_HEALTH : 0;
            if (gps && Build.VERSION.SDK_INT >= 29) type |= ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION;
            ServiceCompat.startForeground(this, NOTICE, notice(), type);
            if (gps) {
                locations = getSystemService(LocationManager.class);
                if (checkSelfPermission(android.Manifest.permission.ACCESS_FINE_LOCATION)
                        != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                    finishSegment("error"); return START_NOT_STICKY;
                }
                locations.requestLocationUpdates(LocationManager.GPS_PROVIDER, 1500L, 0f, this, Looper.getMainLooper());
            }
            sensors = getSystemService(SensorManager.class);
            if (listen(Sensor.TYPE_STEP_DETECTOR)) source = "detector";
            else if (listen(Sensor.TYPE_STEP_COUNTER)) source = "counter";
            else if (gps) source = "gps";
            else { finishSegment("unsupported"); return START_NOT_STICKY; }
            status = "active";
        } catch (RuntimeException e) {
            finishSegment("error");
        }
        return START_NOT_STICKY;
    }

    @Override public void onLocationChanged(Location location) {
        if (live != this || !gps || !location.hasAccuracy()) return;
        long t = location.getElapsedRealtimeNanos() / 1000000L - start;
        if (t < 0 || !Float.isFinite(location.getAccuracy())) return;
        JSArray fix = new JSArray(java.util.Arrays.asList(location.getLatitude(), location.getLongitude(), location.getAccuracy(), t));
        if (fixes.size() >= 7200) fixes.subList(0, 1800).clear();
        fixes.add(fix);
        sequence++;
        noSignal = false;
    }
    @Override public void onProviderDisabled(String provider) { if (live == this) noSignal = true; }
    @Override public void onProviderEnabled(String provider) {}
    @Override public void onStatusChanged(String provider, int status, Bundle extras) {}

    private boolean listen(int type) {
        // Prefer a wake-up sensor when available so a locked phone can deliver steps.
        Sensor sensor = sensors.getDefaultSensor(type, true);
        if (sensor == null) sensor = sensors.getDefaultSensor(type);
        return sensor != null && sensors.registerListener(this, sensor, SensorManager.SENSOR_DELAY_NORMAL, 0);
    }

    @Override public void onSensorChanged(SensorEvent e) {
        if (live != this || !"active".equals(status)) return;
        // The initial cumulative reading can be stamped with the previous step time.
        // It is only a baseline. Never score pre-session detector events.
        if (e.timestamp / 1000000L < start) {
            if (e.sensor.getType() == Sensor.TYPE_STEP_COUNTER && steps == 0) baseline = (long)e.values[0];
            return;
        }
        if (e.sensor.getType() == Sensor.TYPE_STEP_DETECTOR) {
            if (e.values[0] == 1f) steps++;
        } else {
            long value = (long) e.values[0];
            if (baseline >= 0 && value > baseline) steps += value - baseline;
            baseline = value;
        }
        long now = SystemClock.elapsedRealtime();
        if (now - lastUpdate >= 5000) {
            lastUpdate = now;
            try { getSystemService(NotificationManager.class).notify(NOTICE, notice()); }
            catch (SecurityException ignored) { /* notifications disabled */ }
        }
    }

    private void finishSegment(String reason) {
        if (live != this) return;
        elapsed = Math.max(0, SystemClock.elapsedRealtime() - start);
        status = reason;
        live = null;
        if (sensors != null) sensors.unregisterListener(this);
        if (locations != null) locations.removeUpdates(this);
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    @Override public void onTaskRemoved(Intent root) { finishSegment("paused"); }
    @Override public void onDestroy() { finishSegment("paused"); super.onDestroy(); }
    @Override public void onAccuracyChanged(Sensor sensor, int accuracy) {}
    @Override public IBinder onBind(Intent intent) { return null; }
}
