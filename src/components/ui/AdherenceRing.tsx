import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { RollingNumber, SPRING_CONFIG } from './RollingNumber';

interface AdherenceRingProps {
  taken: number;
  total: number;
  size?: number;
  strokeWidth?: number;
  mode?: 'fraction' | 'percent';
  label?: string;
}

/**
 * Hero adherence gauge paired with spring-physics stroke and rolling counter.
 * Strictly encodes semantic state: #15803D (on track), #B45309 (due soon), #B91C1C (missed).
 */
export const AdherenceRing: React.FC<AdherenceRingProps> = ({
  taken,
  total,
  size = 184,
  strokeWidth = 14,
  mode = 'fraction',
  label = 'TODAY ADHERENCE',
}) => {
  const prefersReduced = useReducedMotion();
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const ratio = total > 0 ? Math.max(0, Math.min(1, taken / total)) : 0;
  const percent = Math.round(ratio * 100);
  const targetOffset = circumference * (1 - ratio);

  const strokeColor =
    total === 0
      ? '#0F6E63'
      : percent >= 80
      ? '#15803D'
      : percent >= 50
      ? '#B45309'
      : '#B91C1C';

  const trackColor = '#E4E8E5';

  return (
    <div
      className="relative inline-flex items-center justify-center select-none"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`${taken} of ${total} doses taken (${percent}%)`}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={trackColor}
          strokeWidth={strokeWidth}
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={prefersReduced ? { strokeDashoffset: targetOffset } : { strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: targetOffset }}
          transition={prefersReduced ? { duration: 0 } : { type: 'spring', ...SPRING_CONFIG }}
        />
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-4">
        {mode === 'percent' ? (
          <RollingNumber value={percent} suffix="%" className="ps-hero-metric text-[#111817]" />
        ) : (
          <div className="ps-hero-metric text-[#111817] flex items-baseline">
            <RollingNumber value={taken} />
            <span className="text-[24px] font-semibold text-[#5A6B68] ml-1">/{total}</span>
          </div>
        )}
        <span className="ps-metric-label text-[#5A6B68] mt-2">{label}</span>
      </div>
    </div>
  );
};
