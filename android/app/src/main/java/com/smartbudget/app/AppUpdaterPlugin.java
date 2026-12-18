package com.smartbudget.app;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.FileProvider;
import androidx.core.content.pm.PackageInfoCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Downloads a release APK (GitHub Releases) and hands it to the Android package installer.
 * The new APK must be signed with the same key and have a higher versionCode, so the
 * update installs over the current app and keeps its data.
 */
@CapacitorPlugin(name = "AppUpdater")
public class AppUpdaterPlugin extends Plugin {

    @PluginMethod
    public void getInfo(PluginCall call) {
        try {
            PackageManager pm = getContext().getPackageManager();
            PackageInfo pi = pm.getPackageInfo(getContext().getPackageName(), 0);
            JSObject ret = new JSObject();
            ret.put("versionName", pi.versionName);
            ret.put("versionCode", PackageInfoCompat.getLongVersionCode(pi));
            ret.put("canInstall", canInstall());
            ret.put("sdk", Build.VERSION.SDK_INT);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject(e.getMessage(), e);
        }
    }

    private boolean canInstall() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            return getContext().getPackageManager().canRequestPackageInstalls();
        }
        return true;
    }

    @PluginMethod
    public void download(final PluginCall call) {
        final String url = call.getString("url");
        String name = call.getString("fileName", "update.apk");
        if (url == null || !url.startsWith("https://")) {
            call.reject("URL de téléchargement invalide");
            return;
        }
        final String fileName = name.replaceAll("[^A-Za-z0-9._-]", "_");
        new Thread(() -> {
            HttpURLConnection conn = null;
            try {
                File dir = new File(getContext().getCacheDir(), "updates");
                if (!dir.exists() && !dir.mkdirs()) throw new Exception("Dossier de mise à jour inaccessible");
                File[] old = dir.listFiles();
                if (old != null) for (File f : old) f.delete();
                File out = new File(dir, fileName);

                URL u = new URL(url);
                int redirects = 0;
                while (true) {
                    conn = (HttpURLConnection) u.openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setConnectTimeout(20000);
                    conn.setReadTimeout(30000);
                    conn.setRequestProperty("Accept", "application/octet-stream");
                    conn.setRequestProperty("User-Agent", "SmartBudget-Updater");
                    int code = conn.getResponseCode();
                    if (code >= 300 && code < 400 && redirects < 6) {
                        String loc = conn.getHeaderField("Location");
                        conn.disconnect();
                        u = new URL(u, loc);
                        if (!"https".equals(u.getProtocol())) throw new Exception("Redirection non sécurisée refusée");
                        redirects++;
                        continue;
                    }
                    if (code != 200) throw new Exception("Téléchargement refusé (HTTP " + code + ")");
                    break;
                }

                long total = conn.getContentLengthLong();
                long done = 0;
                long lastNotify = 0;
                try (InputStream in = conn.getInputStream(); FileOutputStream fos = new FileOutputStream(out)) {
                    byte[] buf = new byte[64 * 1024];
                    int n;
                    while ((n = in.read(buf)) != -1) {
                        fos.write(buf, 0, n);
                        done += n;
                        long now = System.currentTimeMillis();
                        if (now - lastNotify > 150) {
                            lastNotify = now;
                            JSObject p = new JSObject();
                            p.put("downloaded", done);
                            p.put("total", total);
                            p.put("progress", total > 0 ? (double) done / total : 0);
                            notifyListeners("downloadProgress", p);
                        }
                    }
                }
                JSObject p = new JSObject();
                p.put("downloaded", done);
                p.put("total", total);
                p.put("progress", 1);
                notifyListeners("downloadProgress", p);

                if (total > 0 && done != total) throw new Exception("Téléchargement incomplet");
                JSObject ret = new JSObject();
                ret.put("path", out.getAbsolutePath());
                ret.put("size", done);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "Téléchargement impossible", e);
            } finally {
                if (conn != null) conn.disconnect();
            }
        }).start();
    }

    @PluginMethod
    public void install(PluginCall call) {
        String path = call.getString("path");
        if (path == null) {
            call.reject("Chemin manquant");
            return;
        }
        File file = new File(path);
        File updatesDir = new File(getContext().getCacheDir(), "updates");
        try {
            if (!file.getCanonicalPath().startsWith(updatesDir.getCanonicalPath()) || !file.exists()) {
                call.reject("Fichier de mise à jour introuvable");
                return;
            }
        } catch (Exception e) {
            call.reject("Fichier de mise à jour invalide");
            return;
        }
        JSObject ret = new JSObject();
        if (!canInstall()) {
            ret.put("started", false);
            ret.put("needsPermission", true);
            call.resolve(ret);
            return;
        }
        Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(uri, "application/vnd.android.package-archive");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        ret.put("started", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void openInstallSettings(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Intent intent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
        }
        call.resolve();
    }
}
