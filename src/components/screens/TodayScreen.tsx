import React, { useState } from 'react';
import {
  BellOff,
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
  StoredReminder,
  UserAccount,
} from '../../services/db';
import { isNativeCapacitorApp } from '../../services/aiConfig';
import type {
  NativeAlarmPermissions,
} from '../../services/nativeAlarmPlugin';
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

/**
 * Today Screen — 1 Hero AdherenceRing paired with a Plain-English Adherence Brief,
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
  const confirmedMeds = medicines.filter(
    (m) => m.confirmed && (!selectedProfileId || m.profileId === selectedProfileId)
  );
  const profileReminders = selectedProfileId
    ? reminders.filter((r) => r.profileId === selectedProfileId)
    : reminders;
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
  const adherenceBrief = buildAdherenceBrief({
    todayReminders: todayScheduledReminders,
    todayDateStr,
    settings: reminderSettings,
    nextDue,
    langCode: activeLanguage.code,
  });
  const allDoneToday = totalToday > 0 && takenToday === totalToday;
  const showBatteryBlock =
    capabilityStatus === 'denied' ||
    (isNativeCapacitorApp() &&
      nativeAlarmPerms &&
      (!nativeAlarmPerms.exactAlarm ||
        !nativeAlarmPerms.fullScreenIntent ||
        nativeAlarmPerms.batteryOptimizationExempt === false));

  return (
    <div className="flex-1 flex flex-col bg-[#F6F7F5] overflow-y-auto">
      {/* Header */}
      <div className="px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-2 bg-[#F6F7F5] shrink-0 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <span className="ps-metric-label text-[#5F6B64] block">
            {activeLanguage.nativeName}
            {!isOnline ? ' · OFFLINE' : ''}
          </span>
          <h1 className="ps-screen-title text-[#111613] truncate">{t('todayTitle')}</h1>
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
              className="w-10 h-10 rounded-[12px] bg-[#FFFFFF] border border-[#E3E7E4] text-[#0F766E] hover:border-[#0F766E] flex items-center justify-center"
              title={shareCopied ? 'Schedule copied' : 'Share schedule'}
              aria-label="Share schedule"
            >
              {shareCopied ? (
                <Check className="w-5 h-5 text-[#16A34A]" strokeWidth={1.75} />
              ) : (
                <Share2 className="w-5 h-5" strokeWidth={1.75} />
              )}
            </button>
          )}

          <button
            onClick={onOpenAssistant}
            className="h-10 px-3 rounded-[12px] bg-[#FFFFFF] border border-[#E3E7E4] text-[#0F766E] flex items-center gap-1.5 text-[13px] font-semibold"
            title="Ask Health Assistant"
          >
            <Sparkles className="w-5 h-5" strokeWidth={1.75} />
            <span>Ask AI</span>
          </button>

          <button
            onClick={onOpenLockOrPin}
            className="w-10 h-10 rounded-[12px] bg-[#FFFFFF] border border-[#E3E7E4] text-[#5F6B64] hover:text-[#111613] flex items-center justify-center"
            title={currentUser.pinHash ? 'Lock App' : 'PIN Lock'}
            aria-label="PIN Lock"
          >
            <Lock className="w-5 h-5" strokeWidth={1.75} />
          </button>

          <button
            onClick={onOpenSettings}
            className="w-10 h-10 rounded-[12px] bg-[#FFFFFF] border border-[#E3E7E4] text-[#5F6B64] hover:text-[#0F766E] flex items-center justify-center"
            title="Settings"
            aria-label="Settings"
          >
            <Settings className="w-5 h-5" strokeWidth={1.75} />
          </button>
        </div>
      </div>

      <div className="p-4 space-y-4 flex-1">
        <ProfileSwitcherBar
          profiles={profiles}
          selectedProfileId={selectedProfileId}
          onSelectProfile={onSelectProfile}
        />

        {/* Battery-Saver Block State (DESIGN.md exact copy) */}
        {showBatteryBlock && (
          <div className="p-4 bg-[#FEF5E6] border border-[#D97706]/30 rounded-[16px] space-y-2">
            <div className="flex items-center gap-2 text-[#D97706]">
              <BellOff className="w-5 h-5 shrink-0" strokeWidth={1.75} />
              <span className="ps-metric-label">BACKGROUND ALERTS PAUSED</span>
            </div>
            <p className="ps-body-brief text-[#111613]">
              Your phone&apos;s battery saver will silence tonight&apos;s 9:00 PM reminder. You set
              persistent alerts so doses don&apos;t slip — allow background priority to keep them on.
            </p>
            <button
              type="button"
              onClick={onRequestNotifications}
              className="h-10 px-4 bg-[#0F766E] text-white rounded-[12px] text-[14px] font-semibold"
            >
              Allow Background Priority
            </button>
          </div>
        )}

        {/* Empty State */}
        {confirmedMeds.length === 0 ? (
          <div className="bg-[#FFFFFF] border border-[#E3E7E4] rounded-[16px] p-6 text-center space-y-6">
            <div className="flex justify-center">
              <AdherenceRing taken={0} total={0} label={t('noDosesYetLabel')} />
            </div>
            <p className="ps-body-brief text-[#5F6B64] max-w-xs mx-auto">
              {t('emptyShelfBrief')}
            </p>
            <button
              type="button"
              onClick={onOpenScan}
              className="w-full h-12 bg-[#0F766E] hover:bg-[#0D655E] text-white rounded-[12px] text-[15px] font-semibold inline-flex items-center justify-center gap-2"
            >
              <Camera className="w-5 h-5" strokeWidth={1.75} />
              <span>{t('scanPrescriptionCta')}</span>
            </button>
          </div>
        ) : (
          <>
            {/* 1 Hero Gauge + Plain-English Adherence Brief */}
            <section className="bg-[#FFFFFF] border border-[#E3E7E4] rounded-[16px] p-6 flex flex-col items-center text-center space-y-4">
              <AdherenceRing taken={takenToday} total={totalToday} label={t('todayAdherenceLabel')} />
              <p className="ps-body-brief text-[#111613] max-w-sm">
                {adherenceBrief}
              </p>
            </section>

            {/* 100% Daily Win State OR Focused Next Dose Action Card */}
            {allDoneToday ? (
              <div className="p-4 bg-[#E9F7EE] border border-[#16A34A]/30 rounded-[16px] flex items-center gap-3">
                <CheckCircle2 className="w-5 h-5 text-[#16A34A] shrink-0" strokeWidth={1.75} />
                <span className="ps-body-brief text-[#111613]">
                  {adherenceBrief}
                </span>
              </div>
            ) : (
              nextDue && (() => {
                const nMed = medicines.find((m) => m.id === nextDue.medicineId);
                const supply = nMed ? summarizeBottleSupply(nMed, activeLanguage.code) : null;
                return (
                  <div className="bg-[#FFFFFF] border border-[#E3E7E4] rounded-[16px] p-4 space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="ps-metric-label text-[#D97706] bg-[#FEF5E6] px-2.5 py-1 rounded-[999px]">
                        {t('dueLabel')} {nextDue.doseTime}
                      </span>
                      {supply && (
                        <span className="text-[12px] font-semibold text-[#5F6B64] tabular-nums">
                          {supply.remainingPills} {t('pillsLeftLabel')}
                        </span>
                      )}
                    </div>
                    <div>
                      <h2 className="ps-section-header text-[#111613]">
                        {nextDue.medicineName}
                      </h2>
                      <p className="ps-body-brief text-[#5F6B64] mt-1">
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
                        className="flex-1 h-12 bg-[#0F766E] hover:bg-[#0D655E] text-white rounded-[12px] text-[15px] font-semibold inline-flex items-center justify-center gap-2"
                      >
                        <Check className="w-5 h-5" strokeWidth={1.75} />
                        <span>{t('markTakenCta')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onSkipDose(nextDue, todayDateStr)}
                        className="h-12 px-4 bg-[#F6F7F5] border border-[#E3E7E4] text-[#5F6B64] hover:text-[#111613] rounded-[12px] text-[15px] font-semibold"
                      >
                        {t('skipCta')}
                      </button>
                    </div>
                  </div>
                );
              })()
            )}

            {/* Stage 2 Glanceable Widget Preview */}
            <GlanceWidget
              nextDue={nextDue}
              takenCount={takenToday}
              totalCount={totalToday}
              onMarkTaken={(r) => onMarkTaken(r, todayDateStr)}
              nextDoseLabel={t('nextDoseLabel')}
              todayLabel={t('todayLabel')}
              allSyncedLabel={t('allDosesSynced')}
              markTakenLabel={t('markTakenCta')}
            />
          </>
        )}
      </div>

      <div className="px-4 py-3 bg-[#F6F7F5] border-t border-[#E3E7E4] shrink-0">
        <div className="flex items-start gap-2 text-[12px] text-[#5F6B64]">
          <Info className="w-5 h-5 text-[#5F6B64] shrink-0" strokeWidth={1.75} />
          <span>{t('medicalDisclaimer')}</span>
        </div>
      </div>
    </div>
  );
};
