package com.pillsync.app;

import android.app.AlarmManager;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.lang.ref.WeakReference;
import org.json.JSONArray;
import org.json.JSONObject;

@CapacitorPlugin(name = "PillSyncAlarm")
public class PillSyncAlarmPlugin extends Plugin {
    private static WeakReference<PillSyncAlarmPlugin> activeInstance = new WeakReference<>(null);

    @Override
    public void load() {
        super.load();
        activeInstance = new WeakReference<>(this);
    }

    public static void notifyWebViewPendingActions() {
        PillSyncAlarmPlugin instance = activeInstance.get();
        if (instance != null) {
            instance.notifyListeners("alarmActionUpdated", new JSObject());
        }
    }

    @PluginMethod
    public void scheduleAlarms(PluginCall call) {
        JSArray alarms = call.getArray("alarms");
        if (alarms == null) {
            alarms = new JSArray();
        }
        PillSyncAlarmScheduler.scheduleAlarmList(getContext(), alarms);
        call.resolve();
    }

    @PluginMethod
    public void cancelAllAlarms(PluginCall call) {
        PillSyncAlarmScheduler.cancelAll(getContext());
        call.resolve();
    }

    @PluginMethod
    public void stopRinging(PluginCall call) {
        getContext().stopService(new Intent(getContext(), PillSyncAlarmService.class));
        call.resolve();
    }

    @PluginMethod
    public void testAlarm(PluginCall call) {
        try {
            JSONObject alarm = new JSONObject();
            alarm.put("id", 94999);
            alarm.put("triggerAtMillis", System.currentTimeMillis() + 1500L);
            alarm.put("reminderId", "test");
            alarm.put("dateStr", "");
            alarm.put("title", call.getString("title", "PillSync Test Alarm"));
            alarm.put("body", call.getString("body", "Full-screen medication alarm is active!"));
            alarm.put("timeLabel", call.getString("timeLabel", "Now"));
            alarm.put("soundEnabled", call.getBoolean("soundEnabled", true));
            alarm.put("vibrationEnabled", call.getBoolean("vibrationEnabled", true));
            alarm.put("snoozeMinutes", call.getInt("snoozeMinutes", 15));
            PillSyncAlarmScheduler.scheduleSingleAlarm(getContext(), alarm);
            call.resolve();
        } catch (Exception e) {
            call.reject("Failed to schedule test alarm: " + e.getMessage());
        }
    }

    @PluginMethod
    public void consumePendingActions(PluginCall call) {
        JSONArray arr = PillSyncAlarmStorage.consumePendingActions(getContext());
        JSObject ret = new JSObject();
        ret.put("actions", arr);
        call.resolve(ret);
    }

    @PluginMethod
    public void checkAlarmPermissions(PluginCall call) {
        Context ctx = getContext();
        boolean notifEnabled = NotificationManagerCompat.from(ctx).areNotificationsEnabled();

        boolean exactAlarm = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
            exactAlarm = am != null && am.canScheduleExactAlarms();
        }

        boolean fullScreen = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            fullScreen = nm != null && nm.canUseFullScreenIntent();
        }

        boolean batteryExempt = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
            batteryExempt = pm == null || pm.isIgnoringBatteryOptimizations(ctx.getPackageName());
        }

        JSObject ret = new JSObject();
        ret.put("notifications", notifEnabled);
        ret.put("exactAlarm", exactAlarm);
        ret.put("fullScreenIntent", fullScreen);
        ret.put("batteryOptimizationExempt", batteryExempt);
        call.resolve(ret);
    }

    @PluginMethod
    public void openFullScreenIntentSettings(PluginCall call) {
        try {
            Intent intent;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                intent = new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT);
                intent.setData(Uri.parse("package:" + getContext().getPackageName()));
            } else {
                intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                intent.putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName());
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
        } catch (Exception ignored) {
        }
        call.resolve();
    }

    @PluginMethod
    public void openBatteryOptimizationSettings(PluginCall call) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                intent.setData(Uri.parse("package:" + getContext().getPackageName()));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
            }
        } catch (Exception e) {
            try {
                Intent fallback = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(fallback);
            } catch (Exception ignored) {
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void updateGlanceWidget(PluginCall call) {
        try {
            JSONObject state = new JSONObject();
            state.put("metricLabel", call.getString("metricLabel", "TODAY"));
            state.put("heroValue", call.getString("heroValue", "0/0"));
            state.put("subtitle", call.getString("subtitle", "All doses synced"));
            state.put("markTakenLabel", call.getString("markTakenLabel", "Mark Taken"));
            state.put("todayLabel", call.getString("todayLabel", "TODAY"));
            state.put("allSyncedLabel", call.getString("allSyncedLabel", "All doses synced"));
            state.put("reminderId", call.getString("reminderId", ""));
            state.put("dateStr", call.getString("dateStr", ""));
            state.put("takenCount", call.getInt("takenCount", 0));
            state.put("totalCount", call.getInt("totalCount", 0));
            Double epochDouble = call.getDouble("nextDoseEpochMillis", 0.0);
            state.put("nextDoseEpochMillis", epochDouble != null ? epochDouble.longValue() : 0L);
            state.put("hasAction", call.getBoolean("hasAction", false));
            PillSyncAlarmStorage.saveWidgetState(getContext(), state);
            PillSyncGlanceWidgetProvider.updateAllWidgets(getContext());
            call.resolve();
        } catch (Exception e) {
            call.reject("Failed to update glance widget: " + e.getMessage());
        }
    }

    @PluginMethod
    public void openExactAlarmSettings(PluginCall call) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                Intent intent = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM);
                intent.setData(Uri.parse("package:" + getContext().getPackageName()));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
            }
        } catch (Exception ignored) {
        }
        call.resolve();
    }
}
