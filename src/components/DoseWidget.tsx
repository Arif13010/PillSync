import React, { useState } from 'react';
import { Check } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import type { StoredReminder } from '../services/db';
import { HeroRing } from './ui/HeroRing';
import { CoachLine } from './ui/CoachLine';
import { SPRING_CONFIG } from './ui/RollingNumber';
import { formatTime12h, getDayPeriodLabel } from '../utils/dateFormat';

export type DoseWidgetSize = 'small' | 'medium';

export interface DoseWidgetProps {
  nextDue: StoredReminder | null;
  takenCount: number;
  totalCount: number;
  daysLeft?: number | null;
  followUpDays?: number | null;
  firstDosePending?: boolean;
  size?: DoseWidgetSize;
  /** When true, renders a subtle Small/Medium live preview switcher frame */
  livePreview?: boolean;
  onMarkTaken: (reminder: StoredReminder) => void;
  nextDoseLabel?: string;
  todayLabel?: string;
  allSyncedLabel?: string;
  markTakenLabel?: string;
}

function getTargetEpochMillis(hhmm: string, now: Date = new Date()): { minsUntil: number; targetEpochMillis: number } | null {
  const [hStr, mStr] = hhmm.split(':');
  const h = parseInt(hStr, 10);
  const m = parseInt(mStr, 10);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  const target = new Date(now);
  target.setHours(h, m, 0, 0);
  const diffMs = target.getTime() - now.getTime();
  return {
    minsUntil: Math.round(diffMs / 60000),
    targetEpochMillis: target.getTime(),
  };
}

function formatMealCoachPart(nextDue: StoredReminder): string {
  const timing = (nextDue.foodTiming || '').toLowerCase().replace(/_/g, ' ').trim();
  if (timing && timing !== 'unspecified' && timing !== 'anytime') {
    return timing.charAt(0).toUpperCase() + timing.slice(1);
  }
  const hour = parseInt((nextDue.doseTime || '08:00').split(':')[0], 10);
  if (hour < 11) return 'After breakfast';
  if (hour < 16) return 'After lunch';
  if (hour < 21) return 'After dinner';
  return 'At bedtime';
}

export function buildGlanceCoachLine(params: {
  nextDue: StoredReminder | null;
  takenCount: number;
  totalCount: number;
  daysLeft?: number | null;
  followUpDays?: number | null;
  firstDosePending?: boolean;
  allSyncedLabel?: string;
}): string {
  const {
    nextDue,
    takenCount,
    totalCount,
    daysLeft,
    followUpDays = null,
    firstDosePending = false,
    allSyncedLabel = 'All doses logged',
  } = params;
  if (totalCount === 0) return 'Your shelf is clear';
  if (!nextDue) {
    return takenCount >= totalCount ? allSyncedLabel : 'All doses logged';
  }
  const time12h = formatTime12h(nextDue.doseTime);
  if (firstDosePending || (takenCount === 0 && typeof followUpDays === 'number' && followUpDays > 0)) {
    const period = getDayPeriodLabel(nextDue.doseTime, true, false).toLowerCase();
    const followUpSuffix =
      typeof followUpDays === 'number' && followUpDays > 0
        ? ` · ${followUpDays}-day follow-up`
        : '';
    return `First dose ${period} at ${time12h}${followUpSuffix}`;
  }
  const timingPart = formatMealCoachPart(nextDue);
  if (typeof daysLeft === 'number' && daysLeft >= 0) {
    return `${timingPart} · ${daysLeft}d left`;
  }
  return `${timingPart} · ${time12h}`;
}

export function computeGlanceWidgetSnapshot(params: {
  nextDue: StoredReminder | null;
  takenCount: number;
  totalCount: number;
  daysLeft?: number | null;
  followUpDays?: number | null;
  firstDosePending?: boolean;
  nextDoseLabel?: string;
  todayLabel?: string;
  allSyncedLabel?: string;
  markTakenLabel?: string;
  dateStr?: string;
  now?: Date;
}) {
  const {
    nextDue,
    takenCount,
    totalCount,
    daysLeft = null,
    followUpDays = null,
    firstDosePending = false,
    nextDoseLabel = 'NEXT DOSE',
    todayLabel = 'TODAY',
    allSyncedLabel = 'All doses logged',
    markTakenLabel = 'Mark Taken',
    dateStr = '',
    now = new Date(),
  } = params;
  const timing = nextDue ? getTargetEpochMillis(nextDue.doseTime, now) : null;
  const minsUntil = timing ? timing.minsUntil : null;
  const showCountdown = nextDue !== null && minsUntil !== null && minsUntil >= 0 && minsUntil <= 90;
  const progressPercent =
    totalCount > 0 ? Math.min(100, Math.max(0, Math.round((takenCount / totalCount) * 100))) : 0;
  const coachLine = buildGlanceCoachLine({
    nextDue,
    takenCount,
    totalCount,
    daysLeft,
    followUpDays,
    firstDosePending,
    allSyncedLabel,
  });

  return {
    minsUntil,
    nextDoseEpochMillis: showCountdown && timing ? timing.targetEpochMillis : 0,
    showCountdown,
    metricLabel: showCountdown ? nextDoseLabel : todayLabel,
    heroValue: showCountdown ? `${minsUntil}m` : `${takenCount}/${totalCount}`,
    subtitle: coachLine,
    coachLine,
    progressPercent,
    markTakenLabel,
    todayLabel,
    allSyncedLabel,
    reminderId: nextDue?.id || '',
    dateStr,
    takenCount,
    totalCount,
    hasAction: nextDue !== null,
  };
}

/**
 * Stage 2 — Glanceable `<DoseWidget />` (Small + Medium lock/home-screen layout).
 * Strictly 1 hero ring/number, 1 plain-English coach line, and 1 Mark Taken action.
 */
export const DoseWidget: React.FC<DoseWidgetProps> = ({
  nextDue,
  takenCount,
  totalCount,
  daysLeft = null,
  followUpDays = null,
  firstDosePending = false,
  size = 'medium',
  livePreview = false,
  onMarkTaken,
  nextDoseLabel = 'NEXT DOSE',
  todayLabel = 'TODAY',
  allSyncedLabel = 'All doses logged',
  markTakenLabel = 'Mark Taken',
}) => {
  const prefersReduced = useReducedMotion();
  const [previewSize, setPreviewSize] = useState<DoseWidgetSize>(size);
  const [justLogged, setJustLogged] = useState(false);

  const activeSize = livePreview ? previewSize : size;
  const snapshot = computeGlanceWidgetSnapshot({
    nextDue,
    takenCount,
    totalCount,
    daysLeft,
    followUpDays,
    firstDosePending,
    nextDoseLabel,
    todayLabel,
    allSyncedLabel,
    markTakenLabel,
  });

  const isComplete = totalCount > 0 && takenCount >= totalCount;
  const ringTone = isComplete ? 'good' : 'accent';

  const handleAction = () => {
    if (!nextDue) return;
    setJustLogged(true);
    window.setTimeout(() => setJustLogged(false), 600);
    onMarkTaken(nextDue);
  };

  const renderRing = (ringSize: number) =>
    snapshot.showCountdown && snapshot.minsUntil !== null ? (
      <HeroRing
        value={snapshot.minsUntil}
        max={90}
        size={ringSize}
        strokeWidth={6}
        tone="accent"
        suffix="m"
        label={snapshot.metricLabel}
        ariaLabel={`${snapshot.minsUntil} minutes until next dose`}
      />
    ) : (
      <HeroRing
        value={takenCount}
        max={Math.max(1, totalCount)}
        denominator={totalCount}
        size={ringSize}
        strokeWidth={6}
        tone={ringTone}
        label={snapshot.metricLabel}
        ariaLabel={`${takenCount} of ${totalCount} doses taken`}
      />
    );

  const widgetCard =
    activeSize === 'small' ? (
      <motion.section
        layout
        initial={prefersReduced ? false : { opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={prefersReduced ? { duration: 0 } : { type: 'spring', ...SPRING_CONFIG }}
        className="w-[172px] bg-[#FFFFFF] border border-[#E4E8E5] rounded-[16px] p-4 flex flex-col items-center text-center gap-2 mx-auto"
        aria-label="Small dose widget"
      >
        {renderRing(68)}
        <CoachLine tone={isComplete ? 'good' : 'neutral'} className="text-[13px] font-semibold leading-snug line-clamp-2">
          {snapshot.coachLine}
        </CoachLine>
        {nextDue && (
          <motion.button
            type="button"
            whileTap={prefersReduced ? undefined : { scale: 0.95 }}
            animate={prefersReduced ? undefined : { scale: justLogged ? [1, 1.05, 1] : 1 }}
            transition={{ type: 'spring', ...SPRING_CONFIG }}
            onClick={handleAction}
            className="w-full h-10 bg-[#0F6E63] hover:bg-[#0B5A51] text-white rounded-[16px] text-[13px] font-semibold inline-flex items-center justify-center gap-1 transition-colors mt-1"
          >
            <Check className="w-4 h-4" strokeWidth={1.75} />
            <span>{justLogged ? 'Logged' : markTakenLabel}</span>
          </motion.button>
        )}
      </motion.section>
    ) : (
      <motion.section
        layout
        initial={prefersReduced ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={prefersReduced ? { duration: 0 } : { type: 'spring', ...SPRING_CONFIG }}
        className="w-full bg-[#FFFFFF] border border-[#E4E8E5] rounded-[16px] p-4 flex items-center justify-between gap-4"
        aria-label="Medium dose widget"
      >
        <div className="flex items-center gap-4 min-w-0">
          {renderRing(68)}
          <div className="min-w-0">
            <span className="ps-metric-label text-[#5A6B68] block">
              {snapshot.metricLabel}
            </span>
            <CoachLine
              tone={isComplete ? 'good' : 'neutral'}
              centered={false}
              className="text-[15px] font-semibold leading-snug truncate mt-1"
            >
              {snapshot.coachLine}
            </CoachLine>
          </div>
        </div>

        {nextDue && (
          <motion.button
            type="button"
            whileTap={prefersReduced ? undefined : { scale: 0.95 }}
            animate={prefersReduced ? undefined : { scale: justLogged ? [1, 1.05, 1] : 1 }}
            transition={{ type: 'spring', ...SPRING_CONFIG }}
            onClick={handleAction}
            className="h-12 px-4 bg-[#0F6E63] hover:bg-[#0B5A51] text-white rounded-[16px] text-[15px] font-semibold inline-flex items-center gap-2 shrink-0 transition-colors"
          >
            <Check className="w-5 h-5" strokeWidth={1.75} />
            <span>{justLogged ? 'Logged' : markTakenLabel}</span>
          </motion.button>
        )}
      </motion.section>
    );

  if (!livePreview) {
    return widgetCard;
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between px-1">
        <span className="ps-metric-label text-[#5A6B68]">HOME SCREEN WIDGET</span>
        <div
          className="inline-flex bg-[#E4E8E5]/60 p-1 rounded-[9999px] gap-1"
          role="tablist"
          aria-label="Widget size"
        >
          {(['small', 'medium'] as DoseWidgetSize[]).map((sz) => {
            const active = previewSize === sz;
            return (
              <button
                key={sz}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setPreviewSize(sz)}
                className={`px-3 py-1 rounded-[9999px] text-[11px] font-semibold capitalize transition-colors ${
                  active
                    ? 'bg-[#FFFFFF] text-[#0F6E63]'
                    : 'text-[#5A6B68] hover:text-[#111817]'
                }`}
              >
                {sz}
              </button>
            );
          })}
        </div>
      </div>
      {widgetCard}
    </div>
  );
};
