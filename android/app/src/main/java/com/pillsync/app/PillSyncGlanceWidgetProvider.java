package com.pillsync.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.SystemClock;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONObject;

/**
 * Native Android 2-Second Glance home-screen widget displaying 1 hero number
 * (live Chronometer countdown or daily adherence fraction) and 1 primary Mark Taken action.
 */
public class PillSyncGlanceWidgetProvider extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int appWidgetId : appWidgetIds) {
            updateSingleWidget(context, appWidgetManager, appWidgetId);
        }
    }

    public static void updateAllWidgets(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return;
        ComponentName component = new ComponentName(context, PillSyncGlanceWidgetProvider.class);
        int[] ids = manager.getAppWidgetIds(component);
        if (ids != null && ids.length > 0) {
            for (int id : ids) {
                updateSingleWidget(context, manager, id);
            }
        }
    }

    private static void updateSingleWidget(
            Context context,
            AppWidgetManager appWidgetManager,
            int appWidgetId
    ) {
        JSONObject state = PillSyncAlarmStorage.loadWidgetState(context);
        String metricLabel = state.optString("metricLabel", "TODAY");
        String heroValue = state.optString("heroValue", "0/0");
        String coachLine = state.optString("coachLine", "");
        String subtitle = coachLine.isEmpty() ? state.optString("subtitle", "All doses logged") : coachLine;
        int takenCount = state.optInt("takenCount", 0);
        int totalCount = state.optInt("totalCount", 0);
        int fallbackProgress = totalCount > 0 ? Math.min(100, Math.round((takenCount * 100f) / totalCount)) : 0;
        int progressPercent = state.has("progressPercent") ? state.optInt("progressPercent", fallbackProgress) : fallbackProgress;
        String markTakenLabel = state.optString("markTakenLabel", "Mark Taken");
        String reminderId = state.optString("reminderId", "");
        String dateStr = state.optString("dateStr", "");
        long nextDoseEpochMillis = state.optLong("nextDoseEpochMillis", 0L);
        boolean hasAction = state.optBoolean("hasAction", false) && !reminderId.isEmpty();

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_pillsync_glance);
        views.setTextViewText(R.id.widget_metric_label, metricLabel);
        views.setTextViewText(R.id.widget_subtitle, subtitle);
        views.setTextViewText(R.id.widget_mark_taken_btn, markTakenLabel);
        views.setProgressBar(R.id.widget_ring_progress, 100, Math.max(0, Math.min(100, progressPercent)), false);

        long nowEpoch = System.currentTimeMillis();
        if (nextDoseEpochMillis > nowEpoch && Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            long baseElapsed = SystemClock.elapsedRealtime() + (nextDoseEpochMillis - nowEpoch);
            views.setViewVisibility(R.id.widget_hero_value, View.GONE);
            views.setViewVisibility(R.id.widget_countdown, View.VISIBLE);
            views.setChronometerCountDown(R.id.widget_countdown, true);
            views.setChronometer(R.id.widget_countdown, baseElapsed, null, true);
        } else {
            views.setViewVisibility(R.id.widget_countdown, View.GONE);
            views.setViewVisibility(R.id.widget_hero_value, View.VISIBLE);
            views.setTextViewText(R.id.widget_hero_value, heroValue);
        }

        Intent launchIntent = new Intent(context, MainActivity.class);
        launchIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent launchPi = PendingIntent.getActivity(
                context,
                appWidgetId,
                launchIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widget_root, launchPi);

        if (hasAction) {
            views.setViewVisibility(R.id.widget_mark_taken_btn, View.VISIBLE);
            Intent takenIntent = new Intent(context, PillSyncAlarmReceiver.class);
            takenIntent.setAction(PillSyncAlarmReceiver.ACTION_TAKEN);
            takenIntent.putExtra(PillSyncAlarmService.EXTRA_REMINDER_ID, reminderId);
            takenIntent.putExtra(PillSyncAlarmService.EXTRA_DATE_STR, dateStr);
            PendingIntent takenPi = PendingIntent.getBroadcast(
                    context,
                    ("widget_" + reminderId + "_" + dateStr).hashCode(),
                    takenIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            views.setOnClickPendingIntent(R.id.widget_mark_taken_btn, takenPi);
        } else {
            views.setViewVisibility(R.id.widget_mark_taken_btn, View.GONE);
        }

        appWidgetManager.updateAppWidget(appWidgetId, views);
    }
}
