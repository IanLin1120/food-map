package com.ian.foodmap;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URL;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.SecureRandom;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Google 登入（瀏覽器）：用「電腦版應用程式」用戶端，打開手機瀏覽器的 Google 登入頁，登入完回到 127.0.0.1 的本機小伺服器。
 *  不綁套件名稱和 SHA-1；密碼只在 Google 的網頁輸入，App 拿不到。
 *  更新權杖（refresh token）用 Android Keystore 加密後存在 App 自己的資料夾；存取權杖只放在記憶體。 */
final class GAcct {
    static final int REQ = 21;
    static final String SCOPE = "https://www.googleapis.com/auth/drive.file openid email";
    interface Sink { void on(String json); }
    final Activity a; final Sink sink; String at = ""; long atExp = 0; volatile int gen; volatile ServerSocket cur;
    GAcct(Activity a, Sink s) { this.a = a; this.sink = s; }

    SharedPreferences sp() { return a.getSharedPreferences("gacct", Context.MODE_PRIVATE); }
    String acct() { return sp().getString("acct", ""); }
    static String cid() { return BuildConfig.GDESK_ID; }
    static String sec() { return BuildConfig.GDESK_SECRET; }

    String info() { JSONObject o = new JSONObject(); try { o.put("acct", acct()); o.put("pkg", a.getPackageName()); o.put("sha1", sha1()); o.put("dev", Build.MODEL == null ? "" : Build.MODEL); o.put("web", 1); o.put("ready", !cid().isEmpty() && !sec().isEmpty()); } catch (Exception e) { } return o.toString(); }

    @SuppressWarnings("deprecation") String sha1() {
        try { PackageManager pm = a.getPackageManager(); Signature[] s;
            if (Build.VERSION.SDK_INT >= 28) { PackageInfo p = pm.getPackageInfo(a.getPackageName(), PackageManager.GET_SIGNING_CERTIFICATES); s = p.signingInfo.getApkContentsSigners(); }
            else s = pm.getPackageInfo(a.getPackageName(), PackageManager.GET_SIGNATURES).signatures;
            byte[] d = MessageDigest.getInstance("SHA-1").digest(s[0].toByteArray()); StringBuilder b = new StringBuilder(); for (byte x : d) { if (b.length() > 0) b.append(':'); b.append(String.format("%02X", x & 255)); } return b.toString();
        } catch (Throwable t) { return ""; }
    }

    void send(String id, String token, String err) { JSONObject o = new JSONObject(); try { o.put("id", id); o.put("acct", acct()); if (token != null) o.put("token", token); if (err != null) o.put("err", err); } catch (Exception e) { } sink.on(o.toString()); }

    /* ---------- 更新權杖加密存放 ---------- */
    SecretKey key() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore"); ks.load(null);
        if (!ks.containsAlias("gacct")) { KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
            g.init(new KeyGenParameterSpec.Builder("gacct", KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build()); g.generateKey(); }
        return (SecretKey) ks.getKey("gacct", null);
    }
    void putRt(String rt) {
        try { if (rt == null || rt.isEmpty()) { sp().edit().remove("rt").apply(); return; } Cipher c = Cipher.getInstance("AES/GCM/NoPadding"); c.init(Cipher.ENCRYPT_MODE, key());
            byte[] iv = c.getIV(), e = c.doFinal(rt.getBytes("UTF-8")); sp().edit().putString("rt", Base64.encodeToString(iv, Base64.NO_WRAP) + "." + Base64.encodeToString(e, Base64.NO_WRAP)).apply(); } catch (Throwable t) { }
    }
    String getRt() {
        try { String v = sp().getString("rt", ""); if (v.isEmpty()) return ""; String[] p = v.split("\\."); Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, Base64.decode(p[0], Base64.NO_WRAP))); return new String(c.doFinal(Base64.decode(p[1], Base64.NO_WRAP)), "UTF-8"); } catch (Throwable t) { return ""; }
    }

    static String b64u(byte[] b) { return Base64.encodeToString(b, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING); }
    static String enc(String s) { try { return URLEncoder.encode(s, "UTF-8"); } catch (Exception e) { return s; } }

    /** 呼叫 Google 的權杖網址；回傳 JSON（錯誤時也是 JSON，裡面有 error） */
    JSONObject post(String url, String body) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection(); c.setConnectTimeout(20000); c.setReadTimeout(30000); c.setRequestMethod("POST"); c.setDoOutput(true);
        c.setRequestProperty("Content-Type", "application/x-www-form-urlencoded"); OutputStream o = c.getOutputStream(); o.write(body.getBytes("UTF-8")); o.close();
        int code = c.getResponseCode(); InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream(); StringBuilder sb = new StringBuilder();
        if (in != null) { BufferedReader r = new BufferedReader(new InputStreamReader(in, "UTF-8")); String l; while ((l = r.readLine()) != null) sb.append(l); r.close(); }
        try { return new JSONObject(sb.toString()); } catch (Exception e) { JSONObject j = new JSONObject(); j.put("error", "HTTP " + code); return j; }
    }
    static String errOf(JSONObject j) { String e = j.optString("error", ""), d = j.optString("error_description", ""); return (e + (d.isEmpty() ? "" : " " + d)).trim(); }

    /** 開瀏覽器登入：PKCE＋本機轉址，登入完拿到更新權杖 */
    void pick() {
        if (cid().isEmpty() || sec().isEmpty()) { send("pick", null, "NOSECRET"); return; }
        /* 上一次開的登入頁沒完成就又按一次：關掉舊的，只認最新這一次 */
        final int my = ++gen; try { if (cur != null) cur.close(); } catch (Exception e) { }
        new Thread(new Runnable() { void out(String err) { if (my == gen) send("pick", null, err); }
          public void run() {
            ServerSocket ss = null;
            try {
                SecureRandom r = new SecureRandom(); byte[] v = new byte[48]; r.nextBytes(v); final String ver = b64u(v), chal = b64u(MessageDigest.getInstance("SHA-256").digest(ver.getBytes("US-ASCII")));
                byte[] s = new byte[16]; r.nextBytes(s); final String st = b64u(s);
                ss = new ServerSocket(0, 1, InetAddress.getByName("127.0.0.1")); cur = ss; ss.setSoTimeout(600000); final String redir = "http://127.0.0.1:" + ss.getLocalPort();
                String n = acct(); final String url = "https://accounts.google.com/o/oauth2/v2/auth?client_id=" + enc(cid()) + "&redirect_uri=" + enc(redir) + "&response_type=code&scope=" + enc(SCOPE)
                    + "&code_challenge=" + chal + "&code_challenge_method=S256&state=" + st + "&access_type=offline&prompt=consent%20select_account" + (n.isEmpty() ? "" : "&login_hint=" + enc(n));
                a.runOnUiThread(new Runnable() { public void run() { try { Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url)); i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); a.startActivity(i); } catch (Throwable t) { out("NOBROWSER"); } } });
                String q = null;
                while (q == null) {
                    Socket so = ss.accept(); BufferedReader rd = new BufferedReader(new InputStreamReader(so.getInputStream(), "UTF-8")); String line = rd.readLine(); OutputStream os = so.getOutputStream();
                    if (line == null || !line.contains("?")) { os.write("HTTP/1.1 204 No Content\r\nConnection: close\r\n\r\n".getBytes("UTF-8")); so.close(); continue; }
                    q = line.split(" ")[1].replaceFirst("^[^?]*\\?", ""); boolean ok = q.contains("code=");
                    String html = "<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'><body style='margin:0;font-family:sans-serif;background:#efe5d3;color:#3a2c22;display:flex;align-items:center;justify-content:center;height:100vh;text-align:center'><div><div style='font-size:3rem'>" + (ok ? "✅" : "↩️") + "</div><h2>" + (ok ? "登入完成" : "已取消") + "</h2><p>請回到日日帳本</p></div></body>";
                    byte[] b = html.getBytes("UTF-8"); os.write(("HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: " + b.length + "\r\nConnection: close\r\n\r\n").getBytes("UTF-8")); os.write(b); os.flush(); so.close();
                }
                a.runOnUiThread(new Runnable() { public void run() { try { Intent it = new Intent(a, MainActivity.class); it.addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT | Intent.FLAG_ACTIVITY_SINGLE_TOP); a.startActivity(it); } catch (Throwable t) { } } });
                String code = "", state = "", err = "";
                for (String kv : q.split("&")) { String[] p = kv.split("=", 2); String val = p.length > 1 ? URLDecoder.decode(p[1], "UTF-8") : ""; if (p[0].equals("code")) code = val; else if (p[0].equals("state")) state = val; else if (p[0].equals("error")) err = val; }
                if (!err.isEmpty()) { out("access_denied".equals(err) ? "CANCEL" : err); return; }
                if (!st.equals(state) || code.isEmpty()) { out("登入沒有完成"); return; }
                JSONObject j = post("https://oauth2.googleapis.com/token", "code=" + enc(code) + "&client_id=" + enc(cid()) + "&client_secret=" + enc(sec()) + "&redirect_uri=" + enc(redir) + "&grant_type=authorization_code&code_verifier=" + enc(ver));
                if (!j.has("access_token")) { out(errOf(j)); return; }
                String email = "";
                try { String[] p = j.optString("id_token", "").split("\\."); if (p.length > 1) email = new JSONObject(new String(Base64.decode(p[1], Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING), "UTF-8")).optString("email", ""); } catch (Throwable t) { }
                if (j.has("refresh_token")) putRt(j.getString("refresh_token"));
                at = j.getString("access_token"); atExp = System.currentTimeMillis() + (j.optLong("expires_in", 3600) - 120) * 1000L;
                sp().edit().putString("acct", email.isEmpty() ? "Google 帳號" : email).apply(); if (my == gen) send("pick", null, null);
            } catch (java.net.SocketTimeoutException e) { out("CANCEL");
            } catch (java.io.IOException e) { out("NETWORK");
            } catch (Throwable t) { out("" + t.getMessage());
            } finally { try { if (ss != null) ss.close(); } catch (Exception e) { } }
        } }).start();
    }
    boolean result(int req, int res, Intent d) { return false; }

    /** 要存取權杖：記憶體裡的還有效就直接給；否則用更新權杖換新的（不會跳任何畫面） */
    void token(final String id, final boolean ui, final String bad) {
        if (acct().isEmpty()) { send(id, null, "LOGIN"); return; }
        if (!at.isEmpty() && System.currentTimeMillis() < atExp && (bad == null || !bad.equals(at))) { send(id, at, null); return; }
        new Thread(new Runnable() { public void run() {
            try { String rt = getRt(); if (rt.isEmpty()) { send(id, null, "REAUTH"); return; }
                JSONObject j = post("https://oauth2.googleapis.com/token", "client_id=" + enc(cid()) + "&client_secret=" + enc(sec()) + "&refresh_token=" + enc(rt) + "&grant_type=refresh_token");
                if (!j.has("access_token")) { String e = errOf(j); if (e.startsWith("invalid_grant")) { putRt(""); send(id, null, "REAUTH"); } else send(id, null, e); return; }
                at = j.getString("access_token"); atExp = System.currentTimeMillis() + (j.optLong("expires_in", 3600) - 120) * 1000L; send(id, at, null);
            } catch (java.io.IOException e) { send(id, null, "NETWORK"); } catch (Throwable t) { send(id, null, "" + t.getMessage()); }
        } }).start();
    }
    /** 登出：撤銷授權、清掉權杖 */
    void out() {
        final String rt = getRt(); at = ""; atExp = 0; putRt(""); sp().edit().putString("acct", "").apply();
        if (!rt.isEmpty()) new Thread(new Runnable() { public void run() { try { post("https://oauth2.googleapis.com/revoke", "token=" + enc(rt)); } catch (Throwable t) { } } }).start();
    }
}
