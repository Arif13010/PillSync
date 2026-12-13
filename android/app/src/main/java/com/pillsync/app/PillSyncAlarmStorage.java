package com.pillsync.app;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONObject;

public class PillSyncAlarmStorage {
    private static final String PREFS_NAME = "pillsync_native_alarms";
    private static final String KEY_ALARMS = "scheduled_alarms";
    private static final String KEY_PENDING_ACTIONS = "pending_actions";
    private static final String KEY_WIDGET_STATE = "glance_widget_state";

    public static void saveAlarms(Context context, JSONArray alarms) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().putString(KEY_ALARMS, alarms.toString()).apply();
    }

    public static JSONArray loadAlarms(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String raw = prefs.getString(KEY_ALARMS, "[]");
        try {
            return new JSONArray(raw);
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    public static void clearAlarms(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().remove(KEY_ALARMS).apply();
    }

    public static synchronized void recordPendingAction(
            Context context,
            String reminderId,
            String dateStr,
            String action,
            String snoozedUntilIso
    ) {
        if (reminderId == null || reminderId.isEmpty() || "test".equals(reminderId)) return;
        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            JSONArray arr = new JSONArray(prefs.getString(KEY_PENDING_ACTIONS, "[]"));
            JSONObject item = new JSONObject();
            item.put("reminderId", reminderId);
            item.put("dateStr", dateStr != null ? dateStr : "");
            item.put("action", action);
            if (snoozedUntilIso != null) {
                item.put("snoozedUntil", snoozedUntilIso);
            }
            arr.put(item);
            prefs.edit().putString(KEY_PENDING_ACTIONS, arr.toString()).apply();
        } catch (Exception ignored) {
        }
    }

    public static synchronized JSONArray consumePendingActions(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String raw = prefs.getString(KEY_PENDING_ACTIONS, "[]");
        prefs.edit().remove(KEY_PENDING_ACTIONS).apply();
        try {
            return new JSONArray(raw);
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    public static synchronized void saveWidgetState(Context context, JSONObject state) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().putString(KEY_WIDGET_STATE, state.toString()).apply();
    }

    public static synchronized JSONObject loadWidgetState(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String raw = prefs.getString(KEY_WIDGET_STATE, "{}");
        try {
            return new JSONObject(raw);
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    public static synchronized void markWidgetReminderTaken(Context context, String reminderId) {
        if (reminderId == null || reminderId.isEmpty()) return;
        try {
            JSONObject state = loadWidgetState(context);
            if (reminderId.equals(state.optString("reminderId", ""))) {
                int taken = state.optInt("takenCount", 0);
                int total = state.optInt("totalCount", 0);
                int nextTaken = total > 0 ? Math.min(total, taken + 1) : taken + 1;
                state.put("takenCount", nextTaken);
                state.put("metricLabel", state.optString("todayLabel", "TODAY"));
                state.put("heroValue", nextTaken + "/" + total);
                state.put("subtitle", state.optString("allSyncedLabel", "All doses synced"));
                state.put("hasAction", false);
                state.put("nextDoseEpochMillis", 0L);
                state.put("reminderId", "");
                saveWidgetState(context, state);
            }
        } catch (Exception ignored) {
        }
    }
}
