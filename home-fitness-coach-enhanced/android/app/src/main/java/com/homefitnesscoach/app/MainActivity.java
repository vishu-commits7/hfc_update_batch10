package com.homefitnesscoach.app;

import android.app.Activity;
import android.graphics.Color;
import android.os.Bundle;
import android.view.Window;

import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private volatile boolean lightStatusIcons = false;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Local plugins must be registered before super.onCreate().
        registerPlugin(ApexNativePlugin.class);
        registerPlugin(ApexHealthPlugin.class);
        registerPlugin(ApexBillingPlugin.class);
        registerPlugin(ApexAppCheckPlugin.class);
        registerPlugin(ApexCrashPlugin.class);
        registerPlugin(ApexAnalyticsPlugin.class);
        ApexAppCheckPlugin.install(this);
        super.onCreate(savedInstanceState);
        applySystemBarStyle(lightStatusIcons);
        // Follow the system font size (Settings > Display > Font size), capped so layouts stay usable.
        float fs = getResources().getConfiguration().fontScale;
        getBridge().getWebView().getSettings().setTextZoom(Math.round(Math.max(1f, Math.min(fs, 1.3f)) * 100));
    }

    @Override
    public void onResume() {
        super.onResume();
        applySystemBarStyle(lightStatusIcons);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            applySystemBarStyle(lightStatusIcons);
        }
    }

    /**
     * Keeps system status & navigation bar icon contrast synced to the active surface
     * (`lightIcons = false` draws dark charcoal icons on `#F7F7F5`; `true` draws white icons on dark/Feed).
     */
    public void applySystemBarStyle(final boolean lightIcons) {
        this.lightStatusIcons = lightIcons;
        final Activity activity = this;
        runOnUiThread(() -> {
            Window window = activity.getWindow();
            if (window == null) return;
            WindowCompat.setDecorFitsSystemWindows(window, false);
            window.setStatusBarColor(Color.TRANSPARENT);
            window.setNavigationBarColor(lightIcons ? Color.parseColor("#09090B") : Color.parseColor("#F3F4F6"));
            WindowInsetsControllerCompat controller =
                WindowCompat.getInsetsController(window, window.getDecorView());
            if (controller != null) {
                controller.setAppearanceLightStatusBars(!lightIcons);
                controller.setAppearanceLightNavigationBars(!lightIcons);
            }
        });
    }
}
