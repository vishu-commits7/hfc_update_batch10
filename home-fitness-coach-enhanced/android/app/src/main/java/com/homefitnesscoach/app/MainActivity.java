package com.homefitnesscoach.app;

import android.app.Activity;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.os.Build;
import android.os.Bundle;
import android.view.Window;

import androidx.activity.EdgeToEdge;
import androidx.activity.SystemBarStyle;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final int LIGHT_BAR_BG = Color.parseColor("#F3F4F6");
    private static final int DARK_BAR_BG = Color.parseColor("#09090B");
    private volatile boolean lightStatusIcons = false;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Request a title-free window before Capacitor installs its WebView.
        supportRequestWindowFeature(Window.FEATURE_NO_TITLE);
        // Official AndroidX edge-to-edge setup (avoids deprecated setStatusBarColor/setNavigationBarColor on API 35+).
        EdgeToEdge.enable(
            this,
            SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT),
            SystemBarStyle.light(LIGHT_BAR_BG, LIGHT_BAR_BG)
        );
        // With viewport-fit=auto, Capacitor applies native WebView padding on API 35+.
        // Earlier Android versions need the window to fit system bars itself.
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            WindowCompat.setDecorFitsSystemWindows(getWindow(), true);
        }
        // Local plugins must be registered before super.onCreate().
        registerPlugin(ApexNativePlugin.class);
        registerPlugin(ApexHealthPlugin.class);
        registerPlugin(ApexStridePlugin.class);
        registerPlugin(ApexBillingPlugin.class);
        registerPlugin(ApexAppCheckPlugin.class);
        registerPlugin(ApexCrashPlugin.class);
        registerPlugin(ApexAnalyticsPlugin.class);
        ApexAppCheckPlugin.install(this);
        super.onCreate(savedInstanceState);
        if (getSupportActionBar() != null) getSupportActionBar().hide();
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
     * (`lightIcons = false` draws dark charcoal icons on light surfaces; `true` draws white icons on dark/Feed).
     */
    public void applySystemBarStyle(final boolean lightIcons) {
        this.lightStatusIcons = lightIcons;
        final Activity activity = this;
        runOnUiThread(() -> {
            Window window = activity.getWindow();
            if (window == null) return;
            int bg = lightIcons ? DARK_BAR_BG : LIGHT_BAR_BG;
            window.setBackgroundDrawable(new ColorDrawable(bg));
            window.getDecorView().setBackgroundColor(bg);
            WindowInsetsControllerCompat controller =
                WindowCompat.getInsetsController(window, window.getDecorView());
            if (controller != null) {
                controller.setAppearanceLightStatusBars(!lightIcons);
                controller.setAppearanceLightNavigationBars(!lightIcons);
            }
        });
    }
}
