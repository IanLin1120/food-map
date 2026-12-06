package com.ian.foodmap;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.Calendar;

/* 常用紀錄提醒：時間到在通知欄跳出提醒，連續震動五次、不響鈴。
   網頁算好第一次的時間和重複規則交給這裡；時間到之後這裡自己排下一次，App 沒打開也會繼續提醒。
   每一筆：{id, at(毫秒), title, text, rep:{k:'m' 每月幾號(d, 0=月底) | 'M' 每 n 個月 | 'd' 每 n 天}} */
public class Remind extends BroadcastReceiver {
    static final String CH = "tplRemind6", ACT = "com.ian.foodmap.REMIND";
    /* 連續五次短震動 */
    static final long[] VIB = {0, 160, 140, 160, 140, 160, 140, 160, 140, 160};

    static SharedPreferences sp(Context c) { return c.getSharedPreferences("remind", Context.MODE_PRIVATE); }
    static JSONArray list(Context c) { try { return new JSONArray(sp(c).getString("L", "[]")); } catch (Exception e) { return new JSONArray(); } }
    static void save(Context c, JSONArray L) { sp(c).edit().putString("L", L.toString()).apply(); }
    static int code(String id) { return 0x5000 + (id.hashCode() & 0x0fff); }

    static PendingIntent fire(Context c, String id) {
        Intent i = new Intent(c, Remind.class).setAction(ACT).putExtra("id", id).setData(android.net.Uri.parse("remind://" + id));
        return PendingIntent.getBroadcast(c, code(id), i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static boolean exactOk(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        return am != null && (Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms());
    }

    static void arm(Context c, String id, long at) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE); if (am == null) return;
        PendingIntent pi = fire(c, id);
        try { if (exactOk(c)) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi); else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi); }
        catch (Exception e) { try { am.set(AlarmManager.RTC_WAKEUP, at, pi); } catch (Exception e2) { } }
    }

    /* 照規則往後算下一次 */
    static long next(long at, JSONObject rep) {
        Calendar k = Calendar.getInstance(); k.setTimeInMillis(at); String t = rep.optString("k", "d");
        if (t.equals("m")) { int d = rep.optInt("d", 1); k.set(Calendar.DAY_OF_MONTH, 1); k.add(Calendar.MONTH, 1); int max = k.getActualMaximum(Calendar.DAY_OF_MONTH); k.set(Calendar.DAY_OF_MONTH, d <= 0 || d > max ? max : d); }
        else if (t.equals("M")) { int day = k.get(Calendar.DAY_OF_MONTH); k.set(Calendar.DAY_OF_MONTH, 1); k.add(Calendar.MONTH, Math.max(1, rep.optInt("n", 1))); k.set(Calendar.DAY_OF_MONTH, Math.min(day, k.getActualMaximum(Calendar.DAY_OF_MONTH))); }
        else k.add(Calendar.DAY_OF_MONTH, Math.max(1, rep.optInt("n", 30)));
        /* 到期後挑週五／六／日：往後找到那一天 */
        if (rep.has("wd")) { int want = rep.optInt("wd", 6) + 1, g = 0; while (k.get(Calendar.DAY_OF_WEEK) != want && g++ < 7) k.add(Calendar.DAY_OF_MONTH, 1); }
        return k.getTimeInMillis();
    }

    /* 網頁傳來整份清單：取消舊的，排新的 */
    static void setAll(Context c, String json) {
        JSONArray old = list(c), L; try { L = new JSONArray(json); } catch (Exception e) { return; }
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        for (int i = 0; i < old.length(); i++) { JSONObject o = old.optJSONObject(i); if (o != null && am != null) am.cancel(fire(c, o.optString("id"))); }
        save(c, L); armAll(c);
    }

    static void armAll(Context c) {
        JSONArray L = list(c), K = new JSONArray(); long now = System.currentTimeMillis();
        for (int i = 0; i < L.length(); i++) { JSONObject o = L.optJSONObject(i); if (o == null) continue;
            long at = o.optLong("at", 0); JSONObject rep = o.optJSONObject("rep");
            if (rep == null) { if (at <= now - 60000) continue; }   /* 只響一次的（週一預告、晚上追問）過了就不要了 */
            else { int guard = 0; while (at <= now && guard++ < 400) at = next(at, rep); }
            try { o.put("at", at); } catch (Exception e) { } arm(c, o.optString("id"), at); K.put(o); }
        save(c, K);
    }

    static void post(Context c, JSONObject o) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE); if (nm == null) return;
        try { nm.deleteNotificationChannel("tplRemind5"); } catch (Exception e) { }
        NotificationChannel ch = new NotificationChannel(CH, "常用紀錄提醒", NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("常用紀錄到期提醒：跳出通知、連續五次短震動、不響鈴"); ch.setSound(null, null); ch.enableVibration(false);
        nm.createNotificationChannel(ch);
        String id = o.optString("id");
        Intent open = new Intent(c, MainActivity.class).setAction("com.ian.foodmap.REMIND_" + id).putExtra("quick", o.optString("open", "tplr:" + id))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(c, code(id), open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification n = new Notification.Builder(c, CH).setSmallIcon(R.drawable.ic_stat).setColor(Quick.accent(c))
            .setContentTitle(o.optString("title", "⭐ 常用紀錄提醒")).setContentText(o.optString("text", ""))
            .setStyle(new Notification.BigTextStyle().bigText(o.optString("text", "")))
            .setCategory(Notification.CATEGORY_REMINDER).setAutoCancel(true).setContentIntent(pi).setVisibility(Notification.VISIBILITY_PRIVATE)
            .build();
        nm.notify(code(id), n);
        buzz5(c);
    }
    /* 自己震動五次短震動（通知管道的震動有些手機只震一下） */
    static void buzz5(Context c) {
        try {
            android.os.Vibrator v;
            if (Build.VERSION.SDK_INT >= 31) { android.os.VibratorManager vm = (android.os.VibratorManager) c.getSystemService(Context.VIBRATOR_MANAGER_SERVICE); v = vm == null ? null : vm.getDefaultVibrator(); }
            else v = (android.os.Vibrator) c.getSystemService(Context.VIBRATOR_SERVICE);
            if (v == null || !v.hasVibrator()) return;
            android.os.VibrationEffect ef = android.os.VibrationEffect.createWaveform(VIB, -1);
            if (Build.VERSION.SDK_INT >= 33) v.vibrate(ef, android.os.VibrationAttributes.createForUsage(android.os.VibrationAttributes.USAGE_ALARM));
            else v.vibrate(ef, new android.media.AudioAttributes.Builder().setUsage(android.media.AudioAttributes.USAGE_ALARM).setContentType(android.media.AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
        } catch (Throwable t) { }
    }

    @Override public void onReceive(Context c, Intent in) {
        try {
            String id = in.getStringExtra("id"); if (id == null) return;
            JSONArray L = list(c);
            for (int i = 0; i < L.length(); i++) { JSONObject o = L.optJSONObject(i); if (o == null || !id.equals(o.optString("id"))) continue;
                post(c, o);
                JSONObject rep = o.optJSONObject("rep");
                if (rep == null) { L.remove(i); save(c, L); break; }   /* 只響一次 */
                long at = o.optLong("at", System.currentTimeMillis()), now = System.currentTimeMillis(); int guard = 0;
                do { at = next(at, rep); } while (at <= now && guard++ < 400);
                o.put("at", at); save(c, L); arm(c, id, at); break; }
        } catch (Throwable t) { }
    }
}
