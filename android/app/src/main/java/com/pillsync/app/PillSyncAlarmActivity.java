package com.pillsync.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.TextView;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.ContextCompat;

public class PillSyncAlarmActivity extends AppCompatActivity {
    private String reminderId;
    private String dateStr;
    private String title;
    private String body;
    private String timeLabel;
    private int snoozeMinutes = 10;

    private final BroadcastReceiver closeReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            finish();
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(
                    WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                            | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
            );
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        setContentView(R.layout.activity_pillsync_alarm);

        bindIntent(getIntent());

        ContextCompat.registerReceiver(
                this,
                closeReceiver,
                new IntentFilter(PillSyncAlarmService.ACTION_CLOSE_ACTIVITY),
                ContextCompat.RECEIVER_NOT_EXPORTED
        );
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        bindIntent(intent);
    }

    private void bindIntent(Intent intent) {
        if (intent == null) return;
        reminderId = intent.getStringExtra(PillSyncAlarmService.EXTRA_REMINDER_ID);
        dateStr = intent.getStringExtra(PillSyncAlarmService.EXTRA_DATE_STR);
        title = intent.getStringExtra(PillSyncAlarmService.EXTRA_TITLE);
        body = intent.getStringExtra(PillSyncAlarmService.EXTRA_BODY);
        timeLabel = intent.getStringExtra(PillSyncAlarmService.EXTRA_TIME_LABEL);
        snoozeMinutes = intent.getIntExtra(PillSyncAlarmService.EXTRA_SNOOZE_MINUTES, 10);

        TextView timeView = findViewById(R.id.alarm_time);
        TextView nameView = findViewById(R.id.alarm_medicine_name);
        TextView detailsView = findViewById(R.id.alarm_dose_details);
        Button btnTaken = findViewById(R.id.btn_alarm_taken);
        Button btnSnooze = findViewById(R.id.btn_alarm_snooze);
        Button btnSkip = findViewById(R.id.btn_alarm_skip);

        timeView.setText(timeLabel != null && !timeLabel.isEmpty() ? timeLabel : "Now");
        nameView.setText(title != null && !title.isEmpty() ? title : "Medication Time");
        detailsView.setText(body != null && !body.isEmpty() ? body : "Time for your scheduled dose");
        btnSnooze.setText("SNOOZE " + snoozeMinutes + "M");

        btnTaken.setOnClickListener(v -> sendAlarmAction(PillSyncAlarmReceiver.ACTION_TAKEN));
        btnSnooze.setOnClickListener(v -> sendAlarmAction(PillSyncAlarmReceiver.ACTION_SNOOZE));
        btnSkip.setOnClickListener(v -> sendAlarmAction(PillSyncAlarmReceiver.ACTION_SKIP));
    }

    private void sendAlarmAction(String action) {
        Intent i = new Intent(this, PillSyncAlarmReceiver.class);
        i.setAction(action);
        i.putExtra(PillSyncAlarmService.EXTRA_REMINDER_ID, reminderId);
        i.putExtra(PillSyncAlarmService.EXTRA_DATE_STR, dateStr);
        i.putExtra(PillSyncAlarmService.EXTRA_TITLE, title);
        i.putExtra(PillSyncAlarmService.EXTRA_BODY, body);
        i.putExtra(PillSyncAlarmService.EXTRA_TIME_LABEL, timeLabel);
        i.putExtra(PillSyncAlarmService.EXTRA_SNOOZE_MINUTES, snoozeMinutes);
        sendBroadcast(i);
        finish();
    }

    @Override
    protected void onDestroy() {
        try {
            unregisterReceiver(closeReceiver);
        } catch (Exception ignored) {
        }
        super.onDestroy();
    }
}
