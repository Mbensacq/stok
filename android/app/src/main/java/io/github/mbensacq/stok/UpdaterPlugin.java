package io.github.mbensacq.stok;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.net.Uri;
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
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Mise à jour de l'appli depuis les releases GitHub :
 * version installée, téléchargement de l'APK puis ouverture de l'installateur Android.
 * Android demande toujours une confirmation et refuse un APK signé avec une autre clé.
 */
@CapacitorPlugin(name = "Updater")
public class UpdaterPlugin extends Plugin {

    private static final String ALLOWED_PREFIX = "https://github.com/Mbensacq/stok/releases/";
    private static final long MAX_BYTES = 100L * 1024 * 1024;
    private static final String LATEST_URL = "https://github.com/Mbensacq/stok/releases/latest";
    private static final Pattern TAG = Pattern.compile("/releases/tag/(v[0-9.]+)$");

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean busy = new AtomicBoolean(false);

    @PluginMethod
    public void info(PluginCall call) {
        try {
            Context ctx = getContext();
            PackageInfo pi = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0);
            JSObject ret = new JSObject();
            ret.put("versionCode", PackageInfoCompat.getLongVersionCode(pi));
            ret.put("versionName", pi.versionName);
            ret.put("canInstall", ctx.getPackageManager().canRequestPackageInstalls());
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Version introuvable", e);
        }
    }

    /**
     * Dernière version publiée, lue dans la redirection de la page « latest » de GitHub.
     * Pas d'API (limitée à 60 requêtes par heure et par IP, vite atteinte sur les réseaux mobiles), pas de CORS.
     */
    @PluginMethod
    public void latest(PluginCall call) {
        executor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                conn = (HttpURLConnection) new URL(LATEST_URL).openConnection();
                conn.setInstanceFollowRedirects(false);
                conn.setRequestMethod("HEAD");
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(15000);
                int code = conn.getResponseCode();
                String loc = conn.getHeaderField("Location");
                if (code < 300 || code >= 400 || loc == null) throw new IOException("réponse " + code);
                Matcher m = TAG.matcher(loc);
                if (!m.find()) throw new IOException("aucune version publiée");
                String tag = m.group(1);
                JSObject ret = new JSObject();
                ret.put("tag", tag);
                ret.put("url", ALLOWED_PREFIX + "download/" + tag + "/stok.apk");
                call.resolve(ret);
            } catch (Exception e) {
                call.reject(e.getMessage() == null ? e.toString() : e.getMessage(), e);
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }

    @PluginMethod
    public void install(PluginCall call) {
        String url = call.getString("url", "");
        if (url == null || !url.startsWith(ALLOWED_PREFIX) || !url.endsWith(".apk")) {
            call.reject("Adresse de mise à jour refusée");
            return;
        }
        Context ctx = getContext();
        if (!ctx.getPackageManager().canRequestPackageInstalls()) {
            Intent settings = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + ctx.getPackageName()));
            settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(settings);
            JSObject ret = new JSObject();
            ret.put("status", "permission");
            call.resolve(ret);
            return;
        }
        if (!busy.compareAndSet(false, true)) {
            call.reject("Téléchargement déjà en cours");
            return;
        }
        executor.execute(() -> {
            try {
                File dir = new File(ctx.getCacheDir(), "updates");
                if (!dir.exists() && !dir.mkdirs()) throw new IOException("Dossier de cache indisponible");
                File apk = new File(dir, "stok.apk");
                download(url, apk);
                Uri uri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", apk);
                Intent intent = new Intent(Intent.ACTION_VIEW);
                intent.setDataAndType(uri, "application/vnd.android.package-archive");
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(intent);
                JSObject ret = new JSObject();
                ret.put("status", "started");
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Téléchargement impossible : " + e.getMessage(), e);
            } finally {
                busy.set(false);
            }
        });
    }

    private void download(String address, File target) throws IOException {
        HttpURLConnection conn = null;
        URL url = new URL(address);
        // Suit les redirections (github.com vers le stockage des fichiers), en HTTPS uniquement.
        for (int hops = 0; hops < 6; hops++) {
            conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(30000);
            int code = conn.getResponseCode();
            if (code >= 300 && code < 400) {
                String loc = conn.getHeaderField("Location");
                conn.disconnect();
                if (loc == null) throw new IOException("Redirection sans adresse");
                url = new URL(url, loc);
                if (!"https".equals(url.getProtocol())) throw new IOException("Redirection non sécurisée");
                continue;
            }
            if (code != 200) {
                conn.disconnect();
                throw new IOException("réponse " + code);
            }
            break;
        }
        if (conn == null) throw new IOException("Trop de redirections");
        long total = conn.getContentLengthLong();
        if (total > MAX_BYTES) throw new IOException("Fichier trop gros");
        File tmp = new File(target.getPath() + ".part");
        try (InputStream in = conn.getInputStream(); OutputStream out = new FileOutputStream(tmp)) {
            byte[] buf = new byte[64 * 1024];
            long done = 0;
            int lastPct = -1;
            int n;
            while ((n = in.read(buf)) != -1) {
                out.write(buf, 0, n);
                done += n;
                if (done > MAX_BYTES) throw new IOException("Fichier trop gros");
                if (total > 0) {
                    int pct = (int) (done * 100 / total);
                    if (pct != lastPct) {
                        lastPct = pct;
                        JSObject p = new JSObject();
                        p.put("percent", pct);
                        notifyListeners("progress", p);
                    }
                }
            }
        } finally {
            conn.disconnect();
        }
        if (target.exists() && !target.delete()) throw new IOException("Ancien fichier non supprimé");
        if (!tmp.renameTo(target)) throw new IOException("Écriture impossible");
    }
}
