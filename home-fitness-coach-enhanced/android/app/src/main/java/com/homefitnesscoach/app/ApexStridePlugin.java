package com.homefitnesscoach.app;

import android.Manifest;
import android.content.Intent;
import android.os.Build;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

@CapacitorPlugin(name = "ApexStride", permissions = {
    @Permission(alias = "motion", strings = {Manifest.permission.ACTIVITY_RECOGNITION}),
    @Permission(alias = "gps", strings = {Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION})
})
public final class ApexStridePlugin extends Plugin {
    @PluginMethod
    public void begin(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 29 && getPermissionState("motion") != PermissionState.GRANTED) {
            requestPermissionForAlias("motion", call, "motionResult");
        } else motionResult(call);
    }

    @PermissionCallback
    private void motionResult(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 29 && getPermissionState("motion") != PermissionState.GRANTED) {
            call.reject("Allow Physical activity in app settings to count steps.");
            return;
        }
        if (Boolean.TRUE.equals(call.getBoolean("gps")) && getPermissionState("gps") != PermissionState.GRANTED) {
            requestPermissionForAlias("gps", call, "locationResult");
        } else locationResult(call);
    }

    @PermissionCallback
    private void locationResult(PluginCall call) {
        boolean gps = Boolean.TRUE.equals(call.getBoolean("gps"));
        if (gps && getPermissionState("gps") != PermissionState.GRANTED) {
            call.reject("Allow precise location or turn off GPS route to count steps only.");
            return;
        }
        if (gps && !getContext().getSystemService(android.location.LocationManager.class)
                .isProviderEnabled(android.location.LocationManager.GPS_PROVIDER)) {
            call.reject("Turn on phone location or switch off GPS route.");
            return;
        }
        String token = call.getString("token", "");
        if (!token.matches("[a-zA-Z0-9-]{8,72}")) { call.reject("Invalid session."); return; }
        getActivity().runOnUiThread(() -> {
            if (!StrideService.reserve(token)) { call.reject("Finish the current activity first."); return; }
            try {
                Intent intent = new Intent(getContext(), StrideService.class)
                    .putExtra("token", token).putExtra("gps", gps).putExtra("run", Boolean.TRUE.equals(call.getBoolean("run")));
                ContextCompat.startForegroundService(getContext(), intent);
                call.resolve();
            } catch (RuntimeException e) {
                StrideService.cancel(token);
                call.reject("Open Apex Pulse and retry to start step tracking.");
            }
        });
    }

    @PluginMethod
    public void read(PluginCall call) {
        getActivity().runOnUiThread(() -> call.resolve(StrideService.read(call.getString("token",""), false, call.getInt("after", 0))));
    }

    @PluginMethod
    public void pause(PluginCall call) {
        getActivity().runOnUiThread(() -> call.resolve(StrideService.read(call.getString("token",""), true, call.getInt("after", 0))));
    }
}
