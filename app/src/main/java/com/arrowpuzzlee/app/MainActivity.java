package com.arrowpuzzlee.app;

import android.Manifest;
import android.app.Activity;
import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.widget.FrameLayout;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.IOException;
import java.util.Calendar;
import java.util.Collections;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private FrameLayout rootContainer;
    private WebView web;
    private AudioManager audioManager;
    private AudioFocusRequest focusRequest;
    private volatile boolean hasAudioFocus;
    private volatile boolean focusLossReported;
    private boolean vibratorSupported;
    private boolean debugBuild;
    private boolean lastLightBg = true;
    private static final String HOST = "game.arrowatlas.invalid";
    private static final String PREF_NOTIF = "atlas_notif";
    private static final int REQ_NOTIF_PERMISSION = 401;

    private final AudioManager.OnAudioFocusChangeListener focusListener = focusChange -> {
        if (focusChange == AudioManager.AUDIOFOCUS_LOSS) {
            // A permanently lost request is dropped by the system and never receives AUDIOFOCUS_GAIN.
            hasAudioFocus = false;
        }
        focusLossReported = focusChange < 0;
        notifyPageAudioFocus(focusChange);
    };

    private final class ReviewBridge {
        @JavascriptInterface
        public void onLevelCleared(int levelNumber) {
            runOnUiThread(() -> AppReviewHelper.recordPositiveActionAndTryReview(MainActivity.this));
        }
    }

    private void notifyPageAudioFocus(int focusChange) {
        final String jsCall = "window.atlasAudioFocus && atlasAudioFocus(" + focusChange + ")";
        runOnUiThread(() -> {
            if (web != null) {
                web.evaluateJavascript(jsCall, null);
            }
        });
    }

    @Override
    public void onCreate(Bundle state) {
        super.onCreate(state);
        debugBuild = (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        WebView.setWebContentsDebuggingEnabled(debugBuild);

        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        vibratorSupported = detectVibrator();
        ReminderReceiver.ensureChannel(this);
        AppReviewHelper.recordAppOpen(this);

        rootContainer = new FrameLayout(this);
        rootContainer.setBackgroundColor(0xffffffff);
        web = new WebView(this);
        web.setBackgroundColor(0xffffffff);
        rootContainer.addView(web, new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        rootContainer.setOnApplyWindowInsetsListener((view, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets safe = insets.getInsets(
                    WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                view.setPadding(safe.left, safe.top, safe.right, safe.bottom);
                return WindowInsets.CONSUMED;
            } else {
                view.setPadding(
                    insets.getSystemWindowInsetLeft(),
                    insets.getSystemWindowInsetTop(),
                    insets.getSystemWindowInsetRight(),
                    insets.getSystemWindowInsetBottom());
                return insets.consumeSystemWindowInsets();
            }
        });
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setBlockNetworkLoads(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        RewardBridge.attach(this, web);
        web.addJavascriptInterface(new Feedback(), "DeviceFeedback");
        web.addJavascriptInterface(new PuzzleBridge(), "PuzzleKernel");
        web.addJavascriptInterface(new ReviewBridge(), "ArrowReviewBridge");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return true;
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String path = uri.getPath();
                if (HOST.equals(uri.getHost())
                    && "https".equals(uri.getScheme())
                    && path != null
                    && path.matches("/[a-z0-9_-]+\\.(html|css|js|json|svg|wav)")) {
                    String mime = path.endsWith(".html") ? "text/html"
                        : path.endsWith(".css") ? "text/css"
                        : path.endsWith(".json") ? "application/json"
                        : path.endsWith(".svg") ? "image/svg+xml"
                        : path.endsWith(".wav") ? "audio/wav"
                        : "application/javascript";
                    try {
                        return new WebResourceResponse(mime, "UTF-8", getAssets().open(path.substring(1)));
                    } catch (IOException ignored) {
                        /* Return a local 404 for a missing asset. */
                    }
                }
                return new WebResourceResponse("text/plain", "UTF-8", 404, "Unavailable", Collections.emptyMap(), null);
            }
        });
        setContentView(rootContainer);
        applyStatusBarAppearance(true);
        web.loadUrl("https://" + HOST + "/index.html");
    }

    @SuppressWarnings("deprecation")
    private boolean detectVibrator() {
        try {
            if (Build.VERSION.SDK_INT >= 31) {
                VibratorManager vm = (VibratorManager) getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                return vm != null && vm.getDefaultVibrator().hasVibrator();
            }
            Vibrator v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            return v != null && v.hasVibrator();
        } catch (Exception ignored) {
            return false;
        }
    }

    @SuppressWarnings("deprecation")
    private void applyStatusBarAppearance(boolean lightBackground) {
        lastLightBg = lightBackground;
        int bg = lightBackground ? 0xffffffff : 0xff101319;
        if (rootContainer != null) rootContainer.setBackgroundColor(bg);
        if (web != null) web.setBackgroundColor(bg);
        View decor = getWindow().getDecorView();
        if (decor != null) decor.setBackgroundColor(bg);
        Runnable apply = () -> {
            if (Build.VERSION.SDK_INT >= 30) {
                WindowInsetsController controller = getWindow().getInsetsController();
                if (controller != null) {
                    int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                        | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                    controller.setSystemBarsAppearance(lightBackground ? mask : 0, mask);
                }
            } else if (web != null) {
                int flags = web.getSystemUiVisibility();
                if (lightBackground) flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                else flags &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                web.setSystemUiVisibility(flags);
            }
        };
        apply.run();
        if (decor != null) decor.post(apply);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            applyStatusBarAppearance(lastLightBg);
        }
    }

    private void releaseAudioFocus() {
        if (audioManager != null && hasAudioFocus && focusRequest != null) {
            audioManager.abandonAudioFocusRequest(focusRequest);
            hasAudioFocus = false;
        }
    }

    public final class Feedback {
        @JavascriptInterface
        public void tap() {
            haptic("light");
        }

        @JavascriptInterface
        public boolean hasVibrator() {
            return vibratorSupported;
        }

        @JavascriptInterface
        public boolean isDebugBuild() {
            return debugBuild;
        }

        @JavascriptInterface
        public String capabilitiesJson() {
            try {
                return new JSONObject()
                    .put("sdk", Build.VERSION.SDK_INT)
                    .put("vibrator", vibratorSupported)
                    .put("audioFocusSupported", audioManager != null)
                    .put("hasAudioFocus", hasAudioFocus)
                    .toString();
            } catch (Exception e) {
                return "{}";
            }
        }

        @JavascriptInterface
        public boolean requestAudioFocus() {
            if (audioManager == null) return false;
            if (hasAudioFocus) return true;
            if (focusRequest == null) {
                AudioAttributes attrs = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_GAME)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build();
                focusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
                    .setAudioAttributes(attrs)
                    .setWillPauseWhenDucked(false)
                    .setOnAudioFocusChangeListener(focusListener)
                    .build();
            }
            int res = audioManager.requestAudioFocus(focusRequest);
            hasAudioFocus = (res == AudioManager.AUDIOFOCUS_REQUEST_GRANTED);
            if (hasAudioFocus && focusLossReported) {
                // A granted request has no listener callback, so lift the mute/duck the page applied on the earlier loss.
                focusLossReported = false;
                notifyPageAudioFocus(AudioManager.AUDIOFOCUS_GAIN);
            }
            return hasAudioFocus;
        }

        @JavascriptInterface
        public void abandonAudioFocus() {
            releaseAudioFocus();
        }

        @JavascriptInterface
        public void setThemeMode(boolean lightBackground) {
            runOnUiThread(() -> applyStatusBarAppearance(lightBackground));
        }

        @JavascriptInterface
        public boolean hasNotificationPermission() {
            return Build.VERSION.SDK_INT < 33 ||
                checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
        }

        @JavascriptInterface
        public String scheduleDailyReminder(int hour, int minute) {
            int safeH = Math.max(0, Math.min(23, hour));
            int safeM = Math.max(0, Math.min(59, minute));
            SharedPreferences sp = getSharedPreferences(PREF_NOTIF, MODE_PRIVATE);
            sp.edit().putBoolean("enabled", true).putInt("hour", safeH).putInt("minute", safeM).apply();
            AlarmManager am = (AlarmManager) getSystemService(Context.ALARM_SERVICE);
            if (am != null) {
                Calendar cal = Calendar.getInstance();
                cal.set(Calendar.HOUR_OF_DAY, safeH);
                cal.set(Calendar.MINUTE, safeM);
                cal.set(Calendar.SECOND, 0);
                cal.set(Calendar.MILLISECOND, 0);
                if (cal.getTimeInMillis() <= System.currentTimeMillis()) {
                    cal.add(Calendar.DAY_OF_YEAR, 1);
                }
                Intent intent = new Intent(MainActivity.this, ReminderReceiver.class);
                PendingIntent pi = PendingIntent.getBroadcast(
                    MainActivity.this, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                am.setInexactRepeating(AlarmManager.RTC_WAKEUP, cal.getTimeInMillis(), AlarmManager.INTERVAL_DAY, pi);
            }
            if (!hasNotificationPermission() && Build.VERSION.SDK_INT >= 33) {
                runOnUiThread(() -> requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIF_PERMISSION));
                return "permission_requested";
            }
            return "scheduled";
        }

        @JavascriptInterface
        public boolean cancelDailyReminder() {
            SharedPreferences sp = getSharedPreferences(PREF_NOTIF, MODE_PRIVATE);
            sp.edit().putBoolean("enabled", false).apply();
            AlarmManager am = (AlarmManager) getSystemService(Context.ALARM_SERVICE);
            if (am != null) {
                Intent intent = new Intent(MainActivity.this, ReminderReceiver.class);
                PendingIntent pi = PendingIntent.getBroadcast(
                    MainActivity.this, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                am.cancel(pi);
            }
            return true;
        }

        @JavascriptInterface
        public String reminderStatusJson() {
            SharedPreferences sp = getSharedPreferences(PREF_NOTIF, MODE_PRIVATE);
            try {
                return new JSONObject()
                    .put("enabled", sp.getBoolean("enabled", false))
                    .put("hour", sp.getInt("hour", 19))
                    .put("minute", sp.getInt("minute", 0))
                    .put("permissionGranted", hasNotificationPermission())
                    .toString();
            } catch (Exception e) {
                return "{}";
            }
        }

        @JavascriptInterface
        public void haptic(String kind) {
            final int code;
            // game.js reports a collision as "blocked"; it must get the error effect, not the success tap.
            if (("error".equals(kind) || "blocked".equals(kind)) && Build.VERSION.SDK_INT >= 30) {
                code = HapticFeedbackConstants.REJECT;
            } else if ("error".equals(kind) || "blocked".equals(kind)) {
                code = HapticFeedbackConstants.LONG_PRESS;
            } else if (("won".equals(kind) || "breakthrough".equals(kind)) && Build.VERSION.SDK_INT >= 30) {
                code = HapticFeedbackConstants.CONFIRM;
            } else if ("won".equals(kind) || "breakthrough".equals(kind)) {
                code = HapticFeedbackConstants.CONTEXT_CLICK;
            } else {
                code = HapticFeedbackConstants.VIRTUAL_KEY;
            }
            runOnUiThread(() -> {
                if (web != null) {
                    web.performHapticFeedback(code);
                }
            });
        }
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        if (web == null) {
            super.onBackPressed();
            return;
        }
        web.evaluateJavascript("typeof atlasBack === 'function' && atlasBack()", value -> {
            if (!"true".equals(value) && !isFinishing() && !isDestroyed()) {
                super.onBackPressed();
            }
        });
    }

    @Override
    protected void onPause() {
        releaseAudioFocus();
        if (web != null) {
            web.evaluateJavascript("window.atlasPause && atlasPause()", null);
            web.onPause();
        }
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) {
            web.onResume();
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_NOTIF_PERMISSION && web != null) {
            boolean granted = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            if (!granted) {
                getSharedPreferences(PREF_NOTIF, MODE_PRIVATE).edit().putBoolean("enabled", false).apply();
            }
            final String js = "window.atlasReminderStatus && atlasReminderStatus(" + granted + ",'" + (granted ? "granted" : "denied") + "')";
            runOnUiThread(() -> web.evaluateJavascript(js, null));
        }
    }

    @Override
    protected void onDestroy() {
        releaseAudioFocus();
        if (web != null) {
            web.removeJavascriptInterface("RewardAds");
            web.removeJavascriptInterface("PuzzleKernel");
            web.removeJavascriptInterface("DeviceFeedback");
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
}
