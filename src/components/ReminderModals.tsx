import React, { useState, useEffect } from 'react';
import {
  AlarmClock,
  Bell,
  BellOff,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Info,
  PauseCircle,
  Plus,
  RefreshCw,
  Shield,
  SkipForward,
  Star,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { isNativeCapacitorApp } from '../services/aiConfig';
import { MealTimesConfig, StoredMedicine, StoredReminder } from '../services/db';
import {
  DEFAULT_MEAL_TIMES,
  addLocalDays,
  getDefaultFirstDoseSelection,
  getLocalDateStr,
  validateCustomReminderForm,
} from '../services/reminderScheduler';
import { formatFirstDoseLabel, formatHumanDate } from '../utils/dateFormat';
import { motion, useReducedMotion } from 'motion/react';
import { SPRING_CONFIG } from './ui/RollingNumber';

// ---------------------------------------------------------------------------
// 1. TWO-STEP ONE-JOB WIZARD (`Set Automatic Reminders`)
//    Step 1: "When will you take your first dose?"
//    Step 2 (only if any medicine lacks a duration): "How many days should these run?"
// ---------------------------------------------------------------------------

export interface ConfirmScheduleDecision {
  startDate: string;
  firstDoseTime: string;
  ongoingByMedicineTempId: Record<string, boolean>;
  durationOverrideByMedicineTempId: Record<string, number | undefined>;
  importantByMedicineTempId: Record<string, boolean>;
}

interface ConfirmScheduleModalProps {
  isOpen: boolean;
  pendingMeds: any[];
  mealTimes: MealTimesConfig;
  onCancel: () => void;
  onConfirmSchedule: (decision: ConfirmScheduleDecision) => void;
}

export const ConfirmScheduleModal: React.FC<ConfirmScheduleModalProps> = ({
  isOpen,
  pendingMeds,
  mealTimes,
  onCancel,
  onConfirmSchedule,
}) => {
  const prefersReduced = useReducedMotion();
  const activeMealTimes = mealTimes || DEFAULT_MEAL_TIMES;
  const defaultFirst = getDefaultFirstDoseSelection(activeMealTimes);
  const todayStr = getLocalDateStr();
  const tomorrowStr = addLocalDays(todayStr, 1);

  const [step, setStep] = useState<1 | 2>(1);
  const [startDate, setStartDate] = useState(defaultFirst.startDate);
  const [firstDoseTime, setFirstDoseTime] = useState(defaultFirst.firstDoseTime);
  const [presetMode, setPresetMode] = useState<'next' | 'tomorrow' | 'custom'>('next');
  const [ongoingMap, setOngoingMap] = useState<Record<string, boolean>>({});
  const [durationMap, setDurationMap] = useState<Record<string, number | undefined>>({});
  const [importantMap, setImportantMap] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!isOpen) return;
    const fresh = getDefaultFirstDoseSelection(activeMealTimes);
    setStep(1);
    setStartDate(fresh.startDate);
    setFirstDoseTime(fresh.firstDoseTime);
    setPresetMode('next');
    const initOngoing: Record<string, boolean> = {};
    const initDur: Record<string, number | undefined> = {};
    pendingMeds.forEach((m, idx) => {
      const key = m.tempId || String(idx);
      if (!m.durationDays) {
        initOngoing[key] = true;
      } else {
        initDur[key] = m.durationDays;
      }
    });
    setOngoingMap(initOngoing);
    setDurationMap(initDur);
    setImportantMap({});
    // Intentionally re-initialize only when the wizard opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  if (!isOpen) return null;

  const missingDurationMeds = pendingMeds
    .map((m, idx) => ({ med: m, key: m.tempId || String(idx) }))
    .filter(({ med }) => !med.durationDays && !med.asNeeded);
  const hasMissingDurations = missingDurationMeds.length > 0;
  const totalSteps = hasMissingDurations ? 2 : 1;

  const nextSlotLabel = formatFirstDoseLabel(defaultFirst.startDate, defaultFirst.firstDoseTime);
  const tomorrowLabel = formatFirstDoseLabel(tomorrowStr, activeMealTimes.breakfast || '08:00');
  const customPreviewLabel = formatFirstDoseLabel(startDate, firstDoseTime);

  const submitDecision = () => {
    onConfirmSchedule({
      startDate,
      firstDoseTime,
      ongoingByMedicineTempId: ongoingMap,
      durationOverrideByMedicineTempId: durationMap,
      importantByMedicineTempId: importantMap,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#111817]/40 p-0 sm:p-4">
      <motion.div
        initial={prefersReduced ? false : { opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={prefersReduced ? { duration: 0 } : { type: 'spring', ...SPRING_CONFIG }}
        className="w-full max-w-md bg-[#F7F8F6] border border-[#E4E8E5] rounded-t-[16px] sm:rounded-[16px] text-[#111817] max-h-[90vh] flex flex-col overflow-hidden"
      >
        {/* Sheet Header */}
        <div className="px-4 pt-4 pb-3 bg-[#FFFFFF] border-b border-[#E4E8E5] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-[12px] bg-[#E7F3F1] text-[#0F6E63] flex items-center justify-center shrink-0">
              <AlarmClock className="w-5 h-5" strokeWidth={1.75} />
            </div>
            <div className="min-w-0">
              <h3 className="text-[17px] font-semibold text-[#111817] leading-tight truncate">
                Set Automatic Reminders
              </h3>
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#5A6B68] mt-0.5 tabular-nums">
                Step {step} of {totalSteps}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close reminder setup"
            className="w-9 h-9 rounded-[12px] bg-[#F7F8F6] border border-[#E4E8E5] text-[#5A6B68] hover:text-[#111817] flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        {/* Focused One-Question Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {step === 1 ? (
            <div className="space-y-3">
              <h4 className="text-[20px] font-semibold text-[#111817] tracking-[-0.02em] leading-snug">
                When will you take your first dose?
              </h4>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    const d = getDefaultFirstDoseSelection(activeMealTimes);
                    setStartDate(d.startDate);
                    setFirstDoseTime(d.firstDoseTime);
                    setPresetMode('next');
                  }}
                  className={`w-full min-h-[52px] px-4 py-3 rounded-[16px] border text-left text-[15px] flex items-center justify-between gap-2 transition-colors ${
                    presetMode === 'next'
                      ? 'bg-[#E7F3F1] border-[#0F6E63] text-[#0F6E63] font-semibold'
                      : 'bg-[#FFFFFF] border-[#E4E8E5] text-[#111817] font-medium'
                  }`}
                >
                  <span className="tabular-nums">{nextSlotLabel}</span>
                  <span className="text-[11px] font-semibold uppercase tracking-[0.06em] px-2 py-0.5 rounded-[9999px] bg-[#F1F4F2] text-[#5A6B68] shrink-0">
                    Next up
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setStartDate(tomorrowStr);
                    setFirstDoseTime(activeMealTimes.breakfast || '08:00');
                    setPresetMode('tomorrow');
                  }}
                  className={`w-full min-h-[52px] px-4 py-3 rounded-[16px] border text-left text-[15px] flex items-center justify-between gap-2 transition-colors ${
                    presetMode === 'tomorrow'
                      ? 'bg-[#E7F3F1] border-[#0F6E63] text-[#0F6E63] font-semibold'
                      : 'bg-[#FFFFFF] border-[#E4E8E5] text-[#111817] font-medium'
                  }`}
                >
                  <span className="tabular-nums">{tomorrowLabel}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setPresetMode('custom')}
                  className={`w-full min-h-[52px] px-4 py-3 rounded-[16px] border text-left text-[15px] flex items-center justify-between gap-2 transition-colors ${
                    presetMode === 'custom'
                      ? 'bg-[#E7F3F1] border-[#0F6E63] text-[#0F6E63] font-semibold'
                      : 'bg-[#FFFFFF] border-[#E4E8E5] text-[#111817] font-medium'
                  }`}
                >
                  <span>Pick another time</span>
                  <Calendar className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                </button>
              </div>

              {presetMode === 'custom' && (
                <div className="p-4 bg-[#FFFFFF] border border-[#E4E8E5] rounded-[16px] space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[#5A6B68] mb-1">
                        Date
                      </label>
                      <input
                        type="date"
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        className="w-full h-11 px-3 bg-[#F7F8F6] border border-[#E4E8E5] rounded-[16px] text-[14px] font-semibold text-[#111817] focus:outline-none focus:ring-2 focus:ring-[#0F6E63]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[#5A6B68] mb-1">
                        Time
                      </label>
                      <input
                        type="time"
                        value={firstDoseTime}
                        onChange={(e) => setFirstDoseTime(e.target.value)}
                        className="w-full h-11 px-3 bg-[#F7F8F6] border border-[#E4E8E5] rounded-[16px] text-[14px] font-semibold text-[#111817] focus:outline-none focus:ring-2 focus:ring-[#0F6E63]"
                      />
                    </div>
                  </div>
                  <p className="text-[13px] font-semibold text-[#0F6E63] tabular-nums">
                    Starts {customPreviewLabel}
                  </p>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <h4 className="text-[20px] font-semibold text-[#111817] tracking-[-0.02em] leading-snug">
                How many days should these run?
              </h4>

              <div className="space-y-3">
                {missingDurationMeds.map(({ med, key }) => {
                  const isOngoing = !!ongoingMap[key];
                  return (
                    <div
                      key={key}
                      className="p-4 bg-[#FFFFFF] rounded-[16px] border border-[#E4E8E5] space-y-3"
                    >
                      <div className="text-[15px] font-semibold text-[#111817] leading-snug">
                        {med.name}
                      </div>
                      <input
                        type="number"
                        min={1}
                        max={365}
                        disabled={isOngoing}
                        placeholder="Number of days (e.g. 5)"
                        value={isOngoing ? '' : durationMap[key] || ''}
                        onChange={(e) => {
                          const val = parseInt(e.target.value, 10);
                          setOngoingMap((prev) => ({ ...prev, [key]: false }));
                          setDurationMap((prev) => ({
                            ...prev,
                            [key]: Number.isFinite(val) && val > 0 ? val : undefined,
                          }));
                        }}
                        className="w-full h-11 px-3 bg-[#F7F8F6] border border-[#E4E8E5] rounded-[16px] text-[15px] font-semibold text-[#111817] tabular-nums disabled:opacity-50 focus:bg-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-[#0F6E63]"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setOngoingMap((prev) => ({ ...prev, [key]: !prev[key] }))
                        }
                        className={`w-full min-h-[44px] px-4 py-2 rounded-[16px] text-[14px] font-semibold border transition-colors leading-snug text-center ${
                          isOngoing
                            ? 'bg-[#0F6E63] text-white border-[#0F6E63]'
                            : 'bg-[#F1F4F2] text-[#5A6B68] border-[#E4E8E5] hover:border-[#0F6E63]'
                        }`}
                      >
                        Until doctor advises
                      </button>
                    </div>
                  );
                })}
              </div>

              {pendingMeds.length > 0 && (
                <div className="pt-2 space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#5A6B68]">
                    Important during quiet hours (optional)
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {pendingMeds.map((m, idx) => {
                      const key = m.tempId || String(idx);
                      const active = !!importantMap[key];
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() =>
                            setImportantMap((prev) => ({ ...prev, [key]: !prev[key] }))
                          }
                          className={`min-h-[36px] px-3 py-1 rounded-[9999px] text-[12px] font-semibold border flex items-center gap-1.5 transition-colors ${
                            active
                              ? 'bg-[#FEF3C7] text-[#B45309] border-[#B45309]/40'
                              : 'bg-[#F1F4F2] text-[#5A6B68] border-[#E4E8E5]'
                          }`}
                        >
                          <Star
                            className={`w-3.5 h-3.5 ${active ? 'fill-[#B45309] text-[#B45309]' : 'text-[#5A6B68]'}`}
                            strokeWidth={1.75}
                          />
                          <span>{m.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Pinned Footer with safe-area-inset-bottom */}
        <div
          className="px-4 pt-3 bg-[#FFFFFF] border-t border-[#E4E8E5] shrink-0 flex gap-2"
          style={{ paddingBottom: 'calc(16px + env(safe-area-inset-bottom))' }}
        >
          <button
            type="button"
            onClick={() => {
              if (step === 2) {
                setStep(1);
              } else {
                onCancel();
              }
            }}
            className="h-12 px-4 bg-[#F7F8F6] border border-[#E4E8E5] hover:bg-[#F1F4F2] text-[#111817] font-semibold rounded-[16px] text-[15px]"
          >
            Back
          </button>

          {step === 1 && hasMissingDurations ? (
            <button
              type="button"
              onClick={() => setStep(2)}
              className="flex-1 h-12 bg-[#0F6E63] hover:bg-[#0B5A51] text-white font-semibold rounded-[16px] text-[15px] flex items-center justify-center gap-2"
            >
              <span>Next: Set Durations</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={submitDecision}
              className="flex-1 h-12 bg-[#0F6E63] hover:bg-[#0B5A51] text-white font-semibold rounded-[16px] text-[15px] flex items-center justify-center gap-2"
            >
              <Check className="w-5 h-5" strokeWidth={1.75} />
              <span>Create Reminders</span>
            </button>
          )}
        </div>
      </motion.div>
    </div>
  );
};

export const ReminderSetupWizard = ConfirmScheduleModal;

// ---------------------------------------------------------------------------
// 2. "REMINDERS CREATED" SUMMARY SHEET
// ---------------------------------------------------------------------------

interface RemindersCreatedSummaryProps {
  isOpen: boolean;
  summaryText: string;
  asNeededCount: number;
  onReviewReminders: () => void;
  onContinueToPrescription: () => void;
}

export const RemindersCreatedSummaryModal: React.FC<RemindersCreatedSummaryProps> = ({
  isOpen,
  summaryText,
  asNeededCount,
  onReviewReminders,
  onContinueToPrescription,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in">
      <div className="w-full max-w-sm bg-[#FFFFFF] border border-[#E4E8E5] rounded-[16px] p-6 text-[#111817] space-y-4 text-center">
        <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-[#0F6E63] flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-7 h-7" />
        </div>
        <div className="space-y-1">
          <h3 className="text-base font-bold text-slate-900">Reminders Created</h3>
          <p className="text-xs font-semibold text-slate-700 leading-relaxed">{summaryText}</p>
          {asNeededCount > 0 && (
            <p className="text-[11px] text-slate-500">
              {asNeededCount} as-needed (SOS) medicine{asNeededCount === 1 ? '' : 's'} placed under
              &ldquo;When needed&rdquo; with no fixed alarm.
            </p>
          )}
        </div>

        <div className="space-y-2 pt-1">
          <button
            type="button"
            onClick={onReviewReminders}
            className="w-full h-11 bg-[#0F6E63] hover:bg-[#0B5A51] text-white font-semibold rounded-[12px] text-[15px]"
          >
            Review reminders
          </button>
          <button
            type="button"
            onClick={onContinueToPrescription}
            className="w-full h-11 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl text-xs"
          >
            View translated prescription
          </button>
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 3. FRIENDLY PERMISSION EXPLANATION & DENIED SETTINGS HELP MODAL
// ---------------------------------------------------------------------------

interface FriendlyPermissionModalProps {
  isOpen: boolean;
  permissionState: string;
  onClose: () => void;
  onAllowClick: () => void;
}

export const FriendlyPermissionModal: React.FC<FriendlyPermissionModalProps> = ({
  isOpen,
  permissionState,
  onClose,
  onAllowClick,
}) => {
  if (!isOpen) return null;
  const isDenied = permissionState === 'denied';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#111817]/40">
      <div className="w-full max-w-sm bg-[#FFFFFF] border border-[#E4E8E5] rounded-[16px] p-6 text-[#111817] space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div
              className={`w-10 h-10 rounded-[12px] flex items-center justify-center ${
                isDenied ? 'bg-[#FEF3C7] text-[#B45309]' : 'bg-[#E7F3F1] text-[#15803D]'
              }`}
            >
              {isDenied ? (
                <BellOff className="w-5 h-5" strokeWidth={1.75} />
              ) : (
                <Bell className="w-5 h-5" strokeWidth={1.75} />
              )}
            </div>
            <h3 className="ps-section-header text-[#111817]">
              {isDenied
                ? 'Battery Saver Blocking Alerts'
                : 'Keep Persistent Alerts On'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close permission dialog"
            className="w-8 h-8 rounded-[12px] bg-[#F7F8F6] border border-[#E4E8E5] text-[#5A6B68] flex items-center justify-center"
          >
            <X className="w-5 h-5" strokeWidth={1.75} />
          </button>
        </div>

        {isDenied ? (
          <div className="space-y-4 text-[15px] text-[#5A6B68] leading-[1.45]">
            <p className="text-[#111817]">
              Your phone&apos;s battery saver will silence tonight&apos;s 9:00 PM reminder. You set
              persistent alerts so doses don&apos;t slip — allow background priority to keep them on.
            </p>
            {isNativeCapacitorApp() ? (
              <div className="p-4 bg-[#F7F8F6] rounded-[12px] border border-[#E4E8E5] text-[13px] text-[#111817]">
                Open <strong>Phone Settings &rarr; Apps &rarr; PillSync &rarr; Notifications</strong> and
                turn on <strong>Allow notifications</strong> and <strong>Alarms &amp; reminders</strong>.
              </div>
            ) : (
              <div className="p-4 bg-[#F7F8F6] rounded-[12px] border border-[#E4E8E5] space-y-2 text-[13px] text-[#111817]">
                <div>
                  <strong>Chrome:</strong> Tap the site settings icon next to the address bar &rarr;{' '}
                  <strong>Notifications</strong> &rarr; <strong>Allow</strong>.
                </div>
                <div>
                  <strong>iPhone Safari:</strong> Tap <strong>Share &rarr; Add to Home Screen</strong>,
                  then allow notifications.
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-full h-11 bg-[#0F6E63] hover:bg-[#0B5A51] text-white font-semibold rounded-[12px] text-[15px]"
            >
              Got it
            </button>
          </div>
        ) : (
          <div className="space-y-4 text-[15px] text-[#5A6B68] leading-[1.45]">
            <p className="text-[#111817]">
              Your phone&apos;s battery saver will silence tonight&apos;s 9:00 PM reminder. You set
              persistent alerts so doses don&apos;t slip — allow background priority to keep them on.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 h-11 bg-[#F7F8F6] border border-[#E4E8E5] text-[#111817] font-semibold rounded-[12px] text-[15px]"
              >
                Not now
              </button>
              <button
                type="button"
                onClick={onAllowClick}
                className="flex-[1.5] h-11 bg-[#0F6E63] hover:bg-[#0B5A51] text-white font-semibold rounded-[12px] text-[15px]"
              >
                Allow Priority
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 4. SET / EDIT CUSTOM REMINDER MODAL ("Only this dose" vs "All future doses")
// ---------------------------------------------------------------------------

export interface ReminderFormSavePayload {
  mode: 'create' | 'edit_one' | 'edit_all';
  targetDate: string;
  medicineId: string;
  medicineName: string;
  medicineForm?: string;
  doseTime: string;
  customDays: 'everyday' | 'weekdays' | 'daterange';
  weekdays: number[];
  startDate: string;
  courseEndDate?: string;
  ongoing: boolean;
  remindBeforeMinutes: number;
  label: string;
  soundEnabled: boolean;
  isImportant: boolean;
  isActive: boolean;
}

interface ReminderFormModalProps {
  isOpen: boolean;
  editingReminder: StoredReminder | null;
  targetDate: string;
  confirmedMeds: StoredMedicine[];
  existingReminders: StoredReminder[];
  onClose: () => void;
  onSave: (payload: ReminderFormSavePayload) => void;
}

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const ReminderFormModal: React.FC<ReminderFormModalProps> = ({
  isOpen,
  editingReminder,
  targetDate,
  confirmedMeds,
  existingReminders,
  onClose,
  onSave,
}) => {
  const isEditing = !!editingReminder;
  const [selectedMedKey, setSelectedMedKey] = useState<string>('custom_text');
  const [freeTextName, setFreeTextName] = useState('');
  const [doseTime, setDoseTime] = useState('08:30');
  const [customDays, setCustomDays] = useState<'everyday' | 'weekdays' | 'daterange'>('everyday');
  const [weekdays, setWeekdays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [startDate, setStartDate] = useState(targetDate);
  const [courseEndDate, setCourseEndDate] = useState('');
  const [remindBeforeMinutes, setRemindBeforeMinutes] = useState<number>(0);
  const [label, setLabel] = useState('');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [isImportant, setIsImportant] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [editScope, setEditScope] = useState<'edit_one' | 'edit_all'>('edit_all');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    if (editingReminder) {
      const matchedMed = confirmedMeds.find((m) => m.id === editingReminder.medicineId);
      setSelectedMedKey(matchedMed ? matchedMed.id : 'custom_text');
      setFreeTextName(matchedMed ? matchedMed.name : editingReminder.medicineName);
      setDoseTime(editingReminder.doseTime || '08:30');
      setCustomDays(editingReminder.customDays || 'everyday');
      setWeekdays(
        editingReminder.weekdays && editingReminder.weekdays.length > 0
          ? editingReminder.weekdays
          : [0, 1, 2, 3, 4, 5, 6]
      );
      setStartDate(editingReminder.startDate || targetDate);
      setCourseEndDate(editingReminder.courseEndDate || '');
      setRemindBeforeMinutes(editingReminder.remindBeforeMinutes || 0);
      setLabel(editingReminder.label || '');
      setSoundEnabled(editingReminder.soundEnabled !== false);
      setIsImportant(!!editingReminder.isImportant);
      setIsActive(editingReminder.isActive !== false);
      setEditScope('edit_all');
    } else {
      const firstMed = confirmedMeds[0];
      setSelectedMedKey(firstMed ? firstMed.id : 'custom_text');
      setFreeTextName(firstMed ? firstMed.name : '');
      setDoseTime('08:30');
      setCustomDays('everyday');
      setWeekdays([0, 1, 2, 3, 4, 5, 6]);
      setStartDate(targetDate);
      setCourseEndDate('');
      setRemindBeforeMinutes(0);
      setLabel('');
      setSoundEnabled(true);
      setIsImportant(false);
      setIsActive(true);
    }
  }, [isOpen, editingReminder, targetDate, confirmedMeds]);

  if (!isOpen) return null;

  const selectedMed = confirmedMeds.find((m) => m.id === selectedMedKey);
  const effectiveMedId =
    selectedMedKey === 'custom_text'
      ? editingReminder?.medicineId || `custom_${freeTextName.trim().toLowerCase().replace(/\s+/g, '_')}`
      : selectedMedKey;
  const effectiveMedName =
    selectedMedKey === 'custom_text' ? freeTextName.trim() : selectedMed?.name || '';

  const toggleWeekday = (dow: number) => {
    setWeekdays((prev) =>
      prev.includes(dow) ? prev.filter((d) => d !== dow) : [...prev, dow].sort()
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const validationErr = validateCustomReminderForm({
      medicineId: effectiveMedId,
      medicineName: effectiveMedName,
      doseTime,
      customDays,
      weekdays,
      startDate,
      courseEndDate: courseEndDate || undefined,
      existingReminders,
      editingReminderId: isEditing ? editingReminder?.id : undefined,
    });
    if (validationErr) {
      setError(validationErr);
      return;
    }

    onSave({
      mode: isEditing ? editScope : 'create',
      targetDate,
      medicineId: effectiveMedId,
      medicineName: effectiveMedName,
      medicineForm: selectedMed?.form || editingReminder?.medicineForm,
      doseTime,
      customDays,
      weekdays,
      startDate,
      courseEndDate: courseEndDate || undefined,
      ongoing: customDays !== 'daterange' && !courseEndDate,
      remindBeforeMinutes,
      label: label.trim(),
      soundEnabled,
      isImportant,
      isActive,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in">
      <div className="w-full max-w-md bg-[#FFFFFF] border border-[#E4E8E5] rounded-[16px] p-5 text-[#111817] max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-2xl bg-emerald-100 text-[#0F6E63] flex items-center justify-center">
              <AlarmClock className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {isEditing ? 'Edit Reminder' : 'Set a New Reminder'}
              </h3>
              <p className="text-[11px] text-slate-500">
                {isEditing && editingReminder?.source === 'auto'
                  ? 'Editing converts this dose to Custom'
                  : 'Saved as Custom reminder offline'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close reminder form"
            className="w-8 h-8 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="mt-3 p-2.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 font-semibold">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-3 text-xs">
          {/* Edit scope selector when editing */}
          {isEditing && (
            <div className="p-2.5 bg-[#F1F4F2] border border-[#E4E8E5] rounded-2xl space-y-1.5">
              <div className="text-[11px] font-semibold text-[#111817]">Apply change to:</div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setEditScope('edit_one')}
                  className={`h-9 rounded-xl text-[11px] font-bold border transition-all ${
                    editScope === 'edit_one'
                      ? 'bg-[#0F6E63] text-white border-[#0F6E63]'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  Only this dose
                </button>
                <button
                  type="button"
                  onClick={() => setEditScope('edit_all')}
                  className={`h-9 rounded-xl text-[11px] font-bold border transition-all ${
                    editScope === 'edit_all'
                      ? 'bg-[#0F6E63] text-white border-[#0F6E63]'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  All future doses of this medicine
                </button>
              </div>
            </div>
          )}

          {/* Medicine selector or Free Text */}
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              Medicine or Reminder Subject *
            </label>
            <select
              value={selectedMedKey}
              onChange={(e) => {
                const v = e.target.value;
                setSelectedMedKey(v);
                if (v === 'custom_text') setFreeTextName('');
                setError('');
              }}
              className="w-full h-11 px-3 bg-white border border-slate-300 rounded-xl font-semibold"
            >
              {confirmedMeds.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} {m.strength ? `(${m.strength})` : ''}
                </option>
              ))}
              <option value="custom_text">+ Free text (e.g. Doctor visit)</option>
            </select>

            {selectedMedKey === 'custom_text' && (
              <input
                type="text"
                placeholder="e.g. Doctor visit, Blood sugar check"
                value={freeTextName}
                onChange={(e) => {
                  setFreeTextName(e.target.value);
                  if (error) setError('');
                }}
                className="mt-2 w-full h-11 px-3 border border-slate-300 rounded-xl font-medium"
              />
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Time *</label>
              <input
                type="time"
                required
                value={doseTime}
                onChange={(e) => {
                  setDoseTime(e.target.value);
                  if (error) setError('');
                }}
                className="w-full h-11 px-3 border border-slate-300 rounded-xl font-semibold"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Remind me before
              </label>
              <select
                value={remindBeforeMinutes}
                onChange={(e) => setRemindBeforeMinutes(parseInt(e.target.value, 10) || 0)}
                className="w-full h-11 px-3 bg-white border border-slate-300 rounded-xl font-medium"
              >
                <option value={0}>At dose time (0 min)</option>
                <option value={5}>5 minutes before</option>
                <option value={10}>10 minutes before</option>
                <option value={15}>15 minutes before</option>
                <option value={30}>30 minutes before</option>
              </select>
            </div>
          </div>

          {/* Days / Schedule type */}
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">Days</label>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { id: 'everyday', label: 'Every day' },
                { id: 'weekdays', label: 'Selected days' },
                { id: 'daterange', label: 'Date range' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCustomDays(opt.id as any)}
                  className={`h-9 rounded-xl text-[11px] font-bold border ${
                    customDays === opt.id
                      ? 'bg-[#0F6E63] text-white border-[#0F6E63]'
                      : 'bg-slate-50 text-slate-700 border-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {customDays === 'weekdays' && (
              <div className="flex justify-between gap-1 pt-2">
                {WEEKDAY_LABELS.map((wd, idx) => (
                  <button
                    key={wd}
                    type="button"
                    onClick={() => toggleWeekday(idx)}
                    className={`flex-1 h-9 rounded-lg text-[10px] font-bold border ${
                      weekdays.includes(idx)
                        ? 'bg-[#0F6E63] text-white border-[#0F6E63]'
                        : 'bg-white text-slate-600 border-slate-200'
                    }`}
                  >
                    {wd}
                  </button>
                ))}
              </div>
            )}

            {customDays === 'daterange' && (
              <div className="grid grid-cols-2 gap-2 pt-2">
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                    Start Date
                  </label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full h-10 px-2.5 border border-slate-300 rounded-xl text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                    End Date
                  </label>
                  <input
                    type="date"
                    value={courseEndDate}
                    onChange={(e) => setCourseEndDate(e.target.value)}
                    className="w-full h-10 px-2.5 border border-slate-300 rounded-xl text-xs"
                  />
                </div>
              </div>
            )}
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              Custom Label (optional)
            </label>
            <input
              type="text"
              placeholder="e.g. With warm water, Fast checkup"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              className="w-full h-10 px-3 border border-slate-300 rounded-xl font-medium"
            />
          </div>

          {/* Toggles: Sound, Important (Quiet hours override), Active On/Off */}
          <div className="grid grid-cols-3 gap-2 pt-1">
            <button
              type="button"
              onClick={() => setSoundEnabled(!soundEnabled)}
              className={`h-10 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1 ${
                soundEnabled
                  ? 'bg-[#E7F3F1] text-[#0F6E63] border-[#0F6E63]/30'
                  : 'bg-slate-50 text-slate-500 border-slate-200'
              }`}
            >
              {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span>Sound</span>
            </button>

            <button
              type="button"
              onClick={() => setIsImportant(!isImportant)}
              className={`h-10 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1 ${
                isImportant
                  ? 'bg-amber-50 text-amber-800 border-amber-300'
                  : 'bg-slate-50 text-slate-500 border-slate-200'
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${isImportant ? 'fill-amber-500 text-amber-600' : ''}`} />
              <span>Important</span>
            </button>

            <button
              type="button"
              onClick={() => setIsActive(!isActive)}
              className={`h-10 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1 ${
                isActive
                  ? 'bg-emerald-50 text-[#0F6E63] border-emerald-300'
                  : 'bg-slate-100 text-slate-500 border-slate-200'
              }`}
            >
              <AlarmClock className="w-3.5 h-3.5" />
              <span>{isActive ? 'On' : 'Off'}</span>
            </button>
          </div>

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 h-11 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex-1 h-11 bg-[#0F6E63] hover:bg-emerald-700 text-white font-bold rounded-xl text-xs shadow-sm"
            >
              Save Custom Reminder
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 5. ACTIVE IN-APP RINGING ALARM BANNER
// ---------------------------------------------------------------------------

interface ActiveAlarmBannerProps {
  reminder: StoredReminder | null;
  hideMedicineName: boolean;
  snoozeMinutes: number;
  onTaken: (r: StoredReminder) => void;
  onSnooze: (r: StoredReminder, mins: number) => void;
  onSkip: (r: StoredReminder) => void;
}

function formatAlarmTime12h(hhmm: string): string {
  const [hStr, mStr] = (hhmm || '08:00').split(':');
  const h = parseInt(hStr, 10);
  const m = parseInt(mStr, 10);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

export const ActiveAlarmBanner: React.FC<ActiveAlarmBannerProps> = ({
  reminder,
  hideMedicineName,
  snoozeMinutes,
  onTaken,
  onSnooze,
  onSkip,
}) => {
  if (!reminder) return null;

  const cleanSub =
    !hideMedicineName &&
    reminder.doseSentence &&
    reminder.doseSentence.trim().toLowerCase() !== reminder.medicineName.trim().toLowerCase()
      ? reminder.doseSentence.trim()
      : '';

  return (
    <div
      role="alertdialog"
      aria-label="Medication alarm"
      className="fixed top-4 left-1/2 -translate-x-1/2 w-[94%] max-w-md z-50 p-4 bg-[#FFFFFF] text-[#111817] rounded-[16px] border border-[#E4E8E5] space-y-4"
    >
      <div className="flex items-start gap-4">
        <div className="w-10 h-10 rounded-[12px] bg-[#FEF3C7] text-[#B45309] flex items-center justify-center shrink-0">
          <AlarmClock className="w-5 h-5" strokeWidth={1.75} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="ps-metric-label text-[#B45309] tabular-nums">
            PERSISTENT DOSE ALERT · {formatAlarmTime12h(reminder.doseTime)}
          </div>
          <div className="ps-section-header text-[#111817] truncate mt-1">
            {hideMedicineName ? 'Time for your medicine' : reminder.medicineName}
          </div>
          <div className="ps-body-brief text-[#5A6B68] mt-1">
            {hideMedicineName
              ? 'Your scheduled dose is waiting.'
              : cleanSub ||
                `${formatAlarmTime12h(reminder.doseTime)} ${reminder.medicineName} is waiting.`}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onTaken(reminder)}
          className="flex-1 h-11 bg-[#0F6E63] hover:bg-[#0B5A51] text-white font-semibold rounded-[12px] text-[15px] flex items-center justify-center gap-2"
        >
          <Check className="w-5 h-5" strokeWidth={1.75} />
          <span>Mark Taken</span>
        </button>
        <button
          type="button"
          onClick={() => onSnooze(reminder, snoozeMinutes || 15)}
          className="h-11 px-4 bg-[#F7F8F6] border border-[#E4E8E5] text-[#111817] hover:bg-[#E4E8E5]/40 font-semibold rounded-[12px] text-[15px] flex items-center justify-center gap-2"
        >
          <Clock className="w-5 h-5 text-[#5A6B68]" strokeWidth={1.75} />
          <span className="tabular-nums">Snooze {snoozeMinutes || 15}m</span>
        </button>
        <button
          type="button"
          onClick={() => onSkip(reminder)}
          className="h-11 px-3 bg-[#FFFFFF] border border-[#E4E8E5] text-[#5A6B68] hover:text-[#111817] font-semibold rounded-[12px] text-[15px] flex items-center justify-center"
          aria-label="Skip dose"
        >
          <SkipForward className="w-5 h-5" strokeWidth={1.75} />
        </button>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 6. MISSED DOSES SHEET ON APP OPEN
// ---------------------------------------------------------------------------

interface MissedDosesSheetProps {
  isOpen: boolean;
  missedItems: { reminder: StoredReminder; dateStr: string }[];
  onClose: () => void;
  onMarkTaken: (r: StoredReminder, dateStr: string, actualTime?: string) => void;
  onMarkSkipped: (r: StoredReminder, dateStr: string) => void;
  onMarkUnsure: (r: StoredReminder, dateStr: string) => void;
}

export const MissedDosesSheet: React.FC<MissedDosesSheetProps> = ({
  isOpen,
  missedItems,
  onClose,
  onMarkTaken,
  onMarkSkipped,
  onMarkUnsure,
}) => {
  const [customTimeRowKey, setCustomTimeRowKey] = useState<string | null>(null);
  const [customTimeValue, setCustomTimeValue] = useState('09:00');

  if (!isOpen || missedItems.length === 0) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="w-full max-w-md bg-[#FFFFFF] border border-[#E4E8E5] rounded-[16px] p-5 text-[#111817] max-h-[85vh] overflow-y-auto space-y-3">
        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Missed Doses Check-In</h3>
            <p className="text-[11px] text-slate-500">
              These scheduled doses passed without a response.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close missed doses sheet"
            className="w-8 h-8 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2.5">
          {missedItems.map(({ reminder, dateStr }) => {
            const rowKey = `${reminder.id}_${dateStr}`;
            return (
              <div
                key={rowKey}
                className="p-3 bg-slate-50 border border-slate-200 rounded-2xl space-y-2"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-bold text-slate-900">{reminder.medicineName}</div>
                    <div className="text-[11px] text-slate-500">
                      Scheduled: {dateStr} at {reminder.doseTime}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onMarkTaken(reminder, dateStr)}
                    className="h-10 bg-[#0F6E63] hover:bg-emerald-700 text-white rounded-xl text-[11px] font-bold"
                  >
                    Taken
                  </button>
                  <button
                    type="button"
                    onClick={() => onMarkSkipped(reminder, dateStr)}
                    className="h-10 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded-xl text-[11px] font-bold"
                  >
                    Skipped
                  </button>
                  <button
                    type="button"
                    onClick={() => onMarkUnsure(reminder, dateStr)}
                    className="h-10 bg-amber-100 hover:bg-amber-200 text-amber-900 rounded-xl text-[11px] font-bold"
                  >
                    I&rsquo;m not sure
                  </button>
                </div>

                {customTimeRowKey === rowKey ? (
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="time"
                      value={customTimeValue}
                      onChange={(e) => setCustomTimeValue(e.target.value)}
                      className="h-9 px-2 border border-slate-300 rounded-lg text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        onMarkTaken(reminder, dateStr, customTimeValue);
                        setCustomTimeRowKey(null);
                      }}
                      className="px-3 h-9 bg-[#0F6E63] text-white rounded-lg text-[11px] font-bold"
                    >
                      Save time
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setCustomTimeRowKey(rowKey);
                      setCustomTimeValue(reminder.doseTime || '09:00');
                    }}
                    className="text-[11px] text-[#0F6E63] font-semibold hover:underline"
                  >
                    Taken at a different time
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 7. COURSE EXTENSION, PAUSE, RESET, & DIFFERENT TIME DIALOGS
// ---------------------------------------------------------------------------

interface PauseModalProps {
  isOpen: boolean;
  scopeLabel: string;
  onClose: () => void;
  onPause: (pausedUntilIsoOrDate: string) => void;
}

export const PauseRemindersModal: React.FC<PauseModalProps> = ({
  isOpen,
  scopeLabel,
  onClose,
  onPause,
}) => {
  const tomorrow = addLocalDays(getLocalDateStr(), 1);
  const [chosenDate, setChosenDate] = useState(addLocalDays(getLocalDateStr(), 3));
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="w-full max-w-sm bg-[#FFFFFF] border border-[#E4E8E5] rounded-[16px] p-5 text-[#111817] space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <PauseCircle className="w-5 h-5 text-amber-600" />
            <h3 className="text-sm font-bold text-slate-900">Pause {scopeLabel}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2 text-xs">
          <button
            type="button"
            onClick={() => onPause(new Date(Date.now() + 60 * 60000).toISOString())}
            className="w-full h-11 px-3 bg-slate-50 hover:bg-[#E7F3F1] border border-slate-200 rounded-xl font-bold text-left"
          >
            Pause for 1 hour
          </button>
          <button
            type="button"
            onClick={() => onPause(tomorrow)}
            className="w-full h-11 px-3 bg-slate-50 hover:bg-[#E7F3F1] border border-slate-200 rounded-xl font-bold text-left"
          >
            Pause until tomorrow ({formatHumanDate(tomorrow)})
          </button>
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
            <label className="block text-[11px] font-bold text-slate-700">
              Pause until a chosen date:
            </label>
            <div className="flex gap-2">
              <input
                type="date"
                min={tomorrow}
                value={chosenDate}
                onChange={(e) => setChosenDate(e.target.value)}
                className="flex-1 h-10 px-2 border border-slate-300 rounded-lg text-xs bg-white"
              />
              <button
                type="button"
                onClick={() => chosenDate && onPause(chosenDate)}
                className="px-4 h-10 bg-[#0F6E63] text-white font-bold rounded-lg text-xs"
              >
                Pause
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

interface CourseExtensionModalProps {
  isOpen: boolean;
  medicine: StoredMedicine | null;
  onClose: () => void;
  onExtend: (med: StoredMedicine, extraDays: number) => void;
}

export const CourseExtensionModal: React.FC<CourseExtensionModalProps> = ({
  isOpen,
  medicine,
  onClose,
  onExtend,
}) => {
  const [extraDays, setExtraDays] = useState(5);
  if (!isOpen || !medicine) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="w-full max-w-sm bg-[#FFFFFF] border border-[#E4E8E5] rounded-[16px] p-5 text-[#111817] space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">Doctor Extended My Course</h3>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="text-xs text-slate-600">
          How many extra days did your doctor advise for <strong>{medicine.name}</strong>? PillSync
          will rebuild reminders starting today.
        </p>
        <div>
          <label className="block text-[11px] font-bold text-slate-700 mb-1">Extra Days</label>
          <input
            type="number"
            min={1}
            max={180}
            value={extraDays}
            onChange={(e) => setExtraDays(Math.max(1, parseInt(e.target.value, 10) || 1))}
            className="w-full h-11 px-3 border border-slate-300 rounded-xl text-xs font-bold"
          />
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 h-11 bg-slate-100 text-slate-700 font-semibold rounded-xl text-xs"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onExtend(medicine, extraDays)}
            className="flex-1 h-11 bg-[#0F6E63] text-white font-bold rounded-xl text-xs"
          >
            Rebuild Reminders
          </button>
        </div>
      </div>
    </div>
  );
};
