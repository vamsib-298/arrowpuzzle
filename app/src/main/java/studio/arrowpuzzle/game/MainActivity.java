package studio.arrowpuzzle.game;

import android.app.Activity;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.HapticFeedbackConstants;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.IOException;
import java.util.Collections;

public final class MainActivity extends Activity {
    private WebView web;
    private static final String HOST = "game.arrowatlas.invalid";

    @Override
    public void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(0xfff6f4eb);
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
                    && path.matches("/[a-z0-9_-]+\\.(html|css|js|json|svg)")) {
                    String mime = path.endsWith(".html") ? "text/html"
                        : path.endsWith(".css") ? "text/css"
                        : path.endsWith(".json") ? "application/json"
                        : path.endsWith(".svg") ? "image/svg+xml"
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

    public final class Feedback {
        @JavascriptInterface
        public void tap() {
            haptic("light");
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
        if (web != null) {
            web.removeJavascriptInterface("PuzzleKernel");
            web.removeJavascriptInterface("DeviceFeedback");
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
}
