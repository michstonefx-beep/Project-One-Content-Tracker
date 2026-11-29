package app.contenttracker;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.Intent;
import android.graphics.Color;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.os.Build;
import android.os.CancellationSignal;
import android.os.SystemClock;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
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
    // Locked until the owner proves who they are.
    private View lockScreen;
    private boolean locked = true, askOnResume = true, prompting, picking;
    private long pickerLeft;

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
                picking = true;
                pickerLeft = 0;
                startActivityForResult(i, OPEN);
                return true;
            }
        });
        FrameLayout root = new FrameLayout(this);
        root.setFitsSystemWindows(true);
        root.addView(web);
        lockScreen = buildLockScreen();
        root.addView(lockScreen);
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 33) setRecentsScreenshotEnabled(false);
        showLock(true);
        web.loadUrl("file:///android_asset/index.html");
    }

    private View buildLockScreen() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(Color.rgb(15, 19, 24));
        TextView label = new TextView(this);
        label.setText("Content Tracker is locked");
        label.setTextColor(Color.WHITE);
        label.setTextSize(20);
        label.setPadding(0, 0, 0, 48);
        Button button = new Button(this);
        button.setText("Unlock");
        button.setOnClickListener(v -> authenticate());
        box.addView(label);
        box.addView(button, new LinearLayout.LayoutParams(-2, -2));
        return box;
    }

    private void showLock(boolean lock) {
        locked = lock;
        lockScreen.setVisibility(lock ? View.VISIBLE : View.GONE);
        web.setVisibility(lock ? View.INVISIBLE : View.VISIBLE);
    }

    private void authenticate() {
        if (prompting || !locked) return;
        // Without any screen lock there is nothing to check against.
        if (!getSystemService(KeyguardManager.class).isDeviceSecure()) {
            Toast.makeText(this, "Set up a screen lock and fingerprint to protect this app", Toast.LENGTH_LONG).show();
            showLock(false);
            return;
        }
        prompting = true;
        BiometricPrompt.Builder builder = new BiometricPrompt.Builder(this).setTitle("Unlock Content Tracker");
        if (Build.VERSION.SDK_INT >= 30) {
            builder.setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG
                    | BiometricManager.Authenticators.DEVICE_CREDENTIAL);
        } else if (Build.VERSION.SDK_INT == 29) {
            builder.setDeviceCredentialAllowed(true);
        } else {
            builder.setNegativeButton("Cancel", getMainExecutor(), (d, w) -> prompting = false);
        }
        builder.build().authenticate(new CancellationSignal(), getMainExecutor(),
                new BiometricPrompt.AuthenticationCallback() {
                    @Override
                    public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                        prompting = false;
                        showLock(false);
                    }

                    @Override
                    public void onAuthenticationError(int code, CharSequence message) {
                        prompting = false;
                    }
                });
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (locked && askOnResume) {
            askOnResume = false;
            authenticate();
        }
    }

    @Override
    protected void onStop() {
        super.onStop();
        if (picking) {
            pickerLeft = SystemClock.elapsedRealtime();
        } else if (!prompting) {
            showLock(true);
            askOnResume = true;
        }
    }

    @JavascriptInterface
    public void saveBackup(final String text) {
        runOnUiThread(() -> {
            backup = text;
            Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("application/json").putExtra(Intent.EXTRA_TITLE, "content-tracker-backup.json");
            picking = true;
            pickerLeft = 0;
            startActivityForResult(i, SAVE);
        });
    }

    @Override
    protected void onActivityResult(int request, int result, Intent intent) {
        picking = false;
        // Lock again if the file picker was left open for more than a minute.
        if (pickerLeft > 0 && SystemClock.elapsedRealtime() - pickerLeft > 60000) {
            showLock(true);
            askOnResume = true;
        }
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
        if (locked) {
            finish();
            return;
        }
        web.evaluateJavascript("window.appBack()", handled -> {
            if (!"true".equals(handled)) finish();
        });
    }
}
