package com.pillsync.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;

public class PillSyncAlarmService extends Service {
    public static final String CHANNEL_ID = "pillsync_full_alarm_channel_v1";
    public static final int NOTIFICATION_ID = 94001;

    public static final String EXTRA_ALARM_ID = "alarmId";
    public static final String EXTRA_REMINDER_ID = "reminderId";
    public static final String EXTRA_DATE_STR = "dateStr";
    public static final String EXTRA_TITLE = "title";
    public static final String EXTRA_BODY = "body";
    public static final String EXTRA_TIME_LABEL = "timeLabel";
    public static final String EXTRA_SOUND_ENABLED = "soundEnabled";
    public static final String EXTRA_VIBRATION_ENABLED = "vibrationEnabled";
    public static final String EXTRA_SNOOZE_MINUTES = "snoozeMinutes";

    public static final String ACTION_CLOSE_ACTIVITY = "com.pillsync.app.CLOSE_ALARM_ACTIVITY";

    private MediaPlayer mediaPlayer;
    private Vibrator vibrator;
    private final Handler autoStopHandler = new Handler(Looper.getMainLooper());
    private final Runnable autoStopRunnable = this::stopSelf;

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) {
            stopSelf();
            return START_NOT_STICKY;
        }

        int alarmId = intent.getIntExtra(EXTRA_ALARM_ID, NOTIFICATION_ID);
        String reminderId = intent.getStringExtra(EXTRA_REMINDER_ID);
        String dateStr = intent.getStringExtra(EXTRA_DATE_STR);
        String title = intent.getStringExtra(EXTRA_TITLE);
        String body = intent.getStringExtra(EXTRA_BODY);
        String timeLabel = intent.getStringExtra(EXTRA_TIME_LABEL);
        boolean soundEnabled = intent.getBooleanExtra(EXTRA_SOUND_ENABLED, true);
        boolean vibrationEnabled = intent.getBooleanExtra(EXTRA_VIBRATION_ENABLED, true);
        int snoozeMinutes = intent.getIntExtra(EXTRA_SNOOZE_MINUTES, 10);

        if (title == null || title.isEmpty()) title = "PillSync Medication";
        if (body == null || body.isEmpty()) body = "Time to take your medicine";

        ensureAlarmChannel();

        Intent fullScreenIntent = new Intent(this, PillSyncAlarmActivity.class);
        fullScreenIntent.setFlags(
                Intent.FLAG_ACTIVITY_NEW_TASK
                        | Intent.FLAG_ACTIVITY_CLEAR_TOP
                        | Intent.FLAG_ACTIVITY_SINGLE_TOP
        );
        fullScreenIntent.putExtra(EXTRA_ALARM_ID, alarmId);
        fullScreenIntent.putExtra(EXTRA_REMINDER_ID, reminderId);
        fullScreenIntent.putExtra(EXTRA_DATE_STR, dateStr);
        fullScreenIntent.putExtra(EXTRA_TITLE, title);
        fullScreenIntent.putExtra(EXTRA_BODY, body);
        fullScreenIntent.putExtra(EXTRA_TIME_LABEL, timeLabel);
        fullScreenIntent.putExtra(EXTRA_SNOOZE_MINUTES, snoozeMinutes);

        PendingIntent fullScreenPi = PendingIntent.getActivity(
                this,
                alarmId + 100,
                fullScreenIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        PendingIntent takenPi = createActionPendingIntent(
                PillSyncAlarmReceiver.ACTION_TAKEN, alarmId, reminderId, dateStr, title, body, timeLabel, snoozeMinutes, 201
        );
        PendingIntent snoozePi = createActionPendingIntent(
                PillSyncAlarmReceiver.ACTION_SNOOZE, alarmId, reminderId, dateStr, title, body, timeLabel, snoozeMinutes, 202
        );
        PendingIntent skipPi = createActionPendingIntent(
                PillSyncAlarmReceiver.ACTION_SKIP, alarmId, reminderId, dateStr, title, body, timeLabel, snoozeMinutes, 203
        );

        String displayTitle = (timeLabel != null && !timeLabel.isEmpty())
                ? title + " • " + timeLabel
                : title;

        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_pillsync)
                .setColor(0xFF1E88E5)
                .setContentTitle(displayTitle)
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setOngoing(true)
                .setAutoCancel(false)
                .setContentIntent(fullScreenPi)
                .setFullScreenIntent(fullScreenPi, true)
                .addAction(0, "Taken", takenPi)
                .addAction(0, "Snooze " + snoozeMinutes + "m", snoozePi)
                .addAction(0, "Skip", skipPi);

        Notification notification = builder.build();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }

        // Attempt direct launch when allowed (fullScreenIntent handles lock-screen & restricted devices)
        try {
            startActivity(fullScreenIntent);
        } catch (Exception ignored) {
        }

        startAlarmAudioAndVibration(soundEnabled, vibrationEnabled);

        autoStopHandler.removeCallbacks(autoStopRunnable);
        autoStopHandler.postDelayed(autoStopRunnable, 90_000L);

        return START_NOT_STICKY;
    }

    private PendingIntent createActionPendingIntent(
            String action,
            int alarmId,
            String reminderId,
            String dateStr,
            String title,
            String body,
            String timeLabel,
            int snoozeMinutes,
            int reqOffset
    ) {
        Intent i = new Intent(this, PillSyncAlarmReceiver.class);
        i.setAction(action);
        i.putExtra(EXTRA_ALARM_ID, alarmId);
        i.putExtra(EXTRA_REMINDER_ID, reminderId);
        i.putExtra(EXTRA_DATE_STR, dateStr);
        i.putExtra(EXTRA_TITLE, title);
        i.putExtra(EXTRA_BODY, body);
        i.putExtra(EXTRA_TIME_LABEL, timeLabel);
        i.putExtra(EXTRA_SNOOZE_MINUTES, snoozeMinutes);
        return PendingIntent.getBroadcast(
                this,
                alarmId + reqOffset,
                i,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private void ensureAlarmChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            NotificationChannel existing = nm.getNotificationChannel(CHANNEL_ID);
            if (existing == null) {
                NotificationChannel ch = new NotificationChannel(
                        CHANNEL_ID,
                        "PillSync Full-Screen Alarms",
                        NotificationManager.IMPORTANCE_HIGH
                );
                ch.setDescription("Ringing full-screen medication alarms on home and lock screen");
                ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
                ch.setBypassDnd(true);
                ch.enableLights(true);
                ch.setLightColor(0xFF1E88E5);
                // Audio & vibration are played directly by MediaPlayer on USAGE_ALARM stream
                ch.setSound(null, null);
                ch.enableVibration(false);
                nm.createNotificationChannel(ch);
            }
        }
    }

    private void startAlarmAudioAndVibration(boolean soundEnabled, boolean vibrationEnabled) {
        stopAlarmAudioAndVibration();

        if (soundEnabled) {
            try {
                Uri alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
                if (alarmUri == null) {
                    alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
                }
                if (alarmUri == null) {
                    alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
                }
                if (alarmUri != null) {
                    mediaPlayer = new MediaPlayer();
                    mediaPlayer.setAudioAttributes(
                            new AudioAttributes.Builder()
                                    .setUsage(AudioAttributes.USAGE_ALARM)
                                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                                    .build()
                    );
                    mediaPlayer.setDataSource(this, alarmUri);
                    mediaPlayer.setLooping(true);
                    mediaPlayer.prepare();
                    mediaPlayer.start();
                }
            } catch (Exception ignored) {
            }
        }

        if (vibrationEnabled) {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    VibratorManager vm = (VibratorManager) getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                    if (vm != null) vibrator = vm.getDefaultVibrator();
                } else {
                    vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
                }
                if (vibrator != null && vibrator.hasVibrator()) {
                    long[] pattern = new long[]{0, 500, 350, 500, 700};
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        vibrator.vibrate(VibrationEffect.createWaveform(pattern, 0));
                    } else {
                        vibrator.vibrate(pattern, 0);
                    }
                }
            } catch (Exception ignored) {
            }
        }
    }

    private void stopAlarmAudioAndVibration() {
        if (mediaPlayer != null) {
            try {
                if (mediaPlayer.isPlaying()) mediaPlayer.stop();
                mediaPlayer.release();
            } catch (Exception ignored) {
            }
            mediaPlayer = null;
        }
        if (vibrator != null) {
            try {
                vibrator.cancel();
            } catch (Exception ignored) {
            }
            vibrator = null;
        }
    }

    @Override
    public void onDestroy() {
        autoStopHandler.removeCallbacks(autoStopRunnable);
        stopAlarmAudioAndVibration();
        sendBroadcast(new Intent(ACTION_CLOSE_ACTIVITY).setPackage(getPackageName()));
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
