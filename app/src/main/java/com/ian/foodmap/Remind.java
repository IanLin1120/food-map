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
    static final String CH = "tplRemind5", ACT = "com.ian.foodmap.REMIND";
    static final long[] VIB = {0, 300, 220, 300, 220, 300, 220, 300, 220, 300};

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
        JSONArray L = list(c); long now = System.currentTimeMillis();
        for (int i = 0; i < L.length(); i++) { JSONObject o = L.optJSONObject(i); if (o == null) continue;
            long at = o.optLong("at", 0); int guard = 0; while (at <= now && guard++ < 400) at = next(at, o.optJSONObject("rep") == null ? new JSONObject() : o.optJSONObject("rep"));
            try { o.put("at", at); } catch (Exception e) { } arm(c, o.optString("id"), at); }
        save(c, L);
    }

    static void post(Context c, JSONObject o) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE); if (nm == null) return;
        NotificationChannel ch = new NotificationChannel(CH, "常用紀錄提醒", NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("常用紀錄到期提醒：跳出通知、連續震動五次、不響鈴"); ch.setSound(null, null); ch.enableVibration(true); ch.setVibrationPattern(VIB);
        nm.createNotificationChannel(ch);
        String id = o.optString("id");
        Intent open = new Intent(c, MainActivity.class).setAction("com.ian.foodmap.REMIND_" + id).putExtra("quick", "tplr:" + id)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(c, code(id), open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification n = new Notification.Builder(c, CH).setSmallIcon(R.drawable.ic_stat).setColor(Quick.accent(c))
            .setContentTitle(o.optString("title", "⭐ 常用紀錄提醒")).setContentText(o.optString("text", ""))
            .setStyle(new Notification.BigTextStyle().bigText(o.optString("text", "")))
            .setCategory(Notification.CATEGORY_REMINDER).setAutoCancel(true).setContentIntent(pi).setVisibility(Notification.VISIBILITY_PRIVATE)
            .build();
        nm.notify(code(id), n);
    }

    @Override public void onReceive(Context c, Intent in) {
        try {
            String id = in.getStringExtra("id"); if (id == null) return;
            JSONArray L = list(c);
            for (int i = 0; i < L.length(); i++) { JSONObject o = L.optJSONObject(i); if (o == null || !id.equals(o.optString("id"))) continue;
                post(c, o);
                JSONObject rep = o.optJSONObject("rep"); long at = o.optLong("at", System.currentTimeMillis()), now = System.currentTimeMillis(); int guard = 0;
                do { at = next(at, rep == null ? new JSONObject() : rep); } while (at <= now && guard++ < 400);
                o.put("at", at); save(c, L); arm(c, id, at); break; }
        } catch (Throwable t) { }
    }
}
