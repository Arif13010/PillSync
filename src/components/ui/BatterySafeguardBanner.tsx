import React from 'react';
import { BellOff } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { SPRING_CONFIG } from './RollingNumber';

export interface BatterySafeguardBannerProps {
  /** Strictly true only when active scheduled reminders exist (never contradicts 0/0 empty shelf) */
  hasActiveReminders: boolean;
  visible: boolean;
  onAction: () => void;
  actionLabel?: string;
}

/**
 * Battery-saver / alerts-paused safeguard banner using exact DESIGN.md copy.
 * Wraps cleanly at 360px with zero truncation.
 */
export const BatterySafeguardBanner: React.FC<BatterySafeguardBannerProps> = ({
  hasActiveReminders,
  visible,
  onAction,
  actionLabel = 'Keep Alarms Loud',
}) => {
  const prefersReduced = useReducedMotion();

  if (!hasActiveReminders || !visible) {
    return null;
  }

  return (
    <motion.div
      initial={prefersReduced ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={prefersReduced ? { duration: 0 } : { type: 'spring', ...SPRING_CONFIG }}
      className="p-4 bg-[#FEF3C7] border border-[#B45309]/25 rounded-[16px] space-y-2"
      role="alert"
    >
      <div className="flex items-center gap-2 text-[#B45309]">
        <BellOff className="w-5 h-5 shrink-0" strokeWidth={1.75} />
        <span className="ps-metric-label">ALERTS PAUSED</span>
      </div>
      <p className="ps-body-brief text-[#111817] break-words">
        Your phone&apos;s battery saver will silence tonight&apos;s 9:00 PM alert. You set
        persistent alarms so doses don&apos;t slip — tap to keep them loud.
      </p>
      <button
        type="button"
        onClick={onAction}
        className="w-full sm:w-auto h-10 px-4 bg-[#0F6E63] hover:bg-[#0B5A51] text-white rounded-[16px] text-[14px] font-semibold transition-colors"
      >
        {actionLabel}
      </button>
    </motion.div>
  );
};
