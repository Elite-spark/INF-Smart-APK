// Run after `npx cap add android`. Applies the app-level settings that Capacitor does not generate by itself.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), app = path.join(root, 'android', 'app');
const must = (cond, msg) => { if (!cond) { console.error('patch-android: ' + msg); process.exit(1); } };

// 1. Allow plain http:// devices on the local network (Shelly)
const manPath = path.join(app, 'src/main/AndroidManifest.xml');
let man = fs.readFileSync(manPath, 'utf8');
if (!man.includes('usesCleartextTraffic')) man = man.replace('<application', '<application android:usesCleartextTraffic="true"');
must(man.includes('usesCleartextTraffic'), 'manifest not patched');
if (!man.includes('requestLegacyExternalStorage')) man = man.replace('<application', '<application android:requestLegacyExternalStorage="true"');
// Location (weather) and camera (security view). Capacitor shows the Android permission prompts when the page asks.
const perms = [
  '<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />',
  '<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />',
  '<uses-permission android:name="android.permission.CAMERA" />',
  '<uses-permission android:name="android.permission.RECORD_AUDIO" />',
  '<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />',
  '<uses-feature android:name="android.hardware.microphone" android:required="false" />',
  '<uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="29" />',
  '<uses-feature android:name="android.hardware.camera" android:required="false" />',
  '<uses-feature android:name="android.hardware.location.gps" android:required="false" />'
];
const missing = perms.filter(p => !man.includes(p.match(/android:name="([^"]+)"/)[1]));
if (missing.length) man = man.replace('</manifest>', '    ' + missing.join('\n    ') + '\n</manifest>');
fs.writeFileSync(manPath, man);

// 2. Fixed signing key (so a new build installs over the old one and keeps the app data) + rising version number
const gPath = path.join(app, 'build.gradle');
let g = fs.readFileSync(gPath, 'utf8');
const run = parseInt(process.env.GITHUB_RUN_NUMBER || '1', 10) || 1;
g = g.replace(/versionCode \d+/, `versionCode ${run}`).replace(/versionName "[^"]*"/, `versionName "1.0.${run}"`);
const marker = '    buildTypes {\n        release {';
must(g.includes('signingConfigs.infdebug') || g.includes(marker), 'build.gradle layout changed');
if (!g.includes('signingConfigs.infdebug')) g = g.replace(marker,
`    signingConfigs {
        infdebug {
            storeFile rootProject.file('../signing/inf-debug.keystore')
            storePassword 'android'
            keyAlias 'infdebug'
            keyPassword 'android'
        }
    }
    buildTypes {
        debug {
            signingConfig signingConfigs.infdebug
        }
        release {`);
fs.writeFileSync(gPath, g);

// 3. Full-screen: dark window background everywhere, and draw into the display cutout (notch) in landscape
const resDir = path.join(app, 'src/main/res');
const stPath = path.join(resDir, 'values/styles.xml');
let st = fs.readFileSync(stPath, 'utf8');
const bgItem = '<item name="android:background">@null</item>';
must(st.includes(bgItem), 'styles.xml layout changed');
if (!st.includes('android:windowBackground')) st = st.replace(bgItem, bgItem + '\n        <item name="android:windowBackground">#17110C</item>');
fs.writeFileSync(stPath, st);
fs.mkdirSync(path.join(resDir, 'values-v28'), { recursive: true });
fs.writeFileSync(path.join(resDir, 'values-v28/styles.xml'),
`<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="AppTheme.NoActionBar" parent="Theme.AppCompat.DayNight.NoActionBar">
        <item name="windowActionBar">false</item>
        <item name="windowNoTitle">true</item>
        <item name="android:background">@null</item>
        <item name="android:windowBackground">#17110C</item>
        <item name="android:windowLayoutInDisplayCutoutMode">shortEdges</item>
    </style>
</resources>
`);
// 4. Wall panel: keep the screen on while the app is open
const actPath = path.join(app, 'src/main/java/com/inf/smart/MainActivity.java');
let act = fs.readFileSync(actPath, 'utf8');
if (!act.includes('FLAG_KEEP_SCREEN_ON')) {
  must(act.includes('public class MainActivity extends BridgeActivity {}'), 'MainActivity template changed');
  act = act.replace('import com.getcapacitor.BridgeActivity;', 'import android.os.Bundle;\nimport android.view.WindowManager;\nimport com.getcapacitor.BridgeActivity;')
    .replace('public class MainActivity extends BridgeActivity {}',
`public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Wall panel: never let the screen turn off while the app is open
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }
}`);
  fs.writeFileSync(actPath, act);
}
console.log('patch-android: done (cleartext, signing, fullscreen, keep screen on)');
