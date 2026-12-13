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
}

function getMinutesUntil(hhmm: string): number | null {
  const [hStr, mStr] = hhmm.split(':');
  const h = parseInt(hStr, 10);
  const m = parseInt(mStr, 10);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  const now = new Date();
  const target = new Date(now);
  target.setHours(h, m, 0, 0);
  return Math.round((target.getTime() - now.getTime()) / 60000);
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
}) => {
  const prefersReduced = useReducedMotion();
  const minsUntil = nextDue ? getMinutesUntil(nextDue.doseTime) : null;
  const showCountdown = nextDue !== null && minsUntil !== null && minsUntil >= 0 && minsUntil <= 90;

  return (
    <motion.section
      initial={prefersReduced ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={prefersReduced ? { duration: 0 } : { type: 'spring', ...SPRING_CONFIG }}
      className="bg-[#FFFFFF] border border-[#E3E7E4] rounded-[16px] p-4 flex items-center justify-between gap-4"
      aria-label="Quick dose widget"
    >
      <div className="min-w-0">
        {showCountdown ? (
          <>
            <span className="ps-metric-label text-[#5F6B64] block">NEXT DOSE</span>
            <div className="ps-hero-metric text-[#111613] mt-1">
              <RollingNumber value={minsUntil} suffix="m" />
            </div>
            <div className="text-[15px] text-[#5F6B64] truncate mt-1">
              {nextDue.medicineName}
            </div>
          </>
        ) : (
          <>
            <span className="ps-metric-label text-[#5F6B64] block">TODAY</span>
            <div className="ps-hero-metric text-[#111613] mt-1 flex items-baseline">
              <RollingNumber value={takenCount} />
              <span className="text-[24px] font-semibold text-[#5F6B64] ml-1">
                /{totalCount}
              </span>
            </div>
            <div className="text-[15px] text-[#5F6B64] truncate mt-1">
              {nextDue ? nextDue.medicineName : 'All doses synced'}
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
          <span>Mark Taken</span>
        </motion.button>
      )}
    </motion.section>
  );
};
