package app.contenttracker;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebView;
import android.widget.Toast;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

public class MainActivity extends Activity {
    private static final int OPEN = 1, SAVE = 2;
    private WebView web;
    private ValueCallback<Uri[]> chooser;
    private String backup;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        // Only the bundled page is ever loaded; the network is used for sync requests.
        web.addJavascriptInterface(this, "Android");
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (chooser != null) chooser.onReceiveValue(null);
                chooser = cb;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                startActivityForResult(i, OPEN);
                return true;
            }
        });
        // Keeps content clear of system bars.
        web.setFitsSystemWindows(true);
        setContentView(web);
        web.loadUrl("file:///android_asset/index.html");
    }

    @JavascriptInterface
    public void saveBackup(final String text) {
        runOnUiThread(() -> {
            backup = text;
            Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("application/json").putExtra(Intent.EXTRA_TITLE, "content-tracker-backup.json");
            startActivityForResult(i, SAVE);
        });
    }

    @Override
    protected void onActivityResult(int request, int result, Intent intent) {
        Uri uri = result == RESULT_OK && intent != null ? intent.getData() : null;
        if (request == OPEN && chooser != null) {
            chooser.onReceiveValue(uri == null ? null : new Uri[]{uri});
            chooser = null;
        } else if (request == SAVE && uri != null && backup != null) {
            try (OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
                out.write(backup.getBytes(StandardCharsets.UTF_8));
                Toast.makeText(this, "Backup saved", Toast.LENGTH_SHORT).show();
            } catch (Exception e) {
                Toast.makeText(this, "Backup failed", Toast.LENGTH_LONG).show();
            }
        }
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.appBack()", handled -> {
            if (!"true".equals(handled)) finish();
        });
    }
}
