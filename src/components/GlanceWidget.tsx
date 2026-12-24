import React from 'react';
import { Check } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { StoredReminder } from '../services/db';
import { RollingNumber, SPRING_CONFIG } from './ui/RollingNumber';

interface GlanceWidgetProps {
  nextDue: StoredReminder | null;
  takenCount: number;
  totalCount: number;
  daysLeft?: number | null;
  onMarkTaken: (reminder: StoredReminder) => void;
  nextDoseLabel?: string;
  todayLabel?: string;
  allSyncedLabel?: string;
  markTakenLabel?: string;
}

function getTargetEpochMillis(hhmm: string): { minsUntil: number; targetEpochMillis: number } | null {
  const [hStr, mStr] = hhmm.split(':');
  const h = parseInt(hStr, 10);
  const m = parseInt(mStr, 10);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  const now = new Date();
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
    const capitalized = timing.charAt(0).toUpperCase() + timing.slice(1);
    return capitalized;
  }
  const hour = parseInt((nextDue.doseTime || '08:00').split(':')[0], 10);
  if (hour < 11) return 'Morning dose';
  if (hour < 16) return 'After lunch';
  if (hour < 21) return 'Evening dose';
  return 'At bedtime';
}

export function buildGlanceCoachLine(params: {
  nextDue: StoredReminder | null;
  takenCount: number;
  totalCount: number;
  daysLeft?: number | null;
  allSyncedLabel?: string;
}): string {
  const { nextDue, takenCount, totalCount, daysLeft, allSyncedLabel = 'All doses logged' } = params;
  if (totalCount === 0) return 'Your shelf is clear';
  if (!nextDue) {
    return takenCount >= totalCount ? allSyncedLabel : 'All doses logged';
  }
  const timingPart = formatMealCoachPart(nextDue);
  if (typeof daysLeft === 'number' && daysLeft >= 0) {
    return `${timingPart} · ${daysLeft}d left`;
  }
  return `${timingPart} · ${nextDue.doseTime}`;
}

export function computeGlanceWidgetSnapshot(params: {
  nextDue: StoredReminder | null;
  takenCount: number;
  totalCount: number;
  daysLeft?: number | null;
  nextDoseLabel?: string;
  todayLabel?: string;
  allSyncedLabel?: string;
  markTakenLabel?: string;
  dateStr?: string;
}) {
  const {
    nextDue,
    takenCount,
    totalCount,
    daysLeft = null,
    nextDoseLabel = 'NEXT DOSE',
    todayLabel = 'TODAY',
    allSyncedLabel = 'All doses logged',
    markTakenLabel = 'Mark Taken',
    dateStr = '',
  } = params;
  const timing = nextDue ? getTargetEpochMillis(nextDue.doseTime) : null;
  const minsUntil = timing ? timing.minsUntil : null;
  const showCountdown = nextDue !== null && minsUntil !== null && minsUntil >= 0 && minsUntil <= 90;
  const progressPercent =
    totalCount > 0 ? Math.min(100, Math.max(0, Math.round((takenCount / totalCount) * 100))) : 0;
  const coachLine = buildGlanceCoachLine({
    nextDue,
    takenCount,
    totalCount,
    daysLeft,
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
 * Wave 3 Step 1 — The 2-Second Glance Widget.
 * 1 hero ring (remaining doses or countdown), 1 plain-English coach line, 1 Mark Taken action.
 */
export const GlanceWidget: React.FC<GlanceWidgetProps> = ({
  nextDue,
  takenCount,
  totalCount,
  daysLeft = null,
  onMarkTaken,
  nextDoseLabel = 'NEXT DOSE',
  todayLabel = 'TODAY',
  allSyncedLabel = 'All doses logged',
  markTakenLabel = 'Mark Taken',
}) => {
  const prefersReduced = useReducedMotion();
  const snapshot = computeGlanceWidgetSnapshot({
    nextDue,
    takenCount,
    totalCount,
    daysLeft,
    nextDoseLabel,
    todayLabel,
    allSyncedLabel,
    markTakenLabel,
  });

  const ringSize = 64;
  const strokeWidth = 6;
  const radius = (ringSize - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const ratio = snapshot.progressPercent / 100;
  const targetOffset = circumference * (1 - ratio);

  return (
    <motion.section
      initial={prefersReduced ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={prefersReduced ? { duration: 0 } : { type: 'spring', ...SPRING_CONFIG }}
      className="bg-[#FFFFFF] border border-[#E4E8E5] rounded-[16px] p-4 flex items-center justify-between gap-4"
      aria-label="Quick dose widget"
    >
      <div className="flex items-center gap-4 min-w-0">
        {/* 1 Hero Ring */}
        <div
          className="relative inline-flex items-center justify-center shrink-0 select-none"
          style={{ width: ringSize, height: ringSize }}
          role="img"
          aria-label={snapshot.showCountdown ? `${snapshot.minsUntil} minutes until next dose` : `${takenCount} of ${totalCount} doses taken`}
        >
          <svg width={ringSize} height={ringSize} className="-rotate-90">
            <circle
              cx={ringSize / 2}
              cy={ringSize / 2}
              r={radius}
              fill="none"
              stroke="#E4E8E5"
              strokeWidth={strokeWidth}
            />
            <motion.circle
              cx={ringSize / 2}
              cy={ringSize / 2}
              r={radius}
              fill="none"
              stroke={totalCount > 0 && takenCount === totalCount ? '#15803D' : '#0F6E63'}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeDasharray={circumference}
              initial={prefersReduced ? { strokeDashoffset: targetOffset } : { strokeDashoffset: circumference }}
              animate={{ strokeDashoffset: targetOffset }}
              transition={prefersReduced ? { duration: 0 } : { type: 'spring', ...SPRING_CONFIG }}
            />
          </svg>
          <div className="absolute inset-0 flex items-center justify-center">
            {snapshot.showCountdown && snapshot.minsUntil !== null ? (
              <RollingNumber
                value={snapshot.minsUntil}
                suffix="m"
                className="text-[15px] font-bold text-[#111817]"
              />
            ) : (
              <span className="text-[15px] font-bold text-[#111817] tabular-nums">
                <RollingNumber value={takenCount} />
                <span className="text-[#5A6B68] font-semibold">/{totalCount}</span>
              </span>
            )}
          </div>
        </div>

        {/* 1 Plain-English Coach Line */}
        <div className="min-w-0">
          <span className="ps-metric-label text-[#5A6B68] block">{snapshot.metricLabel}</span>
          <div className="text-[15px] font-semibold text-[#111817] leading-snug truncate mt-1">
            {snapshot.coachLine}
          </div>
        </div>
      </div>

      {/* 1 Primary Action */}
      {nextDue && (
        <motion.button
          type="button"
          whileTap={prefersReduced ? undefined : { scale: 0.96 }}
          transition={{ type: 'spring', ...SPRING_CONFIG }}
          onClick={() => onMarkTaken(nextDue)}
          className="h-12 px-4 bg-[#0F6E63] hover:bg-[#0B5A51] text-white rounded-[16px] text-[15px] font-semibold inline-flex items-center gap-2 shrink-0 transition-colors"
        >
          <Check className="w-5 h-5" strokeWidth={1.75} />
          <span>{markTakenLabel}</span>
        </motion.button>
      )}
    </motion.section>
  );
};
