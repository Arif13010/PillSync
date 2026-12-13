import React from 'react';
import { Check } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { StoredReminder } from '../services/db';
import { RollingNumber, SPRING_CONFIG } from './ui/RollingNumber';

interface GlanceWidgetProps {
  nextDue: StoredReminder | null;
  takenCount: number;
  totalCount: number;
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

export function computeGlanceWidgetSnapshot(params: {
  nextDue: StoredReminder | null;
  takenCount: number;
  totalCount: number;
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
    nextDoseLabel = 'NEXT DOSE',
    todayLabel = 'TODAY',
    allSyncedLabel = 'All doses synced',
    markTakenLabel = 'Mark Taken',
    dateStr = '',
  } = params;
  const timing = nextDue ? getTargetEpochMillis(nextDue.doseTime) : null;
  const minsUntil = timing ? timing.minsUntil : null;
  const showCountdown = nextDue !== null && minsUntil !== null && minsUntil >= 0 && minsUntil <= 90;

  return {
    minsUntil,
    nextDoseEpochMillis: showCountdown && timing ? timing.targetEpochMillis : 0,
    showCountdown,
    metricLabel: showCountdown ? nextDoseLabel : todayLabel,
    heroValue: showCountdown ? `${minsUntil}m` : `${takenCount}/${totalCount}`,
    subtitle: nextDue ? nextDue.medicineName : allSyncedLabel,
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
 * Stage 2 — The 2-Second Glance Widget.
 * Strictly 1 hero number (countdown or adherence count) and 1 primary action (Mark Taken).
 */
export const GlanceWidget: React.FC<GlanceWidgetProps> = ({
  nextDue,
  takenCount,
  totalCount,
  onMarkTaken,
  nextDoseLabel = 'NEXT DOSE',
  todayLabel = 'TODAY',
  allSyncedLabel = 'All doses synced',
  markTakenLabel = 'Mark Taken',
}) => {
  const prefersReduced = useReducedMotion();
  const snapshot = computeGlanceWidgetSnapshot({
    nextDue,
    takenCount,
    totalCount,
    nextDoseLabel,
    todayLabel,
    allSyncedLabel,
    markTakenLabel,
  });

  return (
    <motion.section
      initial={prefersReduced ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={prefersReduced ? { duration: 0 } : { type: 'spring', ...SPRING_CONFIG }}
      className="bg-[#FFFFFF] border border-[#E3E7E4] rounded-[16px] p-4 flex items-center justify-between gap-4"
      aria-label="Quick dose widget"
    >
      <div className="min-w-0">
        {snapshot.showCountdown && snapshot.minsUntil !== null ? (
          <>
            <span className="ps-metric-label text-[#5F6B64] block">{nextDoseLabel}</span>
            <div className="ps-hero-metric text-[#111613] mt-1">
              <RollingNumber value={snapshot.minsUntil} suffix="m" />
            </div>
            <div className="text-[15px] text-[#5F6B64] truncate mt-1">
              {snapshot.subtitle}
            </div>
          </>
        ) : (
          <>
            <span className="ps-metric-label text-[#5F6B64] block">{todayLabel}</span>
            <div className="ps-hero-metric text-[#111613] mt-1 flex items-baseline">
              <RollingNumber value={takenCount} />
              <span className="text-[24px] font-semibold text-[#5F6B64] ml-1">
                /{totalCount}
              </span>
            </div>
            <div className="text-[15px] text-[#5F6B64] truncate mt-1">
              {snapshot.subtitle}
            </div>
          </>
        )}
      </div>

      {nextDue && (
        <motion.button
          type="button"
          whileTap={prefersReduced ? undefined : { scale: 0.96 }}
          transition={{ type: 'spring', ...SPRING_CONFIG }}
          onClick={() => onMarkTaken(nextDue)}
          className="h-12 px-4 bg-[#0F766E] hover:bg-[#0D655E] text-white rounded-[12px] text-[15px] font-semibold inline-flex items-center gap-2 shrink-0 transition-colors"
        >
          <Check className="w-5 h-5" strokeWidth={1.75} />
          <span>{markTakenLabel}</span>
        </motion.button>
      )}
    </motion.section>
  );
};
