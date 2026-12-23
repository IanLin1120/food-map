package com.ian.foodmap;

import android.accounts.Account;
import android.accounts.AccountManager;
import android.accounts.AccountManagerCallback;
import android.accounts.AccountManagerFuture;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.os.Build;
import android.os.Bundle;

import org.json.JSONObject;

import java.security.MessageDigest;

/** 用手機裡的 Google 帳戶登入：系統的「選擇帳戶」視窗，再向 Google 要「只能存取本 App 自己建立的雲端檔案」的授權。密碼不會經過本 App，權杖只留在記憶體 */
final class GAcct {
    static final int REQ = 21; static final String TYPE = "oauth2:https://www.googleapis.com/auth/drive.file";
    interface Sink { void on(String json); }
    final Activity a; final Sink sink;
    GAcct(Activity a, Sink s) { this.a = a; this.sink = s; }

    SharedPreferences sp() { return a.getSharedPreferences("gacct", Context.MODE_PRIVATE); }
    String acct() { return sp().getString("acct", ""); }
    void put(String n) { sp().edit().putString("acct", n == null ? "" : n).apply(); }

    /** 目前的帳戶、套件名稱、簽章指紋（第一次到 Google Cloud 登記時要用） */
    String info() { JSONObject o = new JSONObject(); try { o.put("acct", acct()); o.put("pkg", a.getPackageName()); o.put("sha1", sha1()); o.put("dev", Build.MODEL == null ? "" : Build.MODEL); } catch (Exception e) { } return o.toString(); }

    @SuppressWarnings("deprecation") String sha1() {
        try { PackageManager pm = a.getPackageManager(); Signature[] s;
            if (Build.VERSION.SDK_INT >= 28) { PackageInfo p = pm.getPackageInfo(a.getPackageName(), PackageManager.GET_SIGNING_CERTIFICATES); s = p.signingInfo.getApkContentsSigners(); }
            else s = pm.getPackageInfo(a.getPackageName(), PackageManager.GET_SIGNATURES).signatures;
            byte[] d = MessageDigest.getInstance("SHA-1").digest(s[0].toByteArray()); StringBuilder b = new StringBuilder(); for (byte x : d) { if (b.length() > 0) b.append(':'); b.append(String.format("%02X", x & 255)); } return b.toString();
        } catch (Throwable t) { return ""; }
    }

    void send(String id, String token, String err) { JSONObject o = new JSONObject(); try { o.put("id", id); o.put("acct", acct()); if (token != null) o.put("token", token); if (err != null) o.put("err", err); } catch (Exception e) { } sink.on(o.toString()); }

    /** 開「選擇帳戶」視窗，也可以在那裡新增帳戶 */
    void pick() {
        try { String n = acct(); a.startActivityForResult(AccountManager.newChooseAccountIntent(n.isEmpty() ? null : new Account(n, "com.google"), null, new String[]{"com.google"}, null, null, null, null), REQ); }
        catch (Throwable t) { send("pick", null, "NOPICK"); }
    }
    boolean result(int req, int res, Intent d) {
        if (req != REQ) return false; String n = res == Activity.RESULT_OK && d != null ? d.getStringExtra(AccountManager.KEY_ACCOUNT_NAME) : null;
        if (n == null || n.isEmpty()) send("pick", null, "CANCEL"); else { put(n); send("pick", null, null); } return true;
    }

    /** 要一個授權權杖。ui＝true 時需要同意會跳出 Google 的同意畫面；背景自動備份用 false，不打擾使用者 */
    void token(final String id, final boolean ui, String bad) {
        final String n = acct(); if (n.isEmpty()) { send(id, null, "LOGIN"); return; }
        try { AccountManager m = AccountManager.get(a); if (bad != null && !bad.isEmpty()) m.invalidateAuthToken("com.google", bad); Account c = new Account(n, "com.google");
            AccountManagerCallback<Bundle> cb = new AccountManagerCallback<Bundle>() { public void run(AccountManagerFuture<Bundle> f) {
                try { Bundle b = f.getResult(); String t = b.getString(AccountManager.KEY_AUTHTOKEN); if (t != null) send(id, t, null); else if (b.containsKey(AccountManager.KEY_INTENT)) send(id, null, "CONSENT"); else send(id, null, "" + b.getString(AccountManager.KEY_ERROR_MESSAGE)); }
                catch (android.accounts.OperationCanceledException e) { send(id, null, "CANCEL"); }
                catch (java.io.IOException e) { send(id, null, "NETWORK"); }
                catch (Throwable e) { send(id, null, "" + e.getMessage()); } } };
            if (ui) m.getAuthToken(c, TYPE, null, a, cb, null); else m.getAuthToken(c, TYPE, null, false, cb, null);
        } catch (Throwable t) { send(id, null, "" + t.getMessage()); }
    }
    void out() { put(""); }
}
