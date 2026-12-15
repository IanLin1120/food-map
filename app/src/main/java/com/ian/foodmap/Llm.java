package com.ian.foodmap;

import android.app.DownloadManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.os.Build;
import android.util.Base64;

import com.google.ai.edge.litertlm.Backend;
import com.google.ai.edge.litertlm.Content;
import com.google.ai.edge.litertlm.Contents;
import com.google.ai.edge.litertlm.Conversation;
import com.google.ai.edge.litertlm.ConversationConfig;
import com.google.ai.edge.litertlm.Engine;
import com.google.ai.edge.litertlm.EngineConfig;
import com.google.ai.edge.litertlm.Message;
import com.google.ai.edge.litertlm.MessageCallback;
import com.google.ai.edge.litertlm.SamplerConfig;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.util.ArrayList;
import java.util.List;

/** 離線 AI（手機本機執行 Gemma 4 E2B，LiteRT-LM）：下載模型、載入、看圖回答 */
final class Llm {
    static final String FILE = "gemma-4-E2B-it.litertlm";
    static Engine engine; static String engineKey = "";
    static volatile boolean busy = false;

    static File modelFile(Context c) { File d = c.getExternalFilesDir("models"); if (d == null) d = new File(c.getFilesDir(), "models"); d.mkdirs(); return new File(d, FILE); }
    static SharedPreferences sp(Context c) { return c.getSharedPreferences("llm", Context.MODE_PRIVATE); }

    static String info(Context c) {
        JSONObject o = new JSONObject();
        try {
            File f = modelFile(c); long dl = sp(c).getLong("dl", -1);
            o.put("abi", Build.SUPPORTED_ABIS.length > 0 ? Build.SUPPORTED_ABIS[0] : "");
            o.put("ok64", Build.SUPPORTED_64_BIT_ABIS.length > 0);
            android.app.ActivityManager.MemoryInfo mi = new android.app.ActivityManager.MemoryInfo();
            ((android.app.ActivityManager) c.getSystemService(Context.ACTIVITY_SERVICE)).getMemoryInfo(mi);
            o.put("ram", mi.totalMem); o.put("free", f.getParentFile() != null ? f.getParentFile().getUsableSpace() : 0);
            o.put("loaded", engine != null); o.put("busy", busy); o.put("backend", engineKey); o.put("gpuFail", gpuFail);
            if (dl >= 0) {
                DownloadManager dm = (DownloadManager) c.getSystemService(Context.DOWNLOAD_SERVICE);
                Cursor q = dm.query(new DownloadManager.Query().setFilterById(dl));
                if (q != null && q.moveToFirst()) {
                    int st = q.getInt(q.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
                    o.put("dlSt", st == DownloadManager.STATUS_SUCCESSFUL ? "done" : st == DownloadManager.STATUS_FAILED ? "fail" : st == DownloadManager.STATUS_PAUSED ? "paused" : "run");
                    o.put("got", q.getLong(q.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR)));
                    o.put("total", q.getLong(q.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES)));
                    o.put("reason", q.getInt(q.getColumnIndexOrThrow(DownloadManager.COLUMN_REASON)));
                    if (st == DownloadManager.STATUS_SUCCESSFUL) sp(c).edit().remove("dl").apply();
                    if (st == DownloadManager.STATUS_FAILED) sp(c).edit().remove("dl").apply();
                } else sp(c).edit().remove("dl").apply();
                if (q != null) q.close();
            }
            boolean have = f.exists() && f.length() > 1_000_000_000L && sp(c).getLong("dl", -1) < 0;
            o.put("have", have); o.put("size", f.exists() ? f.length() : 0);
        } catch (Throwable t) { try { o.put("err", String.valueOf(t)); } catch (Throwable ignored) { } }
        return o.toString();
    }

    static String download(Context c, String url) {
        try {
            File f = modelFile(c); if (f.exists()) f.delete();
            DownloadManager dm = (DownloadManager) c.getSystemService(Context.DOWNLOAD_SERVICE);
            DownloadManager.Request r = new DownloadManager.Request(Uri.parse(url));
            r.setTitle("日日帳本：離線 AI 模型"); r.setDescription("Gemma 4 E2B（約 2.6 GB）");
            r.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            r.setDestinationUri(Uri.fromFile(f));
            r.setAllowedOverMetered(true); r.setAllowedOverRoaming(false);
            long id = dm.enqueue(r); sp(c).edit().putLong("dl", id).apply(); return "ok";
        } catch (Throwable t) { return "err:" + t.getMessage(); }
    }
    static void cancel(Context c) {
        try { long id = sp(c).getLong("dl", -1); if (id >= 0) ((DownloadManager) c.getSystemService(Context.DOWNLOAD_SERVICE)).remove(id); } catch (Throwable ignored) { }
        sp(c).edit().remove("dl").apply(); try { modelFile(c).delete(); } catch (Throwable ignored) { }
    }
    static synchronized void unload() { try { if (engine != null) engine.close(); } catch (Throwable ignored) { } engine = null; engineKey = ""; }
    static void delete(Context c) { unload(); cancel(c); }

    static Engine make(Context c, File f, String key) throws Exception {
        int th = Math.max(2, Math.min(6, Runtime.getRuntime().availableProcessors() - 2));
        Backend b = "gpu".equals(key) ? new Backend.GPU() : new Backend.CPU(th, null);
        Backend vb = "gpu".equals(key) ? new Backend.GPU() : new Backend.CPU(th, null);
        EngineConfig cfg = new EngineConfig(f.getAbsolutePath(), b, vb, null, 4096, null, c.getCacheDir().getAbsolutePath());
        Engine e = new Engine(cfg);
        try { e.initialize(); } catch (Throwable t) { try { e.close(); } catch (Throwable ignored) { } throw t instanceof Exception ? (Exception) t : new Exception(t); }
        return e;
    }
    /** 要 GPU 但這支手機載入失敗 → 自動改用 CPU（gpuFail 記錄原因給畫面顯示） */
    static String gpuFail = "";
    static synchronized Engine ensure(Context c, String backend) throws Exception {
        String key = "gpu".equals(backend) ? "gpu" : "cpu";
        if (engine != null && (key.equals(engineKey) || ("gpu".equals(key) && !gpuFail.isEmpty()))) return engine;
        unload();
        File f = modelFile(c); if (!f.exists()) throw new Exception("還沒有下載離線 AI 模型");
        if ("gpu".equals(key)) {
            try { engine = make(c, f, "gpu"); engineKey = "gpu"; gpuFail = ""; return engine; }
            catch (Throwable t) { gpuFail = String.valueOf(t.getMessage() != null ? t.getMessage() : t); }
        }
        engine = make(c, f, "cpu"); engineKey = "cpu"; return engine;
    }

    /** 圖片縮到長邊 1024px，轉成 PNG（LiteRT-LM 的圖片輸入） */
    static byte[] png(String b64) {
        byte[] raw = Base64.decode(b64, Base64.DEFAULT);
        BitmapFactory.Options op = new BitmapFactory.Options(); op.inJustDecodeBounds = true; BitmapFactory.decodeByteArray(raw, 0, raw.length, op);
        int s = 1; while (Math.max(op.outWidth, op.outHeight) / s > 2048) s *= 2;
        BitmapFactory.Options o2 = new BitmapFactory.Options(); o2.inSampleSize = s; Bitmap bm = BitmapFactory.decodeByteArray(raw, 0, raw.length, o2);
        if (bm == null) return raw;
        int w = bm.getWidth(), h = bm.getHeight(), m = Math.max(w, h);
        if (m > 1024) { float k = 1024f / m; Bitmap sc = Bitmap.createScaledBitmap(bm, Math.round(w * k), Math.round(h * k), true); if (sc != bm) bm.recycle(); bm = sc; }
        ByteArrayOutputStream bo = new ByteArrayOutputStream(); bm.compress(Bitmap.CompressFormat.PNG, 100, bo); bm.recycle(); return bo.toByteArray();
    }

    interface Out { void send(String id, String kind, String s); }

    static void run(final Context c, final String id, final String prompt, final String imgsJson, final String backend, final Out out) {
        if (busy) { out.send(id, "err", "離線 AI 還在處理上一個工作"); return; }
        busy = true;
        new Thread(new Runnable() { public void run() {
            Conversation conv = null;
            try {
                out.send(id, "stage", "load");
                Engine e = ensure(c, backend);
                if ("gpu".equals(backend) && "cpu".equals(engineKey)) out.send(id, "stage", "gpuOff");
                out.send(id, "stage", "read");
                List<Content> parts = new ArrayList<>();
                JSONArray a = new JSONArray(imgsJson == null || imgsJson.isEmpty() ? "[]" : imgsJson);
                for (int i = 0; i < a.length() && i < 4; i++) parts.add(new Content.ImageBytes(png(a.getString(i))));
                parts.add(new Content.Text(prompt));
                conv = e.createConversation(new ConversationConfig(Contents.Companion.of("你是讀取台灣收據、帳單和菜單的助手，只依照使用者指定的格式輸出。"), new ArrayList<Message>(), new ArrayList<com.google.ai.edge.litertlm.ToolProvider>(), new SamplerConfig(1, 1.0, 0.0, 0)));
                final Conversation cv = conv; final StringBuilder sb = new StringBuilder(); final Object lock = new Object(); final boolean[] fin = {false}; final String[] err = {null};
                conv.sendMessageAsync(Contents.Companion.of(parts), new MessageCallback() {
                    @Override public void onMessage(Message m) { String s = m.toString(); sb.append(s); out.send(id, "tok", s); }
                    @Override public void onDone() { synchronized (lock) { fin[0] = true; lock.notifyAll(); } }
                    @Override public void onError(Throwable t) { err[0] = String.valueOf(t.getMessage()); synchronized (lock) { fin[0] = true; lock.notifyAll(); } }
                });
                synchronized (lock) { long t0 = System.currentTimeMillis(); while (!fin[0] && System.currentTimeMillis() - t0 < 10 * 60000) lock.wait(1000); }
                if (err[0] != null) out.send(id, "err", err[0]); else out.send(id, "done", sb.toString());
            } catch (Throwable t) { out.send(id, "err", String.valueOf(t.getMessage() != null ? t.getMessage() : t)); }
            finally { try { if (conv != null) conv.close(); } catch (Throwable ignored) { } busy = false; }
        } }).start();
    }
}
