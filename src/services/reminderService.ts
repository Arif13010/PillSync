/**
 * Real Medication Reminders & Alarm Delivery Service for PillSync.
 * 1. Web Audio API looping alarm + single chime (stops immediately when user acts).
 * 2. Browser Notification API + Service Worker actions (Taken / Snooze 10 min / Skip).
 * 3. Scheduled TimestampTrigger & Periodic Background Sync where supported.
 * 4. Standard RFC 5545 iCalendar (.ics) export (per-medicine & all reminders).
 * 5. Active foreground reminder, snooze, repeat (up to 2x, 10 min apart -> Missed) engine.
 */

import { LocalNotifications } from '@capacitor/local-notifications';
import { isNativeCapacitorApp } from './aiConfig';
import { buildPersistentDoseAlertBody } from '../utils/briefGenerator';
import {
  NativeAlarmItem,
  NativeAlarmPermissions,
  NativeGlanceWidgetState,
  NativePendingAction,
  PillSyncAlarm,
} from './nativeAlarmPlugin';
import { ReminderSettings, StoredMedicine, StoredReminder } from './db';
import {
  GLOSSARY_TERMS,
  toSupportedLang,
} from '../translations/glossary';
import {
  getMedicineFormDef,
  isFoodTimingApplicable,
  isTopicalForm,
  resolveApplicationAreaLabel,
} from '../config/medicineForms';
import {
  buildReminderNotificationPayload,
  getLocalDateStr,
  getLocalTimeStr,
  isInQuietHours,
  isReminderPausedAt,
  isReminderScheduledForDate,
  minutesToHHMM,
  parseHHMMToMinutes,
} from './reminderScheduler';

export type NotificationCapabilityStatus =
  | 'working'
  | 'needs_permission'
  | 'denied'
  | 'not_supported'
  | 'installed_recommended';

const ANDROID_ALARM_CHANNEL_ID = 'pillsync-medication-alarms';
const ANDROID_DOSE_ACTION_TYPE_ID = 'PILLSYNC_DOSE_ACTIONS';

function formatAlarmTimeLabel12h(hhmm: string): string {
  const [hStr, mStr] = (hhmm || '08:00').split(':');
  const h = parseInt(hStr, 10);
  const m = parseInt(mStr, 10);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

export class ReminderService {
  private audioCtx: AudioContext | null = null;
  private checkIntervalId: number | null = null;
  private alarmLoopId: number | null = null;
  private triggeredKeysToday = new Set<string>();
  private lastClearedDateStr = '';
  private nativePermState: 'granted' | 'denied' | 'prompt' = 'prompt';
  private nativeAlarmPerms: NativeAlarmPermissions = {
    notifications: true,
    exactAlarm: true,
    fullScreenIntent: true,
    batteryOptimizationExempt: true,
  };
  private nativeInitialized = false;
  private nativeActionHandler:
    | ((actionId: string, extra: { reminderId?: string; dateStr?: string }) => void)
    | null = null;
  private nativeSyncHandler: (() => void) | null = null;

  private getStableNotificationId(seed: string): number {
    let hash = 0;
    for (let i = 0; i < seed.length; i++) {
      hash = (hash * 31 + seed.charCodeAt(i)) | 0;
    }
    return 1000 + (Math.abs(hash) % 2000000000);
  }

  getNativeAlarmPermissions(): NativeAlarmPermissions {
    return this.nativeAlarmPerms;
  }

  async refreshNativeAlarmPermissions(): Promise<NativeAlarmPermissions> {
    if (!isNativeCapacitorApp()) return this.nativeAlarmPerms;
    try {
      this.nativeAlarmPerms = await PillSyncAlarm.checkAlarmPermissions();
      this.nativePermState = this.nativeAlarmPerms.notifications ? 'granted' : this.nativePermState;
    } catch {
      // ignore on non-native
    }
    return this.nativeAlarmPerms;
  }

  async openFullScreenOrExactAlarmSettings(): Promise<void> {
    if (!isNativeCapacitorApp()) return;
    const perms = await this.refreshNativeAlarmPermissions();
    if (!perms.exactAlarm) {
      await PillSyncAlarm.openExactAlarmSettings();
    } else if (!perms.fullScreenIntent) {
      await PillSyncAlarm.openFullScreenIntentSettings();
    } else if (perms.batteryOptimizationExempt === false) {
      await PillSyncAlarm.openBatteryOptimizationSettings();
    }
  }

  async consumeNativePendingActions(): Promise<NativePendingAction[]> {
    if (!isNativeCapacitorApp()) return [];
    try {
      const res = await PillSyncAlarm.consumePendingActions();
      return Array.isArray(res?.actions) ? res.actions : [];
    } catch {
      return [];
    }
  }

  async syncGlanceWidget(state: NativeGlanceWidgetState): Promise<void> {
    if (!isNativeCapacitorApp()) return;
    try {
      await PillSyncAlarm.updateGlanceWidget(state);
    } catch {
      // ignore if widget plugin unavailable
    }
  }

  async initNativeNotifications(
    onAction?: (actionId: string, extra: { reminderId?: string; dateStr?: string }) => void,
    onPendingSync?: () => void
  ): Promise<NotificationCapabilityStatus> {
    if (onAction) {
      this.nativeActionHandler = onAction;
    }
    if (onPendingSync) {
      this.nativeSyncHandler = onPendingSync;
    }
    if (!isNativeCapacitorApp()) {
      return this.getCapabilityStatus();
    }

    try {
      if (!this.nativeInitialized) {
        this.nativeInitialized = true;
        await LocalNotifications.createChannel({
          id: ANDROID_ALARM_CHANNEL_ID,
          name: 'Medication Alarms',
          description: 'Scheduled medicine dose alarms on your home screen & lock screen',
          importance: 5,
          visibility: 1,
          vibration: true,
          lights: true,
          lightColor: '#0F6E63',
        });

        await LocalNotifications.registerActionTypes({
          types: [
            {
              id: ANDROID_DOSE_ACTION_TYPE_ID,
              actions: [
                { id: 'taken', title: 'Mark Taken' },
                { id: 'snooze', title: 'Snooze 15m' },
                { id: 'skip', title: 'Skip', destructive: true },
              ],
            },
          ],
        });

        await LocalNotifications.addListener('localNotificationActionPerformed', (event) => {
          const extra = (event.notification?.extra || {}) as {
            reminderId?: string;
            dateStr?: string;
          };
          const actionId = event.actionId || 'tap';
          this.stopLoopingAlarm();
          this.nativeActionHandler?.(actionId, extra);
        });

        await PillSyncAlarm.addListener('alarmActionUpdated', () => {
          this.stopLoopingAlarm();
          this.nativeSyncHandler?.();
        });
      }

      const perm = await LocalNotifications.checkPermissions();
      this.nativePermState =
        perm.display === 'granted' ? 'granted' : perm.display === 'denied' ? 'denied' : 'prompt';
      await this.refreshNativeAlarmPermissions();
    } catch (err) {
      console.warn('[ReminderService] Native notification init warning:', err);
    }

    return this.getCapabilityStatus();
  }

  private getAudioContext(): AudioContext {
    if (!this.audioCtx) {
      const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
      this.audioCtx = new AudioContextClass();
    }
    if (this.audioCtx.state === 'suspended') {
      this.audioCtx.resume();
    }
    return this.audioCtx;
  }

  playChime(): void {
    try {
      const ctx = this.getAudioContext();
      const now = ctx.currentTime;

      const osc1 = ctx.createOscillator();
      const gain1 = ctx.createGain();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(880, now);
      gain1.gain.setValueAtTime(0.28, now);
      gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
      osc1.connect(gain1);
      gain1.connect(ctx.destination);
      osc1.start(now);
      osc1.stop(now + 0.55);

      const osc2 = ctx.createOscillator();
      const gain2 = ctx.createGain();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(1320, now + 0.14);
      gain2.gain.setValueAtTime(0.32, now + 0.14);
      gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
      osc2.connect(gain2);
      gain2.connect(ctx.destination);
      osc2.start(now + 0.14);
      osc2.stop(now + 0.85);
    } catch (e) {
      console.warn('Audio playback not permitted yet or failed:', e);
    }
  }

  startLoopingAlarm(soundEnabled = true, vibrationEnabled = true): void {
    this.stopLoopingAlarm();
    if (soundEnabled) {
      this.playChime();
    }
    if (vibrationEnabled && typeof navigator !== 'undefined' && navigator.vibrate) {
      try {
        navigator.vibrate([250, 120, 250]);
      } catch {}
    }

    this.alarmLoopId = window.setInterval(() => {
      if (soundEnabled) {
        this.playChime();
      }
      if (vibrationEnabled && typeof navigator !== 'undefined' && navigator.vibrate) {
        try {
          navigator.vibrate([200, 100, 200]);
        } catch {}
      }
    }, 3000);
  }

  stopLoopingAlarm(): void {
    if (this.alarmLoopId !== null) {
      clearInterval(this.alarmLoopId);
      this.alarmLoopId = null;
    }
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      try {
        navigator.vibrate(0);
      } catch {}
    }
    if (isNativeCapacitorApp()) {
      PillSyncAlarm.stopRinging().catch(() => {});
    }
  }

  getNotificationPermission(): NotificationPermission | 'unsupported' {
    if (isNativeCapacitorApp()) {
      return this.nativePermState === 'granted'
        ? 'granted'
        : this.nativePermState === 'denied'
        ? 'denied'
        : 'default';
    }
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    return Notification.permission;
  }

  isStandaloneInstalled(): boolean {
    if (isNativeCapacitorApp()) return true;
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as any).standalone === true
    );
  }

  getCapabilityStatus(): NotificationCapabilityStatus {
    if (isNativeCapacitorApp()) {
      if (this.nativePermState === 'granted') return 'working';
      if (this.nativePermState === 'denied') return 'denied';
      return 'needs_permission';
    }
    const perm = this.getNotificationPermission();
    if (perm === 'unsupported') return 'not_supported';
    if (perm === 'denied') return 'denied';
    if (perm === 'default') return 'needs_permission';
    if (!this.isStandaloneInstalled()) return 'installed_recommended';
    return 'working';
  }

  async requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
    if (isNativeCapacitorApp()) {
      try {
        await this.initNativeNotifications();
        const res = await LocalNotifications.requestPermissions();
        this.nativePermState =
          res.display === 'granted' ? 'granted' : res.display === 'denied' ? 'denied' : 'prompt';
        if (this.nativePermState === 'granted') {
          try {
            const perms = await this.refreshNativeAlarmPermissions();
            if (!perms.exactAlarm) {
              await PillSyncAlarm.openExactAlarmSettings();
            } else if (!perms.fullScreenIntent) {
              await PillSyncAlarm.openFullScreenIntentSettings();
            }
          } catch {
            // Exact alarm / full-screen intent settings helper
          }
          return 'granted';
        }
        return 'denied';
      } catch {
        return 'denied';
      }
    }
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    try {
      return await Notification.requestPermission();
    } catch {
      return Notification.permission;
    }
  }

  async showServiceWorkerOrBrowserNotification(
    title: string,
    body: string,
    meta?: {
      reminderId?: string;
      userId?: string;
      dateStr?: string;
      tag?: string;
      vibrate?: boolean;
    }
  ): Promise<void> {
    if (isNativeCapacitorApp()) {
      try {
        await this.initNativeNotifications();
        if (this.nativePermState !== 'granted') {
          const perm = await this.requestNotificationPermission();
          if (perm !== 'granted') return;
        }
        const notifId = this.getStableNotificationId(
          meta?.tag || `instant-${meta?.reminderId || Date.now()}`
        );
        await LocalNotifications.schedule({
          notifications: [
            {
              id: notifId,
              title,
              body,
              largeBody: body,
              schedule: { at: new Date(Date.now() + 250), allowWhileIdle: true },
              channelId: ANDROID_ALARM_CHANNEL_ID,
              actionTypeId: meta?.reminderId ? ANDROID_DOSE_ACTION_TYPE_ID : undefined,
              smallIcon: 'ic_stat_pillsync',
              iconColor: '#0F6E63',
              foreground: true,
              isExactNotification: true,
              extra: {
                reminderId: meta?.reminderId,
                userId: meta?.userId,
                dateStr: meta?.dateStr || getLocalDateStr(),
              },
            },
          ],
        });
      } catch (err) {
        console.warn('[ReminderService] Native instant notification failed:', err);
      }
      return;
    }

    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;

    const payload = {
      type: 'SCHEDULE_MEDICINE_NOTIFICATION',
      title,
      body,
      tag: meta?.tag || `pillsync-rem-${meta?.reminderId || 'test'}`,
      reminderId: meta?.reminderId,
      userId: meta?.userId,
      dateStr: meta?.dateStr || getLocalDateStr(),
      vibrate: meta?.vibrate !== false,
    };

    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg && reg.showNotification) {
          await reg.showNotification(title, {
            body,
            tag: payload.tag,
            icon: '/icons/icon-192.png',
            badge: '/icons/icon-192.png',
            requireInteraction: true,
            actions: meta?.reminderId
              ? [
                  { action: 'taken', title: 'Mark Taken' },
                  { action: 'snooze', title: 'Snooze 15m' },
                  { action: 'skip', title: 'Skip' },
                ]
              : undefined,
            data: payload,
          } as NotificationOptions);
          return;
        }
      }
    } catch (err) {
      console.warn('SW showNotification fallback to Notification():', err);
    }

    try {
      new Notification(title, {
        body,
        icon: '/icons/icon-192.png',
        badge: '/icons/icon-192.png',
        tag: payload.tag,
      });
    } catch (err) {
      console.warn('Notification display failed:', err);
    }
  }

  async sendTestReminder(langCode = 'en', soundEnabled = true, vibrationEnabled = true): Promise<void> {
    const lang = toSupportedLang(langCode);
    const takeWord = GLOSSARY_TERMS.take[lang];
    const body =
      lang === 'en'
        ? 'Your full-screen medication alarm is active! PillSync will wake and ring on time.'
        : `PillSync (${takeWord}) — Full-screen medication alarm active.`;

    if (isNativeCapacitorApp()) {
      await this.initNativeNotifications();
      if (this.nativePermState !== 'granted') {
        const perm = await this.requestNotificationPermission();
        if (perm !== 'granted') return;
      }
      await PillSyncAlarm.testAlarm({
        title: 'PillSync Test Alarm',
        body,
        timeLabel: formatAlarmTimeLabel12h(getLocalTimeStr(new Date())),
        soundEnabled,
        vibrationEnabled,
        snoozeMinutes: 10,
      });
      return;
    }

    if (soundEnabled) this.playChime();
    if (vibrationEnabled && typeof navigator !== 'undefined' && navigator.vibrate) {
      try {
        navigator.vibrate([200, 100, 200]);
      } catch {}
    }

    await this.showServiceWorkerOrBrowserNotification('PillSync Test Reminder', body, {
      tag: `pillsync-test-${Date.now()}`,
      vibrate: vibrationEnabled,
    });
  }

  /**
   * Pushes rebuilt schedule to native Android AlarmManager.setAlarmClock (via PillSyncAlarm plugin)
   * on mobile, or to the Service Worker on web, so full-screen ringing alarms fire on the lock & home screen
   * even when the app is closed.
   */
  async syncNotificationScheduleToSW(
    reminders: StoredReminder[],
    medicines: StoredMedicine[],
    settings: ReminderSettings,
    resolveLanguageFn: (rxId?: string, profId?: string) => string
  ): Promise<void> {
    if (isNativeCapacitorApp()) {
      try {
        await this.initNativeNotifications();
        // Cancel any legacy LocalNotifications so alarms don't double-fire
        try {
          const pending = await LocalNotifications.getPending();
          if (pending.notifications.length > 0) {
            await LocalNotifications.cancel({
              notifications: pending.notifications.map((n) => ({ id: n.id })),
            });
          }
        } catch {
          // ignore
        }

        if (!settings.masterEnabled || this.nativePermState !== 'granted') {
          await PillSyncAlarm.cancelAllAlarms();
          return;
        }

        const now = new Date();
        const alarms: NativeAlarmItem[] = [];

        // Schedule native AlarmClock alarms for the next 7 days (max 60 slots)
        for (let dayOffset = 0; dayOffset < 7 && alarms.length < 60; dayOffset++) {
          const targetDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset);
          const dateStr = getLocalDateStr(targetDay);
          const [y, m, d] = dateStr.split('-').map((n) => parseInt(n, 10));

          for (const r of reminders) {
            if (alarms.length >= 60) break;
            if (!isReminderScheduledForDate(r, dateStr)) continue;
            if (r.takenDates?.[dateStr] || r.skippedDates?.[dateStr] || r.missedDates?.[dateStr]) {
              continue;
            }
            if (isReminderPausedAt(r, settings, now)) continue;
            if (
              settings.quietHoursEnabled &&
              !r.isImportant &&
              isInQuietHours(r.doseTime, settings.quietHoursStart, settings.quietHoursEnd)
            ) {
              continue;
            }

            const med = medicines.find((x) => x.id === r.medicineId);
            const langCode = resolveLanguageFn(r.prescriptionId, r.profileId);
            const payload = buildReminderNotificationPayload(
              r,
              med,
              langCode,
              settings.hideMedicineNamesInNotifications,
              dateStr
            );
            const timeLabel12h = formatAlarmTimeLabel12h(r.doseTime);
            const richBody =
              !settings.hideMedicineNamesInNotifications &&
              med &&
              typeof med.remainingPills === 'number'
                ? buildPersistentDoseAlertBody({
                    doseTimeLabel: timeLabel12h,
                    medicineName: r.medicineName,
                    strength: med.strength,
                    foodTiming: r.foodTiming,
                    remainingPills: med.remainingPills,
                    langCode,
                  })
                : payload.body;
            const alarmTitle = settings.hideMedicineNamesInNotifications
              ? 'Time for your medicine'
              : r.medicineName;
            const alarmSound = r.soundEnabled ?? settings.soundEnabled;
            const snoozeMins = settings.snoozeDefaultMinutes || 15;

            // Handle active snooze on today's reminder
            if (dayOffset === 0 && r.snoozedUntil) {
              const snoozeDate = new Date(r.snoozedUntil);
              if (snoozeDate.getTime() > now.getTime()) {
                alarms.push({
                  id: this.getStableNotificationId(`${r.id}|${dateStr}|snooze`),
                  triggerAtMillis: snoozeDate.getTime(),
                  reminderId: r.id,
                  dateStr,
                  title: alarmTitle,
                  body: richBody,
                  timeLabel: formatAlarmTimeLabel12h(getLocalTimeStr(snoozeDate)),
                  soundEnabled: alarmSound,
                  vibrationEnabled: settings.vibrationEnabled,
                  snoozeMinutes: snoozeMins,
                });
              }
            }

            const triggerMins = parseHHMMToMinutes(r.doseTime) - (r.remindBeforeMinutes || 0);
            const wrappedH = Math.floor((((triggerMins % 1440) + 1440) % 1440) / 60);
            const wrappedM = (((triggerMins % 1440) + 1440) % 1440) % 60;
            const fireDate = new Date(y, m - 1, d, wrappedH, wrappedM, 0, 0);
            if (fireDate.getTime() <= now.getTime()) continue;

            alarms.push({
              id: this.getStableNotificationId(`${r.id}|${dateStr}`),
              triggerAtMillis: fireDate.getTime(),
              reminderId: r.id,
              dateStr,
              title: alarmTitle,
              body: richBody,
              timeLabel: timeLabel12h,
              soundEnabled: alarmSound,
              vibrationEnabled: settings.vibrationEnabled,
              snoozeMinutes: snoozeMins,
            });
          }
        }

        await PillSyncAlarm.scheduleAlarms({ alarms });
      } catch (err) {
        console.warn('[ReminderService] Native alarm schedule sync warning:', err);
      }
      return;
    }

    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;

    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg) return;

      // Register periodic background sync if browser supports it
      if ('periodicSync' in reg) {
        try {
          await (reg as any).periodicSync.register('pillsync-reminder-check', {
            minInterval: 15 * 60 * 1000,
          });
        } catch {
          // Safe ignore when permission or platform doesn't grant periodic-background-sync
        }
      }

      if (!settings.masterEnabled || Notification.permission !== 'granted') {
        reg.active?.postMessage({ type: 'REBUILD_NOTIFICATION_SCHEDULE', items: [] });
        return;
      }

      const now = new Date();
      const todayStr = getLocalDateStr(now);
      const tomorrowStr = getLocalDateStr(new Date(now.getTime() + 86400000));
      const items: any[] = [];

      for (const dateStr of [todayStr, tomorrowStr]) {
        const [y, m, d] = dateStr.split('-').map((n) => parseInt(n, 10));
        for (const r of reminders) {
          if (!isReminderScheduledForDate(r, dateStr)) continue;
          if (r.takenDates?.[dateStr] || r.skippedDates?.[dateStr]) continue;
          if (isReminderPausedAt(r, settings, now)) continue;

          if (
            settings.quietHoursEnabled &&
            !r.isImportant &&
            isInQuietHours(r.doseTime, settings.quietHoursStart, settings.quietHoursEnd)
          ) {
            continue;
          }

          const triggerMins = parseHHMMToMinutes(r.doseTime) - (r.remindBeforeMinutes || 0);
          const wrappedH = Math.floor((((triggerMins % 1440) + 1440) % 1440) / 60);
          const wrappedM = (((triggerMins % 1440) + 1440) % 1440) % 60;
          const fireDate = new Date(y, m - 1, d, wrappedH, wrappedM, 0, 0);
          if (fireDate.getTime() <= now.getTime()) continue;

          const med = medicines.find((x) => x.id === r.medicineId);
          const langCode = resolveLanguageFn(r.prescriptionId, r.profileId);
          const payload = buildReminderNotificationPayload(
            r,
            med,
            langCode,
            settings.hideMedicineNamesInNotifications,
            dateStr
          );

          items.push({
            title: payload.title,
            body: payload.body,
            tag: `pillsync-rem-${r.id}-${dateStr}`,
            timestamp: fireDate.getTime(),
            reminderId: r.id,
            userId: r.userId,
            dateStr,
            vibrate: settings.vibrationEnabled,
          });
        }
      }

      reg.active?.postMessage({
        type: 'REBUILD_NOTIFICATION_SCHEDULE',
        items,
      });
    } catch (err) {
      console.warn('[ReminderService] SW sync warning:', err);
    }
  }

  generateIcsCalendar(reminders: StoredReminder[], calendarTitle = 'PillSync Medication Schedule'): string {
    const lines: string[] = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//PillSync//Prescription Schedule//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      `X-WR-CALNAME:${calendarTitle}`,
      `X-WR-TIMEZONE:${reminders[0]?.timezone || 'Asia/Kolkata'}`,
    ];

    const fallbackToday = getLocalDateStr();

    for (const r of reminders) {
      if (!r.isActive || r.scheduleKind === 'as_needed') continue;
      const startDateClean = (r.startDate || fallbackToday).replace(/-/g, '');
      const [hours, minutes] = (r.doseTime || '08:00').split(':');
      const timeClean = `${(hours || '08').padStart(2, '0')}${(minutes || '00').padStart(2, '0')}00`;
      const uid = `pillsync_${r.id}_${startDateClean}@pillsync.app`;
      const tzid = r.timezone || 'Asia/Kolkata';

      let repeatCount = 14;
      if (r.startDate && r.courseEndDate && !r.ongoing) {
        const [sy, sm, sd] = r.startDate.split('-').map((n) => parseInt(n, 10));
        const [ey, em, ed] = r.courseEndDate.split('-').map((n) => parseInt(n, 10));
        if (sy && ey) {
          repeatCount = Math.max(
            1,
            Math.round((Date.UTC(ey, em - 1, ed) - Date.UTC(sy, sm - 1, sd)) / 86400000) + 1
          );
        }
      }

      const isTopical = isTopicalForm(r.medicineForm);
      const formDef = getMedicineFormDef(r.medicineForm);
      const verb = formDef?.verb || 'Take';
      const areaEn = resolveApplicationAreaLabel(r.applicationArea || 'affected_area', 'en');
      const hasFoodTiming =
        isFoodTimingApplicable(r.medicineForm) &&
        r.foodTiming &&
        r.foodTiming !== 'unspecified' &&
        r.foodTiming !== 'not_food_related';

      const summaryLine = `${verb} ${r.medicineName}`;
      const alarmDescLine = isTopical
        ? `Time to apply ${r.medicineName} on ${areaEn}.`
        : `Reminder: ${verb} ${r.medicineName}`;
      const eventDescLine = isTopical
        ? `Time to apply ${r.medicineName} on ${areaEn}. Always confirm with your doctor or pharmacist.`
        : `PillSync Dose Reminder: ${r.medicineName}${
            hasFoodTiming ? ` (${r.foodTiming})` : ''
          }. Always confirm with your doctor or pharmacist.`;

      lines.push(
        'BEGIN:VEVENT',
        `UID:${uid}`,
        `DTSTAMP:${startDateClean}T000000Z`,
        `DTSTART;TZID=${tzid}:${startDateClean}T${timeClean}`,
        `SUMMARY:${summaryLine}`,
        `DESCRIPTION:${eventDescLine}`,
        `RRULE:FREQ=DAILY;COUNT=${repeatCount}`,
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        `DESCRIPTION:${alarmDescLine}`,
        `TRIGGER:-PT${r.remindBeforeMinutes || 0}M`,
        'END:VALARM',
        'END:VEVENT'
      );
    }

    lines.push('END:VCALENDAR');
    return lines.join('\r\n');
  }

  downloadIcsFile(reminders: StoredReminder[], filename = 'PillSync_Medication_Schedule.ics', title?: string): void {
    const icsContent = this.generateIcsCalendar(reminders, title);
    const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  /**
   * Starts foreground interval checking for due doses, snoozed doses, and repeat alerts
   * (up to settings.repeatMaxCount repeats, settings.repeatIntervalMinutes apart, then Missing).
   */
  startActiveReminderEngine(params: {
    getReminders: () => StoredReminder[];
    getMedicines: () => StoredMedicine[];
    getSettings: () => ReminderSettings;
    getLanguageForReminder: (reminder: StoredReminder) => string;
    onTriggerAlarm: (reminder: StoredReminder, isRepeat: boolean) => void;
    onAutoMarkMissed: (reminder: StoredReminder, dateStr: string) => void;
  }): void {
    if (this.checkIntervalId) clearInterval(this.checkIntervalId);

    const runTick = () => {
      const settings = params.getSettings();
      if (!settings.masterEnabled) return;

      const now = new Date();
      const todayStr = getLocalDateStr(now);
      const currentTimeStr = getLocalTimeStr(now);
      const nowMins = now.getHours() * 60 + now.getMinutes();

      if (this.lastClearedDateStr !== todayStr) {
        this.triggeredKeysToday.clear();
        this.lastClearedDateStr = todayStr;
      }

      const reminders = params.getReminders();
      const medicines = params.getMedicines();

      for (const r of reminders) {
        if (!isReminderScheduledForDate(r, todayStr)) continue;
        if (r.takenDates?.[todayStr] || r.skippedDates?.[todayStr] || r.missedDates?.[todayStr]) {
          continue;
        }
        if (isReminderPausedAt(r, settings, now)) continue;

        if (
          settings.quietHoursEnabled &&
          !r.isImportant &&
          isInQuietHours(r.doseTime, settings.quietHoursStart, settings.quietHoursEnd)
        ) {
          continue;
        }

        const med = medicines.find((m) => m.id === r.medicineId);
        const langCode = params.getLanguageForReminder(r);

        // 1. Check active Snooze expiry first
        if (r.snoozedUntil && now.toISOString() >= r.snoozedUntil) {
          const snoozeKey = `${r.id}|${todayStr}|snooze|${r.snoozedUntil}`;
          if (!this.triggeredKeysToday.has(snoozeKey)) {
            this.triggeredKeysToday.add(snoozeKey);
            const payload = buildReminderNotificationPayload(
              r,
              med,
              langCode,
              settings.hideMedicineNamesInNotifications,
              todayStr
            );
            this.startLoopingAlarm(
              r.soundEnabled ?? settings.soundEnabled,
              settings.vibrationEnabled
            );
            this.showServiceWorkerOrBrowserNotification(payload.title, payload.body, {
              reminderId: r.id,
              userId: r.userId,
              dateStr: todayStr,
              tag: `pillsync-rem-${r.id}-${todayStr}`,
              vibrate: settings.vibrationEnabled,
            });
            params.onTriggerAlarm(r, true);
          }
          continue;
        }

        // 2. Check primary trigger & repeat triggers
        const baseMins = parseHHMMToMinutes(r.doseTime) - (r.remindBeforeMinutes || 0);
        const repeatGap = Math.max(1, settings.repeatIntervalMinutes || 10);
        const maxRepeats = Math.max(0, settings.repeatMaxCount ?? 2);

        // Past all repeats -> mark Missed (never Taken!)
        const finalCutoffMins = baseMins + (maxRepeats + 1) * repeatGap;
        if (nowMins >= finalCutoffMins) {
          const missedKey = `${r.id}|${todayStr}|missed`;
          if (!this.triggeredKeysToday.has(missedKey)) {
            this.triggeredKeysToday.add(missedKey);
            params.onAutoMarkMissed(r, todayStr);
          }
          continue;
        }

        for (let attempt = 0; attempt <= maxRepeats; attempt++) {
          const checkHHMM = minutesToHHMM(baseMins + attempt * repeatGap);
          if (checkHHMM === currentTimeStr) {
            const trigKey = `${r.id}|${todayStr}|att_${attempt}`;
            if (!this.triggeredKeysToday.has(trigKey)) {
              this.triggeredKeysToday.add(trigKey);
              const payload = buildReminderNotificationPayload(
                r,
                med,
                langCode,
                settings.hideMedicineNamesInNotifications
              );
              this.startLoopingAlarm(
                r.soundEnabled ?? settings.soundEnabled,
                settings.vibrationEnabled
              );
              this.showServiceWorkerOrBrowserNotification(payload.title, payload.body, {
                reminderId: r.id,
                userId: r.userId,
                dateStr: todayStr,
                tag: `pillsync-rem-${r.id}-${todayStr}`,
                vibrate: settings.vibrationEnabled,
              });
              params.onTriggerAlarm(r, attempt > 0);
            }
            break;
          }
        }
      }
    };

    runTick();
    this.checkIntervalId = window.setInterval(runTick, 20000);
  }

  stopActiveReminderEngine(): void {
    if (this.checkIntervalId) {
      clearInterval(this.checkIntervalId);
      this.checkIntervalId = null;
    }
    this.stopLoopingAlarm();
  }
}

export const reminderService = new ReminderService();
