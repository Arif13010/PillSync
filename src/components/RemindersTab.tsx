import React, { useState, useRef } from 'react';
import {
  AlarmClock,
  AlertCircle,
  Bell,
  BellOff,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Coffee,
  Download,
  FileText,
  Moon,
  MoreHorizontal,
  PauseCircle,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Settings,
  Shield,
  SkipForward,
  SlidersHorizontal,
  Smartphone,
  Star,
  Sun,
  Sunrise,
  Sunset,
  Trash2,
  Undo2,
  User,
  Utensils,
  Vibrate,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  MealTimesConfig,
  PatientProfile,
  ReminderSettings,
  StoredMedicine,
  StoredPrescription,
  StoredReminder,
} from '../services/db';
import { MealAnchorsSheet } from './MealAnchorsSheet';
import {
  CompletedCourseAlert,
  ReminderDisplayStatus,
  TimeBucket,
  getLocalDateStr,
  getNextDateStrip,
  getReminderStatusForDate,
  getTimeBucketForHHMM,
  isInQuietHours,
  isReminderPausedAt,
  isReminderScheduledForDate,
} from '../services/reminderScheduler';
import { NotificationCapabilityStatus, reminderService } from '../services/reminderService';
import { isNativeCapacitorApp } from '../services/aiConfig';
import type { NativeAlarmPermissions } from '../services/nativeAlarmPlugin';
import { isFoodTimingApplicable, isTopicalForm } from '../config/medicineForms';
import { translationService } from '../services/translationService';
import { getOfflineTransliteratedName } from '../services/sentenceBuilder';

export interface UndoBannerState {
  id: string;
  message: string;
  expiresAt: number;
  onUndo: () => Promise<void>;
}

interface RemindersTabProps {
  reminders: StoredReminder[];
  medicines: StoredMedicine[];
  prescriptions: StoredPrescription[];
  profiles: PatientProfile[];
  settings: ReminderSettings;
  capabilityStatus: NotificationCapabilityStatus;
  nativeAlarmPerms?: NativeAlarmPermissions;
  onOpenAlarmSettings?: () => void;
  onExportAdherenceReport?: () => void;
  completedCourses: CompletedCourseAlert[];
  undoBanner: UndoBannerState | null;
  resolveLanguageForPrescription: (rxId?: string, profId?: string) => string;
  onUpdateSettings: (partial: Partial<ReminderSettings>) => Promise<void>;
  onOpenPermissionPrompt: () => void;
  onSendTestReminder: () => void;
  onOpenInstallModal: () => void;
  onOpenNewReminderForm: (dateStr: string) => void;
  onOpenEditReminderForm: (r: StoredReminder, dateStr: string) => void;
  onMarkTaken: (r: StoredReminder, dateStr: string, actualTime?: string) => Promise<void>;
  onSkipOneDose: (r: StoredReminder, dateStr: string) => Promise<void>;
  onSkipMedicineToday: (medicineId: string, medicineName: string, dateStr: string) => Promise<void>;
  onSnooze: (r: StoredReminder, dateStr: string, minutes: number) => Promise<void>;
  onDeleteOrDisableReminder: (r: StoredReminder) => Promise<void>;
  onPauseAll: () => void;
  onPauseMedicine: (medicineId: string, medicineName: string) => void;
  onResumeAll: () => Promise<void>;
  onResumeMedicine: (medicineId: string) => Promise<void>;
  onResetMedicineToRx: (medicineId: string) => Promise<void>;
  onResetAllReminders: (deleteCustomToo: boolean) => Promise<void>;
  onExtendCourse: (med: StoredMedicine) => void;
  onDismissCourseEnd: (med: StoredMedicine) => Promise<void>;
  onLogSosDose: (med: StoredMedicine) => Promise<void>;
  onDismissUndo: () => void;
  onOpenSettings?: () => void;
  onSaveMealTimes?: (nextMealTimes: MealTimesConfig) => Promise<void>;
  medicalDisclaimer: string;
}

const BUCKET_META: Record<
  TimeBucket,
  { label: string; icon: React.ReactNode; pillBg: string }
> = {
  morning: {
    label: 'Morning',
    icon: <Sunrise className="w-3.5 h-3.5 text-amber-500" />,
    pillBg: 'bg-amber-50 text-amber-800',
  },
  afternoon: {
    label: 'Afternoon',
    icon: <Sun className="w-3.5 h-3.5 text-orange-500" />,
    pillBg: 'bg-orange-50 text-orange-800',
  },
  evening: {
    label: 'Evening',
    icon: <Sunset className="w-3.5 h-3.5 text-indigo-500" />,
    pillBg: 'bg-indigo-50 text-indigo-800',
  },
  night: {
    label: 'Night',
    icon: <Moon className="w-3.5 h-3.5 text-slate-700" />,
    pillBg: 'bg-slate-100 text-slate-800',
  },
};

const STATUS_BADGE: Record<
  ReminderDisplayStatus,
  { label: string; cls: string }
> = {
  upcoming: { label: 'Upcoming', cls: 'bg-blue-50 text-blue-700 border-blue-200/80' },
  due_now: { label: 'Due now', cls: 'bg-amber-100 text-amber-900 border-amber-300 animate-pulse' },
  taken: { label: 'Taken', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  skipped: { label: 'Skipped', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
  snoozed: { label: 'Snoozed', cls: 'bg-purple-100 text-purple-800 border-purple-200' },
  missed: { label: 'Missed', cls: 'bg-red-100 text-red-700 border-red-200' },
  paused: { label: 'Paused', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
};

function formatTime12h(hhmm: string): string {
  const [hStr, mStr] = (hhmm || '08:00').split(':');
  const h = parseInt(hStr, 10);
  const m = parseInt(mStr, 10);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

export const RemindersTab: React.FC<RemindersTabProps> = ({
  reminders,
  medicines,
  profiles,
  settings,
  capabilityStatus,
  nativeAlarmPerms,
  onOpenAlarmSettings,
  onExportAdherenceReport,
  completedCourses,
  undoBanner,
  resolveLanguageForPrescription,
  onUpdateSettings,
  onOpenPermissionPrompt,
  onSendTestReminder,
  onOpenInstallModal,
  onOpenNewReminderForm,
  onOpenEditReminderForm,
  onMarkTaken,
  onSkipOneDose,
  onSkipMedicineToday,
  onSnooze,
  onDeleteOrDisableReminder,
  onPauseAll,
  onPauseMedicine,
  onResumeAll,
  onResumeMedicine,
  onResetMedicineToRx,
  onResetAllReminders,
  onExtendCourse,
  onDismissCourseEnd,
  onLogSosDose,
  onDismissUndo,
  onOpenSettings,
  onSaveMealTimes,
  medicalDisclaimer,
}) => {
  const isNative = isNativeCapacitorApp();
  const dateStrip = getNextDateStrip();
  const [selectedDate, setSelectedDate] = useState(dateStrip[0].dateStr);
  const [showPreferences, setShowPreferences] = useState(false);
  const [showMealAnchorsSheet, setShowMealAnchorsSheet] = useState(false);
  const [showQuietEditor, setShowQuietEditor] = useState(false);
  const [snoozePickerId, setSnoozePickerId] = useState<string | null>(null);
  const [skipMenuId, setSkipMenuId] = useState<string | null>(null);
  const [moreMenuId, setMoreMenuId] = useState<string | null>(null);
  const [diffTimeReminderId, setDiffTimeReminderId] = useState<string | null>(null);
  const [diffTimeVal, setDiffTimeVal] = useState('08:30');
  const [resetMedConfirm, setResetMedConfirm] = useState<StoredMedicine | null>(null);
  const [showGlobalResetModal, setShowGlobalResetModal] = useState(false);
  const [deleteCustomToo, setDeleteCustomToo] = useState(false);
  const [sosLoggedMedId, setSosLoggedMedId] = useState<string | null>(null);

  const touchStartXRef = useRef<Record<string, number>>({});

  const now = new Date();
  const todayStr = getLocalDateStr(now);
  const isGloballyPaused =
    Boolean(settings.pausedUntil) &&
    ((/^\d{4}-\d{2}-\d{2}$/.test(settings.pausedUntil || '') && todayStr < (settings.pausedUntil || '')) ||
      (!/^\d{4}-\d{2}-\d{2}$/.test(settings.pausedUntil || '') && now.toISOString() < (settings.pausedUntil || '')));

  const isAlarmHealthy =
    capabilityStatus === 'working' || (isNative && capabilityStatus === 'installed_recommended');

  const statusText = (() => {
    switch (capabilityStatus) {
      case 'working':
        return isNative ? 'Home & Lock Screen Alarms On' : 'Alarms Active';
      case 'installed_recommended':
        return isNative ? 'Home & Lock Screen Alarms On' : 'Install app for reliable alarms';
      case 'not_supported':
        return 'Not supported';
      case 'denied':
        return 'Notifications Blocked';
      case 'needs_permission':
      default:
        return 'Allow Home Screen Alarms';
    }
  })();

  const dayReminders = reminders
    .filter((r) => isReminderScheduledForDate(r, selectedDate))
    .sort((a, b) => a.doseTime.localeCompare(b.doseTime));

  const grouped: Record<TimeBucket, StoredReminder[]> = {
    morning: [],
    afternoon: [],
    evening: [],
    night: [],
  };
  for (const r of dayReminders) {
    grouped[getTimeBucketForHHMM(r.doseTime)].push(r);
  }

  const takenCount = dayReminders.filter(
    (r) => getReminderStatusForDate(r, selectedDate, settings, now) === 'taken'
  ).length;

  const sosMedicines = medicines.filter((m) => m.confirmed && m.asNeeded);

  const buildResetPreviewText = (med: StoredMedicine): string => {
    const autoCount = reminders.filter(
      (r) => r.medicineId === med.id && r.source !== 'custom'
    ).length;
    const offOrEditedCount = reminders.filter(
      (r) => r.medicineId === med.id && (!r.isActive || r.source === 'custom')
    ).length;
    return `This will restore ${med.name} reminders to match your prescription (${med.frequency || 'prescribed schedule'}) and your meal times, replacing ${autoCount + offOrEditedCount} existing reminder rule(s) for this medicine.`;
  };

  const formatPauseLabel = (pausedUntil?: string | null): string => {
    if (!pausedUntil) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(pausedUntil)) return pausedUntil;
    try {
      return new Date(pausedUntil).toLocaleString([], {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return pausedUntil;
    }
  };

  return (
    <div className="flex-1 flex flex-col bg-[#F7F8F6] overflow-y-auto">
      {/* Clean Single-Job Header (zero right-edge overflow at 360px) */}
      <div className="px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-2 bg-[#F7F8F6] space-y-2 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="ps-screen-title text-[#111817] truncate">Reminders</h2>
            <p className="text-[13px] text-[#5A6B68] font-medium tabular-nums mt-1">
              {dayReminders.length > 0
                ? `${takenCount} of ${dayReminders.length} doses completed`
                : 'Daily dose alarms'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onSaveMealTimes && (
              <button
                type="button"
                onClick={() => setShowMealAnchorsSheet(true)}
                aria-label="Meal times"
                title="Meal & Sleep Times"
                className="h-10 px-3 rounded-[16px] bg-[#FFFFFF] border border-[#E4E8E5] text-[#0F6E63] hover:border-[#0F6E63] text-[13px] font-semibold inline-flex items-center gap-1 transition-colors"
              >
                <Clock className="w-4 h-4" strokeWidth={1.75} />
                <span>Meals</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onOpenNewReminderForm(selectedDate)}
              aria-label="Set a new reminder"
              className="h-10 px-4 bg-[#0F6E63] hover:bg-[#0B5A51] text-white rounded-[16px] text-[14px] font-semibold inline-flex items-center gap-1 transition-colors"
            >
              <Plus className="w-4 h-4" strokeWidth={1.75} />
              <span>New</span>
            </button>

            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                aria-label="Settings"
                title="Settings"
                className="w-10 h-10 rounded-[16px] bg-[#FFFFFF] border border-[#E4E8E5] hover:border-[#0F6E63] text-[#5A6B68] hover:text-[#0F6E63] flex items-center justify-center transition-colors shrink-0"
              >
                <Settings className="w-5 h-5" strokeWidth={1.75} />
              </button>
            )}
          </div>
        </div>

        {(onExportAdherenceReport || reminders.some((r) => r.isActive)) && (
          <div className="flex items-center gap-2">
            {onExportAdherenceReport && (
              <button
                type="button"
                onClick={onExportAdherenceReport}
                disabled={reminders.length === 0}
                aria-label="Export 30-day adherence report"
                className="h-8 px-3 rounded-[9999px] bg-[#FFFFFF] border border-[#E4E8E5] text-[#5A6B68] hover:text-[#0F6E63] hover:border-[#0F6E63] text-[12px] font-semibold inline-flex items-center gap-1 disabled:opacity-50"
              >
                <FileText className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Report</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => reminderService.downloadIcsFile(reminders)}
              disabled={reminders.filter((r) => r.isActive).length === 0}
              aria-label="Export reminders to calendar (.ics)"
              className="h-8 px-3 rounded-[9999px] bg-[#FFFFFF] border border-[#E4E8E5] text-[#5A6B68] hover:text-[#0F6E63] hover:border-[#0F6E63] text-[12px] font-semibold inline-flex items-center gap-1 disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Calendar .ics</span>
            </button>
          </div>
        )}
      </div>

      <div className="p-4 space-y-3.5 flex-1">
        {/* 10-second Undo Toast */}
        {undoBanner && (
          <div className="p-3 bg-slate-900 text-white rounded-2xl shadow-lg flex items-center justify-between gap-2 text-xs">
            <span className="font-medium leading-snug">{undoBanner.message}</span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={undoBanner.onUndo}
                className="px-3 py-1.5 bg-[#0F6E63] hover:bg-emerald-600 text-white rounded-xl font-bold flex items-center gap-1"
              >
                <Undo2 className="w-3.5 h-3.5" />
                <span>Undo</span>
              </button>
              <button
                type="button"
                onClick={onDismissUndo}
                className="px-2 py-1 text-slate-400 hover:text-white text-[11px]"
              >
                ✕
              </button>
            </div>
          </div>
        )}

        {/* Global Paused Banner */}
        {isGloballyPaused && (
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl flex items-center justify-between gap-2 text-xs text-amber-900">
            <div className="flex items-center gap-2">
              <PauseCircle className="w-4 h-4 text-amber-600 shrink-0" />
              <span className="font-bold">
                Alarms paused until {formatPauseLabel(settings.pausedUntil)}
              </span>
            </div>
            <button
              type="button"
              onClick={onResumeAll}
              className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-bold text-[11px] flex items-center gap-1"
            >
              <Play className="w-3 h-3" />
              <span>Resume</span>
            </button>
          </div>
        )}

        {/* Compact Alarm Status & Collapsible Preferences Bar (zero truncation) */}
        <div className="bg-[#FFFFFF] border border-[#E4E8E5] rounded-[16px] overflow-hidden">
          <div className="p-4 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2 min-w-0">
                <div
                  className={`w-9 h-9 rounded-[16px] flex items-center justify-center shrink-0 ${
                    isAlarmHealthy
                      ? 'bg-[#DCFCE7] text-[#15803D]'
                      : 'bg-[#FEF3C7] text-[#B45309]'
                  }`}
                >
                  {isAlarmHealthy ? (
                    <Bell className="w-5 h-5" strokeWidth={1.75} />
                  ) : (
                    <BellOff className="w-5 h-5" strokeWidth={1.75} />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-[14px] font-semibold text-[#111817] leading-snug">
                    {statusText}
                  </div>
                  <div className="text-[12px] text-[#5A6B68] leading-snug mt-1">
                    {settings.masterEnabled
                      ? `${settings.soundEnabled ? 'Sound' : 'Silent'} · ${
                          settings.vibrationEnabled ? 'Vibrate' : 'No vibrate'
                        } · Snooze ${settings.snoozeDefaultMinutes}m`
                      : 'All medication alarms turned off'}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowPreferences((v) => !v)}
                aria-label="Toggle alarm preferences"
                className={`h-9 px-2 rounded-[16px] border text-[12px] font-semibold flex items-center gap-1 shrink-0 transition-colors ${
                  showPreferences
                    ? 'bg-[#111817] text-white border-[#111817]'
                    : 'bg-[#F7F8F6] text-[#5A6B68] border-[#E4E8E5]'
                }`}
              >
                <SlidersHorizontal className="w-4 h-4" strokeWidth={1.75} />
                {showPreferences ? <ChevronUp className="w-3.5 h-3.5" strokeWidth={1.75} /> : <ChevronDown className="w-3.5 h-3.5" strokeWidth={1.75} />}
              </button>
            </div>

            {!isAlarmHealthy ? (
              <button
                type="button"
                onClick={onOpenPermissionPrompt}
                className="w-full h-10 bg-[#0F6E63] hover:bg-[#0B5A51] text-white rounded-[16px] text-[14px] font-semibold transition-colors"
              >
                Allow Alarms
              </button>
            ) : (
              <button
                type="button"
                onClick={onSendTestReminder}
                className="h-9 px-4 bg-[#E7F3F1] hover:bg-[#D7ECE9] text-[#0F6E63] rounded-[16px] text-[13px] font-semibold transition-colors"
              >
                Send Test Alarm
              </button>
            )}
          </div>

          {isNative &&
            isAlarmHealthy &&
            reminders.some((r) => r.isActive) &&
            nativeAlarmPerms &&
            (!nativeAlarmPerms.fullScreenIntent || !nativeAlarmPerms.exactAlarm) && (
              <div className="px-4 pb-4">
                <div className="p-4 bg-[#FEF3C7] border border-[#B45309]/25 rounded-[16px] space-y-2">
                  <div className="text-[13px] text-[#111817] leading-snug break-words">
                    <strong className="block text-[#B45309]">Allow Lock-Screen Alarm</strong>
                    <span>Enable so scheduled alarms wake &amp; ring over your screen.</span>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenAlarmSettings}
                    className="w-full h-10 px-4 bg-[#B45309] hover:bg-[#92400E] text-white rounded-[16px] text-[13px] font-semibold"
                  >
                    Keep Alarms Loud
                  </button>
                </div>
              </div>
            )}

          {!isNative && !isAlarmHealthy && (
            <div className="px-3.5 pb-3.5 flex items-center gap-2">
              <button
                type="button"
                onClick={onOpenInstallModal}
                className="w-full h-9 px-3 bg-[#E7F3F1] hover:bg-[#D7EBED] text-[#0F6E63] border border-[#C6E0E3] rounded-2xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>Install to Home Screen for Reliable Alarms</span>
              </button>
            </div>
          )}

          {showPreferences && (
            <div className="px-3.5 pb-3.5 pt-3 border-t border-[#E4E8E5] space-y-2.5 bg-[#F7F8F6]/60">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <AlarmClock className="w-4 h-4 text-[#0F6E63]" />
                  <span className="text-xs font-bold text-[#111817]">All Medication Alarms</span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.masterEnabled}
                  aria-label="Master reminders on or off"
                  onClick={() => onUpdateSettings({ masterEnabled: !settings.masterEnabled })}
                  className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center ${
                    settings.masterEnabled ? 'bg-[#15803D] justify-end' : 'bg-[#C9C5B9] justify-start'
                  }`}
                >
                  <span className="w-5 h-5 rounded-full bg-white shadow-xs" />
                </button>
              </div>

              <div className="grid grid-cols-4 gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ soundEnabled: !settings.soundEnabled })}
                  className={`min-h-[42px] rounded-xl border font-bold flex flex-col items-center justify-center gap-0.5 ${
                    settings.soundEnabled
                      ? 'bg-[#E7F3F1] border-[#B5D6DA] text-[#0F6E63]'
                      : 'bg-white border-[#E4E8E5] text-[#5A6B68]'
                  }`}
                >
                  {settings.soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                  <span>Sound</span>
                </button>

                <button
                  type="button"
                  onClick={() => onUpdateSettings({ vibrationEnabled: !settings.vibrationEnabled })}
                  className={`min-h-[42px] rounded-xl border font-bold flex flex-col items-center justify-center gap-0.5 ${
                    settings.vibrationEnabled
                      ? 'bg-[#E7F3F1] border-[#B5D6DA] text-[#0F6E63]'
                      : 'bg-white border-[#E4E8E5] text-[#5A6B68]'
                  }`}
                >
                  <Vibrate className="w-3.5 h-3.5" />
                  <span>Vibrate</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const next =
                      settings.snoozeDefaultMinutes === 5
                        ? 10
                        : settings.snoozeDefaultMinutes === 10
                        ? 15
                        : 5;
                    onUpdateSettings({ snoozeDefaultMinutes: next });
                  }}
                  className="min-h-[42px] rounded-xl border bg-[#E7F3F1] border-[#B5D6DA] text-[#0F6E63] font-bold flex flex-col items-center justify-center gap-0.5"
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>Snooze {settings.snoozeDefaultMinutes}m</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onUpdateSettings({ quietHoursEnabled: !settings.quietHoursEnabled });
                    setShowQuietEditor(!settings.quietHoursEnabled);
                  }}
                  className={`min-h-[42px] rounded-xl border font-bold flex flex-col items-center justify-center gap-0.5 ${
                    settings.quietHoursEnabled
                      ? 'bg-[#E7F3F1] border-[#B5D6DA] text-[#0F6E63]'
                      : 'bg-white border-[#E4E8E5] text-[#5A6B68]'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5" />
                  <span>Quiet hrs</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      hideMedicineNamesInNotifications: !settings.hideMedicineNamesInNotifications,
                    })
                  }
                  className={`px-2.5 py-1.5 rounded-xl text-[10px] font-bold border flex items-center gap-1 ${
                    settings.hideMedicineNamesInNotifications
                      ? 'bg-slate-800 text-white border-slate-800'
                      : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  <Shield className="w-3 h-3" />
                  <span>Hide names on lock screen</span>
                </button>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onPauseAll}
                    className="px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-xl text-[10px] font-bold flex items-center gap-1"
                  >
                    <PauseCircle className="w-3 h-3" />
                    <span>Pause all</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setDeleteCustomToo(false);
                      setShowGlobalResetModal(true);
                    }}
                    className="px-2.5 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-[10px] font-bold flex items-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset all</span>
                  </button>
                </div>
              </div>

              {(settings.quietHoursEnabled || showQuietEditor) && (
                <div className="p-2.5 bg-indigo-50/70 border border-indigo-200 rounded-xl flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-bold text-indigo-900">Quiet hours:</span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="time"
                      value={settings.quietHoursStart}
                      onChange={(e) => onUpdateSettings({ quietHoursStart: e.target.value })}
                      className="h-8 px-2 border border-indigo-200 rounded-lg bg-white text-xs"
                    />
                    <span>to</span>
                    <input
                      type="time"
                      value={settings.quietHoursEnd}
                      onChange={(e) => onUpdateSettings({ quietHoursEnd: e.target.value })}
                      className="h-8 px-2 border border-indigo-200 rounded-lg bg-white text-xs"
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Course-End Doctor Visit Alerts */}
        {completedCourses.map((alertItem) => (
          <div
            key={alertItem.medicine.id}
            className="p-3.5 bg-amber-50 border border-amber-200 rounded-2xl space-y-2 text-xs"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <div className="font-bold text-amber-950">{alertItem.medicine.name}</div>
                <p className="text-amber-900 leading-relaxed">{alertItem.message}</p>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => onExtendCourse(alertItem.medicine)}
                className="flex-1 h-9 bg-[#0F6E63] hover:bg-blue-700 text-white rounded-xl font-bold text-[11px]"
              >
                Doctor extended my course
              </button>
              <button
                type="button"
                onClick={() => onDismissCourseEnd(alertItem.medicine)}
                className="px-3 h-9 bg-white border border-amber-300 text-amber-900 rounded-xl font-semibold text-[11px]"
              >
                Dismiss
              </button>
            </div>
          </div>
        ))}

        {/* Sleek Date Strip */}
        <div
          className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none"
          role="tablist"
          aria-label="Choose schedule date"
        >
          {dateStrip.map((d) => {
            const active = selectedDate === d.dateStr;
            const hasItems = reminders.some((r) => isReminderScheduledForDate(r, d.dateStr));
            return (
              <button
                key={d.dateStr}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedDate(d.dateStr)}
                className={`min-w-[64px] px-3 py-2.5 rounded-2xl border text-center shrink-0 transition-colors flex flex-col items-center ${
                  active
                    ? 'bg-[#0F6E63] text-white border-[#0F6E63]'
                    : 'bg-white text-[#111817] border-[#E4E8E5] hover:border-[#C9C5B9]'
                }`}
              >
                <div className={`text-[10px] font-bold uppercase ${active ? 'text-[#CBE4EA]' : 'text-[#5A6B68]'}`}>
                  {d.label === 'TOMORROW' ? 'TMR' : d.label}
                </div>
                <div className="text-sm font-extrabold mt-0.5 tabular-nums">{d.dayNum}</div>
                <div
                  className={`w-1.5 h-1.5 rounded-full mt-1 ${
                    hasItems ? (active ? 'bg-white' : 'bg-[#15803D]') : 'bg-transparent'
                  }`}
                />
              </button>
            );
          })}
        </div>

        {/* Empty State or Grouped Reminders */}
        {reminders.length === 0 && sosMedicines.length === 0 ? (
          <div className="space-y-4">
            <div className="p-6 bg-white border border-[#E4E8E5] rounded-[16px] text-center space-y-3.5">
              <div className="w-14 h-14 bg-[#E7F3F1] text-[#0F6E63] rounded-2xl flex items-center justify-center mx-auto">
                <AlarmClock className="w-7 h-7" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-[#111817]">No reminders scheduled</h3>
                <p className="text-xs text-[#5A6B68] max-w-xs mx-auto leading-relaxed mt-1">
                  Scan a prescription to sync alarms to your meals automatically, or tap below to set one.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenNewReminderForm(selectedDate)}
                className="px-5 h-11 bg-[#0F6E63] hover:bg-[#0B5A51] text-white rounded-full text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors"
              >
                <Plus className="w-4 h-4" strokeWidth={1.75} />
                <span>Set a new reminder</span>
              </button>
            </div>

            {onSaveMealTimes && (
              <button
                type="button"
                onClick={() => setShowMealAnchorsSheet(true)}
                className="w-full p-4 bg-[#FFFFFF] border border-[#E4E8E5] hover:border-[#0F6E63] rounded-[16px] flex items-center justify-between gap-4 text-left transition-colors"
              >
                <div className="min-w-0">
                  <div className="ps-metric-label text-[#5A6B68]">SCHEDULE ANCHORS</div>
                  <div className="text-[15px] font-semibold text-[#111817] mt-1">
                    Edit meal &amp; sleep times
                  </div>
                </div>
                <Clock className="w-5 h-5 text-[#0F6E63] shrink-0" strokeWidth={1.75} />
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {(['morning', 'afternoon', 'evening', 'night'] as TimeBucket[]).map((bucket) => {
              const items = grouped[bucket];
              if (items.length === 0) return null;

              return (
                <div key={bucket} className="space-y-2.5">
                  <div className="flex items-center gap-2 px-1">
                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold ${BUCKET_META[bucket].pillBg}`}>
                      {BUCKET_META[bucket].icon}
                      <span>{BUCKET_META[bucket].label}</span>
                    </span>
                    <span className="text-[11px] text-slate-400 font-semibold">
                      {items.length} {items.length === 1 ? 'dose' : 'doses'}
                    </span>
                  </div>

                  {items.map((r) => {
                    const med = medicines.find((m) => m.id === r.medicineId);
                    const profile = profiles.find((p) => p.id === r.profileId);
                    const showProfileBadge =
                      profile &&
                      profile.relation !== 'Self' &&
                      profile.name.toLowerCase() !== 'me';
                    const rLang = resolveLanguageForPrescription(r.prescriptionId, r.profileId);
                    const displayMedName =
                      rLang !== 'en'
                        ? `${r.medicineName} / ${getOfflineTransliteratedName(r.medicineName, rLang)}`
                        : r.medicineName;
                    const rawSentence = med
                      ? translationService.getInstantMedicineSentence(med, rLang)
                      : r.doseSentence || r.label || '';
                    const cleanSentence =
                      rawSentence.trim().toLowerCase() === r.medicineName.trim().toLowerCase()
                        ? ''
                        : rawSentence.trim();
                    const extraLabel =
                      r.label &&
                      r.label.trim().toLowerCase() !== r.medicineName.trim().toLowerCase() &&
                      r.label.trim().toLowerCase() !== cleanSentence.toLowerCase()
                        ? r.label.trim()
                        : '';
                    const subtitleLine = [cleanSentence, extraLabel].filter(Boolean).join(' • ');

                    const status = getReminderStatusForDate(r, selectedDate, settings, now);
                    const badge = STATUS_BADGE[status];
                    const showFoodIcon =
                      isFoodTimingApplicable(med?.form || r.medicineForm) &&
                      r.foodTiming &&
                      r.foodTiming !== 'unspecified' &&
                      r.foodTiming !== 'anytime';
                    const isEmptyStomach = (r.foodTiming || '').toLowerCase().includes('empty');
                    const topical = isTopicalForm(med?.form || r.medicineForm);
                    const quietSuppressed =
                      settings.quietHoursEnabled &&
                      !r.isImportant &&
                      isInQuietHours(r.doseTime, settings.quietHoursStart, settings.quietHoursEnd);
                    const medPaused = isReminderPausedAt(r, settings, now);

                    return (
                      <div
                        key={r.id}
                        onTouchStart={(e) => {
                          touchStartXRef.current[r.id] = e.changedTouches[0]?.clientX ?? 0;
                        }}
                        onTouchEnd={(e) => {
                          const startX = touchStartXRef.current[r.id];
                          const endX = e.changedTouches[0]?.clientX ?? 0;
                          if (typeof startX === 'number') {
                            if (endX - startX > 75) {
                              onMarkTaken(r, selectedDate);
                            } else if (startX - endX > 75) {
                              onSkipOneDose(r, selectedDate);
                            }
                          }
                        }}
                        className={`p-4 bg-white rounded-[16px] border space-y-3 transition-all ${
                          status === 'due_now'
                            ? 'border-amber-400 shadow-md shadow-amber-500/10'
                            : 'border-slate-200/80 shadow-xs'
                        }`}
                      >
                        {/* Top row: 12h Time + Status + More Button */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-base font-black text-slate-900 tracking-tight">
                              {formatTime12h(r.doseTime)}
                            </span>
                            <span
                              className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                            {r.source === 'custom' && (
                              <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200/80 uppercase">
                                Custom
                              </span>
                            )}
                            {r.isImportant && (
                              <span className="text-[9px] font-bold px-2 py-0.5 bg-amber-100 text-amber-900 rounded-full flex items-center gap-0.5">
                                <Star className="w-2.5 h-2.5 fill-amber-500 text-amber-600" />
                                Important
                              </span>
                            )}
                            {showProfileBadge && (
                              <span className="text-[10px] font-semibold px-2 py-0.5 bg-slate-100 text-slate-700 rounded-full flex items-center gap-1">
                                <User className="w-3 h-3" />
                                {profile?.name}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => onOpenEditReminderForm(r, selectedDate)}
                              aria-label="Edit reminder"
                              className="w-8 h-8 rounded-xl bg-slate-50 hover:bg-blue-50 text-slate-500 hover:text-[#0F6E63] flex items-center justify-center"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setMoreMenuId(moreMenuId === r.id ? null : r.id)}
                              aria-label="More reminder options"
                              className={`w-8 h-8 rounded-xl flex items-center justify-center ${
                                moreMenuId === r.id
                                  ? 'bg-slate-900 text-white'
                                  : 'bg-slate-50 hover:bg-slate-100 text-slate-500'
                              }`}
                            >
                              <MoreHorizontal className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {/* Medicine Name & Non-Duplicate Subtitle */}
                        <div className="space-y-0.5">
                          <div
                            dir={rLang === 'ur' ? 'rtl' : 'ltr'}
                            className={`text-sm font-extrabold flex items-center gap-1.5 ${
                              status === 'taken' || status === 'skipped'
                                ? 'line-through text-slate-400'
                                : 'text-slate-900'
                            }`}
                          >
                            {showFoodIcon &&
                              (isEmptyStomach ? (
                                <Coffee className="w-4 h-4 text-emerald-700 shrink-0" />
                              ) : (
                                <Utensils className="w-4 h-4 text-[#0F6E63] shrink-0" />
                              ))}
                            <span>{displayMedName}</span>
                          </div>

                          {subtitleLine && (
                            <div
                              dir={rLang === 'ur' ? 'rtl' : 'ltr'}
                              className="text-xs text-slate-500 leading-snug"
                            >
                              {subtitleLine}
                            </div>
                          )}

                          {r.courseEndDate && !r.ongoing && (
                            <div className="text-[10px] text-slate-400">
                              Course ends {r.courseEndDate}
                            </div>
                          )}

                          {quietSuppressed && (
                            <div className="text-[10px] text-indigo-600 mt-0.5">
                              Muted during quiet hours (mark Important to override)
                            </div>
                          )}
                          {medPaused && r.pausedUntil && !isGloballyPaused && (
                            <div className="mt-1 flex items-center gap-2 text-[10px] text-amber-800 bg-amber-50 px-2.5 py-1 rounded-xl">
                              <span>Paused until {formatPauseLabel(r.pausedUntil)}</span>
                              <button
                                type="button"
                                onClick={() => onResumeMedicine(r.medicineId)}
                                className="font-bold text-[#0F6E63] underline"
                              >
                                Resume
                              </button>
                            </div>
                          )}
                        </div>

                        {/* Clean Primary Action Row: Taken | Snooze | Skip */}
                        <div className="grid grid-cols-4 gap-2">
                          <button
                            type="button"
                            onClick={() => onMarkTaken(r, selectedDate)}
                            className={`col-span-2 min-h-[42px] rounded-2xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                              status === 'taken'
                                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                : 'bg-[#0F6E63] hover:bg-emerald-700 text-white shadow-sm shadow-emerald-600/20'
                            }`}
                          >
                            <Check className="w-4 h-4" />
                            <span>
                              {status === 'taken'
                                ? topical
                                  ? 'Applied'
                                  : 'Taken'
                                : topical
                                ? 'Mark Applied'
                                : 'Mark Taken'}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setSkipMenuId(null);
                              setSnoozePickerId(snoozePickerId === r.id ? null : r.id);
                            }}
                            className="min-h-[42px] rounded-2xl text-xs font-bold bg-slate-50 text-slate-700 border border-slate-200 hover:bg-slate-100 flex items-center justify-center gap-1"
                          >
                            <Clock className="w-3.5 h-3.5" />
                            <span>Snooze</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setSnoozePickerId(null);
                              setSkipMenuId(skipMenuId === r.id ? null : r.id);
                            }}
                            className={`min-h-[42px] rounded-2xl text-xs font-bold border flex items-center justify-center gap-1 ${
                              status === 'skipped'
                                ? 'bg-slate-200 text-slate-700 border-slate-300'
                                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            <SkipForward className="w-3.5 h-3.5" />
                            <span>Skip</span>
                          </button>
                        </div>

                        {/* Skip sub-choices */}
                        {skipMenuId === r.id && (
                          <div className="p-2 bg-slate-50 border border-slate-200 rounded-2xl flex flex-wrap gap-1.5 text-[11px]">
                            <button
                              type="button"
                              onClick={() => {
                                setSkipMenuId(null);
                                onSkipOneDose(r, selectedDate);
                              }}
                              className="flex-1 min-h-[36px] px-2.5 bg-white border border-slate-200 rounded-xl font-bold text-slate-800 hover:bg-slate-100"
                            >
                              Skip this dose
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSkipMenuId(null);
                                onSkipMedicineToday(r.medicineId, r.medicineName, selectedDate);
                              }}
                              className="flex-1 min-h-[36px] px-2.5 bg-white border border-slate-200 rounded-xl font-bold text-slate-800 hover:bg-slate-100"
                            >
                              Skip today ({r.medicineName})
                            </button>
                          </div>
                        )}

                        {/* Snooze picker */}
                        {snoozePickerId === r.id && (
                          <div className="p-2 bg-purple-50 border border-purple-200 rounded-2xl flex items-center gap-1.5 text-[11px]">
                            <span className="font-bold text-purple-900 px-1">Snooze:</span>
                            {[5, 10, 15].map((mins) => (
                              <button
                                key={mins}
                                type="button"
                                onClick={() => {
                                  setSnoozePickerId(null);
                                  onSnooze(r, selectedDate, mins);
                                }}
                                className="flex-1 min-h-[36px] bg-white border border-purple-200 rounded-xl font-bold text-purple-800 hover:bg-purple-100"
                              >
                                {mins} min
                              </button>
                            ))}
                          </div>
                        )}

                        {/* Taken at a different time inline input */}
                        {diffTimeReminderId === r.id && (
                          <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center gap-2 text-[11px]">
                            <input
                              type="time"
                              value={diffTimeVal}
                              onChange={(e) => setDiffTimeVal(e.target.value)}
                              className="h-9 px-2 bg-white border border-emerald-300 rounded-xl text-xs"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                setDiffTimeReminderId(null);
                                onMarkTaken(r, selectedDate, diffTimeVal);
                              }}
                              className="px-3 h-9 bg-[#0F6E63] text-white rounded-xl font-bold"
                            >
                              Log time
                            </button>
                            <button
                              type="button"
                              onClick={() => setDiffTimeReminderId(null)}
                              className="px-2 h-9 text-slate-500 font-semibold"
                            >
                              Cancel
                            </button>
                          </div>
                        )}

                        {/* Collapsible More Actions Menu */}
                        {moreMenuId === r.id && (
                          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-2xl grid grid-cols-2 gap-1.5 text-[11px]">
                            <button
                              type="button"
                              onClick={() => {
                                setMoreMenuId(null);
                                setDiffTimeReminderId(
                                  diffTimeReminderId === r.id ? null : r.id
                                );
                                setDiffTimeVal(r.doseTime || '08:30');
                              }}
                              className="h-9 px-2.5 bg-white border border-slate-200 rounded-xl font-semibold text-[#0F6E63] text-left"
                            >
                              Taken at another time
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setMoreMenuId(null);
                                onPauseMedicine(r.medicineId, r.medicineName);
                              }}
                              className="h-9 px-2.5 bg-white border border-slate-200 rounded-xl font-semibold text-slate-700 text-left"
                            >
                              Pause medicine
                            </button>

                            {med && (
                              <button
                                type="button"
                                onClick={() => {
                                  setMoreMenuId(null);
                                  setResetMedConfirm(med);
                                }}
                                className="h-9 px-2.5 bg-white border border-slate-200 rounded-xl font-semibold text-slate-700 text-left"
                              >
                                Reset to Rx
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                setMoreMenuId(null);
                                const medRems = reminders.filter(
                                  (x) => x.medicineId === r.medicineId && x.isActive
                                );
                                reminderService.downloadIcsFile(
                                  medRems.length > 0 ? medRems : [r],
                                  `PillSync_${r.medicineName.replace(/\s+/g, '_')}.ics`,
                                  `PillSync - ${r.medicineName}`
                                );
                              }}
                              className="h-9 px-2.5 bg-white border border-slate-200 rounded-xl font-semibold text-[#0F6E63] flex items-center gap-1"
                            >
                              <Calendar className="w-3.5 h-3.5" />
                              <span>Export .ics</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setMoreMenuId(null);
                                onDeleteOrDisableReminder(r);
                              }}
                              className="col-span-2 h-9 px-2.5 bg-red-50 border border-red-200 rounded-xl font-bold text-red-600 flex items-center justify-center gap-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>{r.source === 'custom' ? 'Delete reminder' : 'Turn off reminder'}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })}

            {dayReminders.length === 0 && reminders.length > 0 && (
              <div className="p-6 bg-white border border-slate-200/80 rounded-[16px] text-center text-xs text-slate-500">
                No scheduled reminders on {selectedDate}.
              </div>
            )}

            {/* WHEN NEEDED (SOS / PRN) SECTION */}
            {sosMedicines.length > 0 && (
              <div className="p-4 bg-white border border-slate-200/80 rounded-[16px] shadow-xs space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900">
                    When Needed (SOS / PRN)
                  </span>
                  <span className="text-[10px] text-slate-500">No fixed alarms</span>
                </div>

                {sosMedicines.map((med) => (
                  <div
                    key={med.id}
                    className="p-3 bg-slate-50 border border-slate-200/80 rounded-2xl flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 truncate">{med.name}</div>
                      <div className="text-[11px] text-slate-600 truncate">
                        {translationService.getInstantMedicineSentence(
                          med,
                          resolveLanguageForPrescription(med.prescriptionId, med.profileId)
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={async () => {
                        await onLogSosDose(med);
                        setSosLoggedMedId(med.id);
                        setTimeout(() => setSosLoggedMedId(null), 2500);
                      }}
                      className="px-3 min-h-[38px] bg-[#0F6E63] hover:bg-blue-700 text-white rounded-xl text-[11px] font-bold shrink-0"
                    >
                      {sosLoggedMedId === med.id ? 'Logged ✓' : 'Log a dose'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Per-medicine Reset Confirmation Modal */}
      {resetMedConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#111817]/40">
          <div className="w-full max-w-sm bg-white rounded-[16px] p-5 border border-[#E4E8E5] space-y-3 text-slate-800">
            <h3 className="text-sm font-bold text-slate-900">
              Reset to Prescription Schedule?
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              {buildResetPreviewText(resetMedConfirm)}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setResetMedConfirm(null)}
                className="flex-1 h-11 bg-slate-100 text-slate-700 font-semibold rounded-xl text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const targetId = resetMedConfirm.id;
                  setResetMedConfirm(null);
                  await onResetMedicineToRx(targetId);
                }}
                className="flex-1 h-11 bg-[#0F6E63] text-white font-bold rounded-xl text-xs"
              >
                Reset Schedule
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Global Reset All Confirmation Modal */}
      {showGlobalResetModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#111817]/40">
          <div className="w-full max-w-sm bg-white rounded-[16px] p-5 border border-[#E4E8E5] space-y-3 text-slate-800">
            <h3 className="text-sm font-bold text-slate-900">Reset All Reminders?</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              This rebuilds every Auto reminder from your confirmed prescriptions and meal times. You
              will have 10 seconds to Undo.
            </p>
            <label className="flex items-center gap-2 p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={deleteCustomToo}
                onChange={(e) => setDeleteCustomToo(e.target.checked)}
                className="w-4 h-4 accent-[#0F6E63]"
              />
              <span>Delete custom reminders too</span>
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowGlobalResetModal(false)}
                className="flex-1 h-11 bg-slate-100 text-slate-700 font-semibold rounded-xl text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const flag = deleteCustomToo;
                  setShowGlobalResetModal(false);
                  await onResetAllReminders(flag);
                }}
                className="flex-1 h-11 bg-red-600 hover:bg-red-700 text-white font-bold rounded-xl text-xs"
              >
                Reset All
              </button>
            </div>
          </div>
        </div>
      )}

      {onSaveMealTimes && (
        <MealAnchorsSheet
          isOpen={showMealAnchorsSheet}
          mealTimes={settings.mealTimes}
          onClose={() => setShowMealAnchorsSheet(false)}
          onSave={onSaveMealTimes}
        />
      )}

      <div className="px-4 py-3 pb-4 bg-[#F7F8F6] border-t border-[#E4E8E5] shrink-0 text-[12px] text-[#5A6B68] text-center">
        {medicalDisclaimer}
      </div>
    </div>
  );
};
