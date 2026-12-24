import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export interface NativeAlarmItem {
  id: number;
  triggerAtMillis: number;
  reminderId: string;
  dateStr: string;
  title: string;
  body: string;
  timeLabel: string;
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  snoozeMinutes: number;
}

export interface NativePendingAction {
  reminderId: string;
  dateStr: string;
  action: 'taken' | 'snooze' | 'skip';
  snoozedUntil?: string;
}

export interface NativeAlarmPermissions {
  notifications: boolean;
  exactAlarm: boolean;
  fullScreenIntent: boolean;
  batteryOptimizationExempt?: boolean;
}

export interface NativeGlanceWidgetState {
  metricLabel: string;
  heroValue: string;
  subtitle: string;
  coachLine?: string;
  progressPercent?: number;
  markTakenLabel: string;
  todayLabel: string;
  allSyncedLabel: string;
  reminderId: string;
  dateStr: string;
  takenCount: number;
  totalCount: number;
  nextDoseEpochMillis?: number;
  hasAction: boolean;
}

export interface PillSyncAlarmPluginInterface {
  scheduleAlarms(options: { alarms: NativeAlarmItem[] }): Promise<void>;
  cancelAllAlarms(): Promise<void>;
  stopRinging(): Promise<void>;
  testAlarm(options: {
    title: string;
    body: string;
    timeLabel: string;
    soundEnabled: boolean;
    vibrationEnabled: boolean;
    snoozeMinutes?: number;
  }): Promise<void>;
  consumePendingActions(): Promise<{ actions: NativePendingAction[] }>;
  checkAlarmPermissions(): Promise<NativeAlarmPermissions>;
  openFullScreenIntentSettings(): Promise<void>;
  openExactAlarmSettings(): Promise<void>;
  openBatteryOptimizationSettings(): Promise<void>;
  updateGlanceWidget(state: NativeGlanceWidgetState): Promise<void>;
  addListener(
    eventName: 'alarmActionUpdated',
    listenerFunc: () => void
  ): Promise<PluginListenerHandle>;
}

export const PillSyncAlarm = registerPlugin<PillSyncAlarmPluginInterface>('PillSyncAlarm');
