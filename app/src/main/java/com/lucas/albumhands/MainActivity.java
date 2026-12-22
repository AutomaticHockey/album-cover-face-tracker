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

import java.util.ArrayList;
import java.util.List;

/** Shows the bundled web app full screen and lets it use the camera. */
public class MainActivity extends Activity {
    private static final String HOST = WebViewAssetLoader.DEFAULT_DOMAIN;
    private static final String START = "https://" + HOST + "/assets/www/index.html";
    private static final int CAPTURE = 1;
    private static final int PICTURES = 2;

    private WebView web;
    private PermissionRequest waiting;
    private ValueCallback<Uri[]> pictures;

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
                return !HOST.equals(request.getUrl().getHost());
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(() -> askForCapture(request));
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
        // Shared storage without extra permissions needs Android 10.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            web.addJavascriptInterface(new GallerySaver(getContentResolver()), "AlbumHandsSave");
        }
        web.loadUrl(START);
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

    /** Which phone permissions the page's request needs, or null if it asks for anything unexpected. */
    private static List<String> needed(PermissionRequest request) {
        List<String> names = new ArrayList<>();
        for (String resource : request.getResources()) {
            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)) names.add(Manifest.permission.CAMERA);
            else if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)) names.add(Manifest.permission.RECORD_AUDIO);
            else return null;
        }
        return names;
    }

    private boolean allowed(List<String> names) {
        for (String name : names) {
            if (checkSelfPermission(name) != PackageManager.PERMISSION_GRANTED) return false;
        }
        return true;
    }

    private void askForCapture(PermissionRequest request) {
        List<String> names = HOST.equals(request.getOrigin().getHost()) ? needed(request) : null;
        if (names == null || names.isEmpty()) {
            request.deny();
        } else if (allowed(names)) {
            request.grant(request.getResources());
        } else {
            if (waiting != null) waiting.deny();
            waiting = request;
            requestPermissions(names.toArray(new String[0]), CAPTURE);
        }
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        if (code != CAPTURE || waiting == null) return;
        PermissionRequest request = waiting;
        waiting = null;
        List<String> names = needed(request);
        if (names != null && allowed(names)) request.grant(request.getResources());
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
