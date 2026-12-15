package com.arrowpuzzlee.app;

import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import com.google.android.gms.ads.*;
import com.google.android.gms.ads.rewarded.*;
import com.google.android.ump.*;

final class RewardBridge {
    private final MainActivity host;
    private final WebView web;
    private final ConsentInformation consent;
    private int active;
    private boolean showing;
    private boolean earned;

    static void attach(MainActivity host, WebView web) {
        web.addJavascriptInterface(new RewardBridge(host, web), "RewardAds");
    }

    private RewardBridge(MainActivity host, WebView web) {
        this.host = host;
        this.web = web;
        consent = UserMessagingPlatform.getConsentInformation(host);
    }

    private boolean current(int id) {
        return id == active && !host.isDestroyed() && !host.isFinishing();
    }

    @JavascriptInterface public boolean privacyRequired() {
        return consent.getPrivacyOptionsRequirementStatus() ==
            ConsentInformation.PrivacyOptionsRequirementStatus.REQUIRED;
    }

    @JavascriptInterface public void privacy() {
        host.runOnUiThread(() -> {
            if (!host.isDestroyed() && active == 0 && privacyRequired())
                UserMessagingPlatform.showPrivacyOptionsForm(host, error -> {});
        });
    }

    @JavascriptInterface public void cancel(int id) {
        host.runOnUiThread(() -> {
            if (current(id) && !showing) active = 0;
        });
    }

    @JavascriptInterface public void watch(int id) {
        host.runOnUiThread(() -> {
            if (id <= 0 || active != 0 || host.isDestroyed()) return;
            active = id;
            earned = showing = false;
            web.postDelayed(() -> { if (current(id) && !showing) finish(id, false); }, 60000);
            consent.requestConsentInfoUpdate(host, new ConsentRequestParameters.Builder().build(),
                () -> {
                    if (!current(id)) return;
                    UserMessagingPlatform.loadAndShowConsentFormIfRequired(host, error -> {
                        if (!current(id)) return;
                        if (error != null || !consent.canRequestAds()) { finish(id, false); return; }
                        MobileAds.initialize(host.getApplicationContext(), status ->
                            host.runOnUiThread(() -> load(id)));
                    });
                }, error -> finish(id, false));
        });
    }

    private void load(int id) {
        if (!current(id)) return;
        RewardedAd.load(host, host.getString(R.string.reward_unit_id), new AdRequest.Builder().build(),
            new RewardedAdLoadCallback() {
                @Override public void onAdFailedToLoad(LoadAdError error) { finish(id, false); }
                @Override public void onAdLoaded(RewardedAd ad) {
                    if (!current(id)) return;
                    if (!host.hasWindowFocus()) { finish(id, false); return; }
                    ad.setFullScreenContentCallback(new FullScreenContentCallback() {
                        @Override public void onAdFailedToShowFullScreenContent(AdError error) { finish(id, false); }
                        @Override public void onAdDismissedFullScreenContent() { finish(id, earned); }
                    });
                    showing = true;
                    ad.show(host, reward -> { if (current(id)) earned = true; });
                }
            });
    }

    private void finish(int id, boolean granted) {
        if (!current(id)) return;
        active = 0;
        showing = false;
        web.evaluateJavascript("window.rewardResult && window.rewardResult(" + id + "," + granted + ")", null);
    }
}
