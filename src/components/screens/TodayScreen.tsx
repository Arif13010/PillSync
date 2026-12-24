import React, { useState } from 'react';
import {
  Camera,
  Check,
  CheckCircle2,
  Info,
  Lock,
  Settings,
  Share2,
  Sparkles,
} from 'lucide-react';
import type {
  PatientProfile,
  ReminderSettings,
  StoredMedicine,
  StoredPrescription,
  StoredReminder,
  UserAccount,
} from '../../services/db';
import { formatTime12h } from '../../utils/dateFormat';
import { isNativeCapacitorApp } from '../../services/aiConfig';
import type { NativeAlarmPermissions } from '../../services/nativeAlarmPlugin';
import type { NotificationCapabilityStatus } from '../../services/reminderService';
import {
  getLocalDateStr,
  getReminderStatusForDate,
  isReminderScheduledForDate,
} from '../../services/reminderScheduler';
import {
  buildAdherenceBrief,
  summarizeBottleSupply,
} from '../../utils/briefGenerator';
import { LanguageConfig, translateMedicalTerm } from '../../data/translations';
import {
  buildCaregiverScheduleShareText,
  shareCaregiverText,
} from '../../utils/shareSchedule';
import { AdherenceRing } from '../ui/AdherenceRing';
import { BatterySafeguardBanner } from '../ui/BatterySafeguardBanner';
import { CoachLine } from '../ui/CoachLine';
import { GlanceWidget } from '../GlanceWidget';
import { ProfileSwitcherBar } from '../ui/ProfileSwitcherBar';

export interface TodayScreenProps {
  currentUser: UserAccount;
  activeLanguage: LanguageConfig;
  isOnline: boolean;
  profiles: PatientProfile[];
  selectedProfileId: string;
  selectedProfileName?: string;
  onSelectProfile: (profileId: string) => void;
  medicines: StoredMedicine[];
  prescriptions?: StoredPrescription[];
  reminders: StoredReminder[];
  reminderSettings: ReminderSettings;
  capabilityStatus: NotificationCapabilityStatus;
  nativeAlarmPerms: NativeAlarmPermissions | null;
  t: (key: string) => string;
  onOpenAssistant: () => void;
  onOpenLockOrPin: () => void;
  onOpenSettings: () => void;
  onRequestNotifications: () => void;
  onOpenScan: () => void;
  onMarkTaken: (reminder: StoredReminder, dateStr: string) => void;
  onSkipDose: (reminder: StoredReminder, dateStr: string) => void;
}

function formatTodayEyebrow(): string {
  try {
    return new Date()
      .toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      })
      .toUpperCase();
  } catch {
    return 'TODAY';
  }
}

/**
 * Today Screen — Date eyebrow, 1 Hero AdherenceRing paired with a plain-English coach verdict,
 * focused next-dose card, and 2-Second Glance Widget.
 */
export const TodayScreen: React.FC<TodayScreenProps> = ({
  currentUser,
  activeLanguage,
  isOnline,
  profiles,
  selectedProfileId,
  selectedProfileName,
  onSelectProfile,
  medicines,
  prescriptions = [],
  reminders,
  reminderSettings,
  capabilityStatus,
  nativeAlarmPerms,
  t,
  onOpenAssistant,
  onOpenLockOrPin,
  onOpenSettings,
  onRequestNotifications,
  onOpenScan,
  onMarkTaken,
  onSkipDose,
}) => {
  const [shareCopied, setShareCopied] = useState(false);
  const todayDateStr = getLocalDateStr();
  const todayEyebrow = formatTodayEyebrow();

  const confirmedMeds = medicines.filter(
    (m) => m.confirmed && (!selectedProfileId || m.profileId === selectedProfileId)
  );
  const profileReminders = selectedProfileId
    ? reminders.filter((r) => r.profileId === selectedProfileId)
    : reminders;
  const activeProfileReminders = profileReminders.filter((r) => r.isActive);
  const todayScheduledReminders = profileReminders
    .filter((r) => isReminderScheduledForDate(r, todayDateStr))
    .sort((a, b) => a.doseTime.localeCompare(b.doseTime));
  const totalToday = todayScheduledReminders.length;
  const takenToday = todayScheduledReminders.filter(
    (r) => getReminderStatusForDate(r, todayDateStr, reminderSettings) === 'taken'
  ).length;
  const nextDue =
    todayScheduledReminders.find(
      (r) => getReminderStatusForDate(r, todayDateStr, reminderSettings) === 'due_now'
    ) ||
    todayScheduledReminders.find((r) => {
      const st = getReminderStatusForDate(r, todayDateStr, reminderSettings);
      return st === 'upcoming' || st === 'snoozed';
    }) ||
    null;

  const nextDueMed = nextDue ? medicines.find((m) => m.id === nextDue.medicineId) : null;
  const nextDueSupply = nextDueMed ? summarizeBottleSupply(nextDueMed, activeLanguage.code) : null;
  const nextDueRx = nextDue?.prescriptionId
    ? prescriptions.find((p) => p.id === nextDue.prescriptionId)
    : undefined;
  const activeFollowUpDays =
    typeof nextDueRx?.followUpDays === 'number' && nextDueRx.followUpDays > 0
      ? nextDueRx.followUpDays
      : null;
  const firstDosePending =
    totalToday > 0 &&
    takenToday === 0 &&
    nextDue !== null &&
    getReminderStatusForDate(nextDue, todayDateStr, reminderSettings) === 'upcoming';

  const adherenceBrief = buildAdherenceBrief({
    todayReminders: todayScheduledReminders,
    todayDateStr,
    settings: reminderSettings,
    nextDue,
    langCode: activeLanguage.code,
  });
  const allDoneToday = totalToday > 0 && takenToday === totalToday;

  // Never show battery-saver warning when there are zero scheduled reminders (avoids contradicting 0/0 empty state)
  const hasScheduledAlarms = confirmedMeds.length > 0 && activeProfileReminders.length > 0;
  const showBatteryBlock =
    hasScheduledAlarms &&
    (capabilityStatus === 'denied' ||
      (isNativeCapacitorApp() &&
        nativeAlarmPerms &&
        (!nativeAlarmPerms.exactAlarm ||
          !nativeAlarmPerms.fullScreenIntent ||
          nativeAlarmPerms.batteryOptimizationExempt === false)));

  return (
    <div className="flex-1 flex flex-col bg-[#F7F8F6] overflow-y-auto">
      {/* Header */}
      <div className="px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-2 bg-[#F7F8F6] shrink-0 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <span className="ps-metric-label text-[#5A6B68] block tabular-nums">
            {todayEyebrow}
            {!isOnline ? ' · OFFLINE' : ''}
          </span>
          <h1 className="ps-screen-title text-[#111817] truncate mt-1">{t('todayTitle')}</h1>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {totalToday > 0 && (
            <button
              type="button"
              onClick={async () => {
                const text = buildCaregiverScheduleShareText({
                  patientName: selectedProfileName,
                  dateStr: todayDateStr,
                  todayReminders: todayScheduledReminders,
                  medicines,
                  settings: reminderSettings,
                  langCode: activeLanguage.code,
                });
                const outcome = await shareCaregiverText('PillSync Schedule', text);
                if (outcome === 'copied') {
                  setShareCopied(true);
                  setTimeout(() => setShareCopied(false), 2200);
                }
              }}
              className="w-10 h-10 rounded-[16px] bg-[#FFFFFF] border border-[#E4E8E5] text-[#0F6E63] hover:border-[#0F6E63] flex items-center justify-center"
              title={shareCopied ? 'Schedule copied' : 'Share schedule'}
              aria-label="Share schedule"
            >
              {shareCopied ? (
                <Check className="w-5 h-5 text-[#15803D]" strokeWidth={1.75} />
              ) : (
                <Share2 className="w-5 h-5" strokeWidth={1.75} />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onOpenAssistant}
            className="h-10 px-4 rounded-[16px] bg-[#FFFFFF] border border-[#E4E8E5] text-[#0F6E63] flex items-center gap-2 text-[14px] font-semibold"
            title="Ask Health Assistant"
          >
            <Sparkles className="w-5 h-5" strokeWidth={1.75} />
            <span>Ask AI</span>
          </button>

          <button
            type="button"
            onClick={onOpenLockOrPin}
            className="w-10 h-10 rounded-[16px] bg-[#FFFFFF] border border-[#E4E8E5] text-[#5A6B68] hover:text-[#111817] flex items-center justify-center"
            title={currentUser.pinHash ? 'Lock App' : 'PIN Lock'}
            aria-label="PIN Lock"
          >
            <Lock className="w-5 h-5" strokeWidth={1.75} />
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="w-10 h-10 rounded-[16px] bg-[#FFFFFF] border border-[#E4E8E5] text-[#5A6B68] hover:text-[#0F6E63] flex items-center justify-center"
            title="Settings"
            aria-label="Settings"
          >
            <Settings className="w-5 h-5" strokeWidth={1.75} />
          </button>
        </div>
      </div>

      <div className="p-4 pb-6 space-y-4 flex-1">
        <ProfileSwitcherBar
          profiles={profiles}
          selectedProfileId={selectedProfileId}
          onSelectProfile={onSelectProfile}
        />

        {/* Battery-Saver Block State (strictly gated on active scheduled reminders) */}
        <BatterySafeguardBanner
          hasActiveReminders={hasScheduledAlarms}
          visible={Boolean(showBatteryBlock)}
          onAction={onRequestNotifications}
        />

        {/* Empty State */}
        {confirmedMeds.length === 0 ? (
          <div className="bg-[#FFFFFF] border border-[#E4E8E5] rounded-[16px] p-6 text-center space-y-6">
            <div className="flex justify-center">
              <AdherenceRing taken={0} total={0} label={t('noDosesYetLabel')} />
            </div>
            <p className="ps-body-brief text-[#5A6B68] max-w-xs mx-auto">
              {t('emptyShelfBrief')}
            </p>
            <button
              type="button"
              onClick={onOpenScan}
              className="w-full h-12 bg-[#0F6E63] hover:bg-[#0B5A51] text-white rounded-[16px] text-[15px] font-semibold inline-flex items-center justify-center gap-2"
            >
              <Camera className="w-5 h-5" strokeWidth={1.75} />
              <span>{t('scanPrescriptionCta')}</span>
            </button>
          </div>
        ) : (
          <>
            {/* 1 Hero Gauge + Plain-English Medication Coach Verdict */}
            <section className="bg-[#FFFFFF] border border-[#E4E8E5] rounded-[16px] p-6 flex flex-col items-center text-center space-y-4">
              <AdherenceRing taken={takenToday} total={totalToday} label={t('todayAdherenceLabel')} />
              <CoachLine tone={allDoneToday ? 'good' : 'neutral'} className="max-w-sm">
                {adherenceBrief}
              </CoachLine>
            </section>

            {/* 100% Daily Win State OR Focused Next Dose Action Card */}
            {allDoneToday ? (
              <div className="p-4 bg-[#DCFCE7] border border-[#15803D]/25 rounded-[16px] flex items-center gap-4">
                <CheckCircle2 className="w-5 h-5 text-[#15803D] shrink-0" strokeWidth={1.75} />
                <span className="ps-body-brief text-[#111817]">
                  {adherenceBrief}
                </span>
              </div>
            ) : (
              nextDue && (
                <div className="bg-[#FFFFFF] border border-[#E4E8E5] rounded-[16px] p-4 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="ps-metric-label text-[#B45309] bg-[#FEF3C7] px-2 py-1 rounded-[9999px] tabular-nums">
                      {t('dueLabel')} {formatTime12h(nextDue.doseTime)}
                    </span>
                    {nextDueSupply && (
                      <span className="text-[12px] font-semibold text-[#5A6B68] tabular-nums">
                        {nextDueSupply.remainingPills} {t('pillsLeftLabel')}
                      </span>
                    )}
                  </div>
                  <div>
                    <h2 className="ps-section-header text-[#111817]">
                      {nextDue.medicineName}
                    </h2>
                    <p className="ps-body-brief text-[#5A6B68] mt-1">
                      {nextDue.foodTiming && nextDue.foodTiming !== 'unspecified'
                        ? translateMedicalTerm(nextDue.foodTiming, activeLanguage.code) ||
                          `Take ${nextDue.foodTiming.replace(/_/g, ' ')}`
                        : t('nextDoseLabel')}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onMarkTaken(nextDue, todayDateStr)}
                      className="flex-1 h-12 bg-[#0F6E63] hover:bg-[#0B5A51] text-white rounded-[16px] text-[15px] font-semibold inline-flex items-center justify-center gap-2"
                    >
                      <Check className="w-5 h-5" strokeWidth={1.75} />
                      <span>{t('markTakenCta')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSkipDose(nextDue, todayDateStr)}
                      className="h-12 px-4 bg-[#F7F8F6] border border-[#E4E8E5] text-[#5A6B68] hover:text-[#111817] rounded-[16px] text-[15px] font-semibold"
                    >
                      {t('skipCta')}
                    </button>
                  </div>
                </div>
              )
            )}

            {/* 2-Second Glance Widget Preview (Small / Medium toggle) */}
            <GlanceWidget
              livePreview
              nextDue={nextDue}
              takenCount={takenToday}
              totalCount={totalToday}
              daysLeft={nextDueSupply?.daysRemaining ?? null}
              followUpDays={activeFollowUpDays}
              firstDosePending={firstDosePending}
              onMarkTaken={(r) => onMarkTaken(r, todayDateStr)}
              nextDoseLabel={t('nextDoseLabel')}
              todayLabel={t('todayLabel')}
              allSyncedLabel={t('allDosesSynced')}
              markTakenLabel={t('markTakenCta')}
            />
          </>
        )}
      </div>

      <div className="px-4 py-3 pb-4 bg-[#F7F8F6] border-t border-[#E4E8E5] shrink-0">
        <div className="flex items-start gap-2 text-[12px] text-[#5A6B68]">
          <Info className="w-4 h-4 text-[#5A6B68] shrink-0 mt-0.5" strokeWidth={1.75} />
          <span>{t('medicalDisclaimer')}</span>
        </div>
      </div>
    </div>
  );
};
