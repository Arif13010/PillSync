package com.pillsync.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import androidx.core.content.ContextCompat;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;
import org.json.JSONObject;

public class PillSyncAlarmReceiver extends BroadcastReceiver {
    public static final String ACTION_TRIGGER_ALARM = "com.pillsync.app.TRIGGER_ALARM";
    public static final String ACTION_TAKEN = "com.pillsync.app.ALARM_TAKEN";
    public static final String ACTION_SNOOZE = "com.pillsync.app.ALARM_SNOOZE";
    public static final String ACTION_SKIP = "com.pillsync.app.ALARM_SKIP";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || intent.getAction() == null) return;
        String action = intent.getAction();

        if (Intent.ACTION_BOOT_COMPLETED.equals(action)
                || Intent.ACTION_TIME_CHANGED.equals(action)
                || Intent.ACTION_TIMEZONE_CHANGED.equals(action)) {
            PillSyncAlarmScheduler.rescheduleFromStorage(context);
            return;
        }

        if (ACTION_TRIGGER_ALARM.equals(action)) {
            Intent svc = new Intent(context, PillSyncAlarmService.class);
            svc.putExtras(intent);
            ContextCompat.startForegroundService(context, svc);
            return;
        }

        String reminderId = intent.getStringExtra(PillSyncAlarmService.EXTRA_REMINDER_ID);
        String dateStr = intent.getStringExtra(PillSyncAlarmService.EXTRA_DATE_STR);
        int snoozeMinutes = intent.getIntExtra(PillSyncAlarmService.EXTRA_SNOOZE_MINUTES, 15);

        if (ACTION_TAKEN.equals(action)) {
            PillSyncAlarmStorage.recordPendingAction(context, reminderId, dateStr, "taken", null);
            PillSyncAlarmStorage.markWidgetReminderTaken(context, reminderId);
            PillSyncGlanceWidgetProvider.updateAllWidgets(context);
            PillSyncAlarmPlugin.notifyWebViewPendingActions();
            context.stopService(new Intent(context, PillSyncAlarmService.class));
        } else if (ACTION_SKIP.equals(action)) {
            PillSyncAlarmStorage.recordPendingAction(context, reminderId, dateStr, "skip", null);
            PillSyncAlarmPlugin.notifyWebViewPendingActions();
            context.stopService(new Intent(context, PillSyncAlarmService.class));
        } else if (ACTION_SNOOZE.equals(action)) {
            long snoozeAtMillis = System.currentTimeMillis() + (snoozeMinutes * 60_000L);
            SimpleDateFormat iso = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
            iso.setTimeZone(TimeZone.getTimeZone("UTC"));
            String snoozeIso = iso.format(new Date(snoozeAtMillis));

            PillSyncAlarmStorage.recordPendingAction(context, reminderId, dateStr, "snooze", snoozeIso);
            PillSyncAlarmPlugin.notifyWebViewPendingActions();

            try {
                JSONObject snoozeAlarm = new JSONObject();
                snoozeAlarm.put("id", (int) (System.currentTimeMillis() & 0x7fffffff));
                snoozeAlarm.put("triggerAtMillis", snoozeAtMillis);
                snoozeAlarm.put("reminderId", reminderId != null ? reminderId : "");
                snoozeAlarm.put("dateStr", dateStr != null ? dateStr : "");
                snoozeAlarm.put("title", intent.getStringExtra(PillSyncAlarmService.EXTRA_TITLE));
                snoozeAlarm.put("body", intent.getStringExtra(PillSyncAlarmService.EXTRA_BODY));
                snoozeAlarm.put("timeLabel", "Snoozed " + snoozeMinutes + "m");
                snoozeAlarm.put("soundEnabled", intent.getBooleanExtra(PillSyncAlarmService.EXTRA_SOUND_ENABLED, true));
                snoozeAlarm.put("vibrationEnabled", intent.getBooleanExtra(PillSyncAlarmService.EXTRA_VIBRATION_ENABLED, true));
                snoozeAlarm.put("snoozeMinutes", snoozeMinutes);
                PillSyncAlarmScheduler.scheduleSingleAlarm(context, snoozeAlarm);
            } catch (Exception ignored) {
            }

            context.stopService(new Intent(context, PillSyncAlarmService.class));
        }
    }
}
