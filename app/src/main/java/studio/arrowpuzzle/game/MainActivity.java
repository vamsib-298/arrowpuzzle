package studio.arrowpuzzle.game;

import android.app.Activity;
import android.content.Context;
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
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.IOException;
import java.util.Collections;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private WebView web;
    private AudioManager audioManager;
    private AudioFocusRequest focusRequest;
    private boolean hasAudioFocus;
    private boolean vibratorSupported;
    private static final String HOST = "game.arrowatlas.invalid";

    private final AudioManager.OnAudioFocusChangeListener focusListener = focusChange -> {
        final String jsCall = "window.atlasAudioFocus && atlasAudioFocus(" + focusChange + ")";
        runOnUiThread(() -> {
            if (web != null) {
                web.evaluateJavascript(jsCall, null);
            }
        });
    };

    @Override
    public void onCreate(Bundle state) {
        super.onCreate(state);
        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        vibratorSupported = detectVibrator();

        web = new WebView(this);
        web.setBackgroundColor(0xfff6f4eb);
        applyStatusBarAppearance(true);
        web.setOnApplyWindowInsetsListener((view, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets safe = insets.getInsets(
                    WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                view.setPadding(safe.left, safe.top, safe.right, safe.bottom);
            } else {
                view.setPadding(
                    insets.getSystemWindowInsetLeft(),
                    insets.getSystemWindowInsetTop(),
                    insets.getSystemWindowInsetRight(),
                    insets.getSystemWindowInsetBottom());
            }
            return insets;
        });
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setBlockNetworkLoads(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        web.addJavascriptInterface(new Feedback(), "DeviceFeedback");
        web.addJavascriptInterface(new PuzzleBridge(), "PuzzleKernel");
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
        setContentView(web);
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
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) {
                int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS;
                controller.setSystemBarsAppearance(lightBackground ? mask : 0, mask);
            }
        } else if (web != null) {
            int flags = web.getSystemUiVisibility();
            if (lightBackground) flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            else flags &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            web.setSystemUiVisibility(flags);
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
        public void haptic(String kind) {
            final int code;
            if ("error".equals(kind) && Build.VERSION.SDK_INT >= 30) {
                code = HapticFeedbackConstants.REJECT;
            } else if ("error".equals(kind)) {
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
    protected void onDestroy() {
        releaseAudioFocus();
        if (web != null) {
            web.removeJavascriptInterface("PuzzleKernel");
            web.removeJavascriptInterface("DeviceFeedback");
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
}
