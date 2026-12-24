import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { RollingNumber, SPRING_CONFIG } from './RollingNumber';

interface RefillRunwayGaugeProps {
  daysRemaining: number;
  totalDays?: number;
  size?: number;
  strokeWidth?: number;
  hero?: boolean;
  daysLeftLabel?: string;
}

/**
 * Circular supply gauge encoding refill urgency:
 * >10d = #15803D, 4-10d = #B45309, <=3d = #B91C1C.
 */
export const RefillRunwayGauge: React.FC<RefillRunwayGaugeProps> = ({
  daysRemaining,
  totalDays = 30,
  size = 64,
  strokeWidth = 6,
  hero = false,
  daysLeftLabel = 'DAYS LEFT',
}) => {
  const prefersReduced = useReducedMotion();
  const safeDays = Math.max(0, Math.round(daysRemaining));
  const safeTotal = Math.max(1, totalDays);
  const ratio = Math.max(0, Math.min(1, safeDays / safeTotal));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const targetOffset = circumference * (1 - ratio);

  const color =
    safeDays > 10 ? '#15803D' : safeDays >= 4 ? '#B45309' : '#B91C1C';

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0 select-none"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`${safeDays} days of supply remaining`}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#E4E8E5"
          strokeWidth={strokeWidth}
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={prefersReduced ? { strokeDashoffset: targetOffset } : { strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: targetOffset }}
          transition={prefersReduced ? { duration: 0 } : { type: 'spring', ...SPRING_CONFIG }}
        />
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        {hero ? (
          <>
            <RollingNumber value={safeDays} suffix="d" className="ps-hero-metric text-[#111817]" />
            <span className="ps-metric-label text-[#5A6B68] mt-1">{daysLeftLabel}</span>
          </>
        ) : (
          <RollingNumber
            value={safeDays}
            suffix="d"
            className="text-[15px] font-bold text-[#111817]"
          />
        )}
      </div>
    </div>
  );
};
