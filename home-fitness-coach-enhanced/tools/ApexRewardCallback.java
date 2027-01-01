package com.getcapacitor.community.admob.rewarded;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import com.getcapacitor.JSObject;
import com.getcapacitor.PluginCall;
import com.getcapacitor.community.admob.models.LoadPluginEventNames;
import com.google.android.gms.ads.AdError;
import com.google.android.gms.ads.FullScreenContentCallback;
import com.google.android.gms.ads.OnUserEarnedRewardListener;
import com.google.android.gms.ads.rewarded.RewardItem;
import com.google.android.gms.common.util.BiConsumer;

/** One callback instance per opt-in video. All transitions run on the main thread. */
final class ApexRewardCallback extends FullScreenContentCallback implements OnUserEarnedRewardListener {
    private static final long CONFIRM_MS = 60_000L;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable timeout = this::expire;
    private final Context context;
    private final LoadPluginEventNames events;
    private final String rewardEvent, attempt, scope, prize;
    private final BiConsumer<String, JSObject> notify;
    private final Runnable release;
    private PluginCall pending;
    private boolean finished;
    private long deadline;

    ApexRewardCallback(Context context, PluginCall call, LoadPluginEventNames events, String rewardEvent,
            BiConsumer<String, JSObject> notify, Runnable release) {
        this.context = context.getApplicationContext();
        this.pending = call;
        this.events = events;
        this.rewardEvent = rewardEvent;
        this.notify = notify;
        this.release = release;
        attempt = call.getString("apexAttempt", "");
        scope = call.getString("apexScope", "");
        prize = call.getString("apexPrize", "");
        handler.postDelayed(timeout, 180_000L);
    }

    private JSObject message() {
        return new JSObject().put("apexAttempt", attempt);
    }

    @Override public void onUserEarnedReward(RewardItem reward) {
        if (finished || pending == null || reward == null || reward.getAmount() <= 0) return;
        if (deadline != 0 && SystemClock.elapsedRealtime() >= deadline) { expire(); return; }
        long earnedAt = System.currentTimeMillis();
        // Local only. Neither account details nor the selected bonus enter the ad request.
        if (scope.matches("[0-9a-f-]{36}") && prize.matches("Aurora|Solar|Blossom|cooldown|morning|breath")) {
            context.getSharedPreferences("apex_ad_receipts", Context.MODE_PRIVATE)
                    .edit().putLong(scope + ":" + prize, earnedAt).apply();
        }
        PluginCall call = pending;
        pending = null;
        JSObject result = message().put("amount", reward.getAmount()).put("type", reward.getType())
                .put("earnedAt", earnedAt);
        try {
            call.resolve(result);
        } finally {
            if (deadline != 0) complete();
            notify.accept(rewardEvent, result);
        }
    }

    @Override public void onAdShowedFullScreenContent() {
        if (!finished) notify.accept(events.getShowed(), message());
    }

    @Override public void onAdClicked() {
        if (!finished && events.getAdClicked() != null) notify.accept(events.getAdClicked(), message());
    }

    @Override public void onAdDismissedFullScreenContent() {
        if (finished || deadline != 0) return;
        deadline = SystemClock.elapsedRealtime() + CONFIRM_MS;
        handler.removeCallbacks(timeout);
        if (pending == null) complete();
        else handler.postDelayed(timeout, CONFIRM_MS);
        // Notify the UI immediately. The same show call can still earn for up to 60 seconds.
        notify.accept(events.getDismissed(), message().put("closedAt", System.currentTimeMillis()));
    }

    private void complete() {
        finished = true;
        handler.removeCallbacks(timeout);
        release.run();
    }

    private void expire() {
        if (finished) return;
        complete();
        if (pending != null) pending.reject("Reward not confirmed.", "APEX_REWARD_TIMEOUT");
        pending = null;
    }

    private void failure(String reason, int code) {
        if (finished) return;
        complete();
        if (pending != null) pending.reject(reason, "REWARDED_AD_SHOW_FAILED");
        pending = null;
        notify.accept(events.getFailedToShow(), message().put("code", code).put("message", reason));
    }

    @Override public void onAdFailedToShowFullScreenContent(AdError error) {
        failure(error.getMessage(), error.getCode());
    }

    public void fail(Exception error) {
        failure(error.getMessage() != null ? error.getMessage() : "Could not show video.", -1);
    }
}
