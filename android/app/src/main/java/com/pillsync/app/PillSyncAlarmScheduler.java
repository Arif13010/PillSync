package com.pillsync.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONObject;

public class PillSyncAlarmScheduler {

    public static void scheduleAlarmList(Context context, JSONArray alarms) {
        cancelAll(context);
        PillSyncAlarmStorage.saveAlarms(context, alarms);

        long now = System.currentTimeMillis();
        for (int i = 0; i < alarms.length(); i++) {
            JSONObject alarm = alarms.optJSONObject(i);
            if (alarm == null) continue;
            long triggerAt = alarm.optLong("triggerAtMillis", 0L);
            if (triggerAt <= now) continue;
            scheduleSingleAlarm(context, alarm);
        }
    }

    public static void scheduleSingleAlarm(Context context, JSONObject alarm) {
        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarmManager == null) return;

        int id = alarm.optInt("id", (int) (System.currentTimeMillis() & 0x7fffffff));
        long triggerAt = alarm.optLong("triggerAtMillis", System.currentTimeMillis() + 1000L);

        Intent intent = new Intent(context, PillSyncAlarmReceiver.class);
        intent.setAction(PillSyncAlarmReceiver.ACTION_TRIGGER_ALARM);
        intent.putExtra(PillSyncAlarmService.EXTRA_ALARM_ID, id);
        intent.putExtra(PillSyncAlarmService.EXTRA_REMINDER_ID, alarm.optString("reminderId", ""));
        intent.putExtra(PillSyncAlarmService.EXTRA_DATE_STR, alarm.optString("dateStr", ""));
        intent.putExtra(PillSyncAlarmService.EXTRA_TITLE, alarm.optString("title", "PillSync Medication"));
        intent.putExtra(PillSyncAlarmService.EXTRA_BODY, alarm.optString("body", "Time for your medicine"));
        intent.putExtra(PillSyncAlarmService.EXTRA_TIME_LABEL, alarm.optString("timeLabel", ""));
        intent.putExtra(PillSyncAlarmService.EXTRA_SOUND_ENABLED, alarm.optBoolean("soundEnabled", true));
        intent.putExtra(PillSyncAlarmService.EXTRA_VIBRATION_ENABLED, alarm.optBoolean("vibrationEnabled", true));
        intent.putExtra(PillSyncAlarmService.EXTRA_SNOOZE_MINUTES, alarm.optInt("snoozeMinutes", 10));

        PendingIntent pi = PendingIntent.getBroadcast(
                context,
                id,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent openAppIntent = new Intent(context, MainActivity.class);
        openAppIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent showPi = PendingIntent.getActivity(
                context,
                id + 1,
                openAppIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        try {
            // AlarmClockInfo wakes device reliably from Doze/MIUI battery saver and shows alarm icon
            AlarmManager.AlarmClockInfo info = new AlarmManager.AlarmClockInfo(triggerAt, showPi);
            alarmManager.setAlarmClock(info, pi);
        } catch (SecurityException se) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi);
            } else {
                alarmManager.setExact(AlarmManager.RTC_WAKEUP, triggerAt, pi);
            }
        }
    }

    public static void cancelAll(Context context) {
        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        JSONArray existing = PillSyncAlarmStorage.loadAlarms(context);
        if (alarmManager != null) {
            for (int i = 0; i < existing.length(); i++) {
                JSONObject alarm = existing.optJSONObject(i);
                if (alarm == null) continue;
                int id = alarm.optInt("id", 0);
                if (id == 0) continue;
                Intent intent = new Intent(context, PillSyncAlarmReceiver.class);
                intent.setAction(PillSyncAlarmReceiver.ACTION_TRIGGER_ALARM);
                PendingIntent pi = PendingIntent.getBroadcast(
                        context,
                        id,
                        intent,
                        PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE
                );
                if (pi != null) {
                    alarmManager.cancel(pi);
                    pi.cancel();
                }
            }
        }
        PillSyncAlarmStorage.clearAlarms(context);
    }

    public static void rescheduleFromStorage(Context context) {
        JSONArray existing = PillSyncAlarmStorage.loadAlarms(context);
        long now = System.currentTimeMillis();
        for (int i = 0; i < existing.length(); i++) {
            JSONObject alarm = existing.optJSONObject(i);
            if (alarm == null) continue;
            long triggerAt = alarm.optLong("triggerAtMillis", 0L);
            if (triggerAt > now) {
                scheduleSingleAlarm(context, alarm);
            }
        }
    }
}
