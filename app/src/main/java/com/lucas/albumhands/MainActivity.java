package com.lucas.albumhands;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;

import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewClientCompat;

import org.json.JSONObject;

import java.util.Arrays;
import java.util.List;

/** Shows the bundled web app full screen and lets it use the camera. */
public class MainActivity extends Activity {
    private static final String HOST = WebViewAssetLoader.DEFAULT_DOMAIN;
    private static final String START = "https://" + HOST + "/assets/www/index.html";
    private static final String RETURN_SCHEME = "com.lucas.albumhands";
    private static final List<String> OPEN_OUTSIDE = Arrays.asList(
            "accounts.spotify.com", "open.spotify.com");
    private static final int CAMERA = 1;
    private static final int PICTURES = 2;

    private WebView web;
    private PermissionRequest waiting;
    private ValueCallback<Uri[]> pictures;
    private String returned;
    private boolean pageReady;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(13, 15, 14));
        setContentView(web);

        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);

        WebViewAssetLoader.AssetsPathHandler assets = new WebViewAssetLoader.AssetsPathHandler(this);
        WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", path -> withType(path, assets.handle(path)))
                .build();

        web.setWebViewClient(new WebViewClientCompat() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return loader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (HOST.equals(url.getHost())) return false;
                if ("https".equals(url.getScheme()) && OPEN_OUTSIDE.contains(url.getHost())) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, url));
                    } catch (ActivityNotFoundException ignored) {
                        // No browser installed; stay where we are.
                    }
                }
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                pageReady = true;
                deliverReturn();
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(() -> askForCamera(request));
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (pictures != null) pictures.onReceiveValue(null);
                pictures = callback;
                Intent pick = new Intent(Intent.ACTION_GET_CONTENT)
                        .addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("image/*")
                        .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                try {
                    startActivityForResult(pick, PICTURES);
                    return true;
                } catch (ActivityNotFoundException e) {
                    pictures = null;
                    return false;
                }
            }
        });
        web.loadUrl(START);
        noteReturn(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        noteReturn(intent);
        deliverReturn();
    }

    /** Remembers the link Spotify opens after login. The page checks that it is genuine. */
    private void noteReturn(Intent intent) {
        Uri link = intent == null ? null : intent.getData();
        if (link != null && RETURN_SCHEME.equals(link.getScheme())) returned = link.toString();
    }

    private void deliverReturn() {
        if (!pageReady || returned == null) return;
        String link = JSONObject.quote(returned);
        returned = null;
        web.evaluateJavascript("window.albumHandsReturn && window.albumHandsReturn(" + link + ")", null);
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code != PICTURES || pictures == null) return;
        Uri[] chosen = null;
        if (result == RESULT_OK && data != null) {
            ClipData many = data.getClipData();
            if (many != null) {
                chosen = new Uri[many.getItemCount()];
                for (int i = 0; i < chosen.length; i++) chosen[i] = many.getItemAt(i).getUri();
            } else if (data.getData() != null) {
                chosen = new Uri[]{data.getData()};
            }
        }
        pictures.onReceiveValue(chosen);
        pictures = null;
    }

    /** Modules and WebAssembly only load with the right content type. */
    private static WebResourceResponse withType(String path, WebResourceResponse response) {
        if (response != null) {
            if (path.endsWith(".js")) response.setMimeType("text/javascript");
            else if (path.endsWith(".wasm")) response.setMimeType("application/wasm");
        }
        return response;
    }

    private void askForCamera(PermissionRequest request) {
        boolean ours = HOST.equals(request.getOrigin().getHost());
        boolean camera = Arrays.asList(request.getResources())
                .contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE);
        if (!ours || !camera) {
            request.deny();
        } else if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
            allow(request);
        } else {
            waiting = request;
            requestPermissions(new String[]{Manifest.permission.CAMERA}, CAMERA);
        }
    }

    private static void allow(PermissionRequest request) {
        request.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        if (code != CAMERA || waiting == null) return;
        PermissionRequest request = waiting;
        waiting = null;
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) allow(request);
        else request.deny();
    }

    @Override
    public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused) hideSystemBars();
    }

    @SuppressWarnings("deprecation")
    private void hideSystemBars() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            WindowInsetsController bars = getWindow().getInsetsController();
            if (bars == null) return;
            bars.hide(WindowInsets.Type.systemBars());
            bars.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        } else {
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
    }

    @Override
    protected void onPause() {
        web.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }
}
