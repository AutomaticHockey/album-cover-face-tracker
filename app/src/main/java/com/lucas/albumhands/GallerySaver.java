package com.lucas.albumhands;

import android.annotation.TargetApi;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;

import java.io.IOException;
import java.io.OutputStream;

/** Lets the page add its own photos and clips to the gallery. It can only create files, never read them. */
@TargetApi(Build.VERSION_CODES.Q)
public final class GallerySaver {
    private final ContentResolver resolver;
    private OutputStream out;
    private Uri item;

    GallerySaver(ContentResolver resolver) {
        this.resolver = resolver;
    }

    @JavascriptInterface
    public synchronized boolean begin(String name, String mime) {
        cancel();
        boolean video = mime.startsWith("video/");
        ContentValues values = new ContentValues();
        values.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
        values.put(MediaStore.MediaColumns.MIME_TYPE, mime);
        values.put(MediaStore.MediaColumns.RELATIVE_PATH,
                (video ? Environment.DIRECTORY_MOVIES : Environment.DIRECTORY_PICTURES) + "/Album Hands");
        values.put(MediaStore.MediaColumns.IS_PENDING, 1);
        try {
            item = resolver.insert(video ? MediaStore.Video.Media.EXTERNAL_CONTENT_URI
                    : MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
            out = item == null ? null : resolver.openOutputStream(item);
        } catch (IOException | RuntimeException e) {
            out = null;
        }
        if (out == null) cancel();
        return out != null;
    }

    @JavascriptInterface
    public synchronized boolean write(String base64) {
        if (out == null) return false;
        try {
            out.write(Base64.decode(base64, Base64.DEFAULT));
            return true;
        } catch (IOException | IllegalArgumentException e) {
            return false;
        }
    }

    /** Makes the finished file visible in the gallery. */
    @JavascriptInterface
    public synchronized boolean finish() {
        if (out == null) return false;
        try {
            out.close();
            out = null;
            ContentValues values = new ContentValues();
            values.put(MediaStore.MediaColumns.IS_PENDING, 0);
            boolean shown = resolver.update(item, values, null, null) > 0;
            if (shown) item = null;
            return shown;
        } catch (IOException | RuntimeException e) {
            return false;
        }
    }

    /** Throws away an unfinished file. */
    @JavascriptInterface
    public synchronized void cancel() {
        try {
            if (out != null) out.close();
        } catch (IOException ignored) {
            // It is being deleted anyway.
        }
        out = null;
        if (item != null) {
            try {
                resolver.delete(item, null, null);
            } catch (RuntimeException ignored) {
                // Android clears unfinished files by itself after a week.
            }
        }
        item = null;
    }
}
