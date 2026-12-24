import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { RollingNumber, SPRING_CONFIG } from './RollingNumber';

export type HeroRingTone = 'accent' | 'good' | 'warn' | 'danger';

export interface HeroRingProps {
  /** Normalized progress value from 0 to max */
  value: number;
  /** Maximum value representing a full ring (default 100) */
  max?: number;
  /** Diameter in px (default 184) */
  size?: number;
  /** Ring stroke thickness in px (default 14) */
  strokeWidth?: number;
  /** Semantic color tone; defaults to '#0F6E63' accent */
  tone?: HeroRingTone;
  /** Optional suffix for the rolling hero number (e.g., '%', 'd', 'm') */
  suffix?: string;
  /** Optional denominator rendered subtly next to value (e.g., '2/4') */
  denominator?: number;
  /** Uppercase eyebrow label rendered beneath the number */
  label: string;
  /** Optional accessible description override */
  ariaLabel?: string;
}

const TONE_HEX: Record<HeroRingTone, string> = {
  accent: '#0F6E63',
  good: '#15803D',
  warn: '#B45309',
  danger: '#B91C1C',
};

/**
 * Reusable spring-animated SVG Hero Ring (`stiffness: 340, damping: 28, mass: 0.9`).
 * Strictly renders one tabular hero number and one uppercase eyebrow label.
 */
export const HeroRing: React.FC<HeroRingProps> = ({
  value,
  max = 100,
  size = 184,
  strokeWidth = 14,
  tone = 'accent',
  suffix = '',
  denominator,
  label,
  ariaLabel,
}) => {
  const prefersReduced = useReducedMotion();
  const safeMax = Math.max(1, max);
  const ratio = Math.max(0, Math.min(1, value / safeMax));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const targetOffset = circumference * (1 - ratio);
  const strokeColor = TONE_HEX[tone];
  const isCompact = size < 100;

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0 select-none"
      style={{ width: size, height: size }}
      role="img"
      aria-label={ariaLabel || `${Math.round(value)}${denominator !== undefined ? ` of ${denominator}` : suffix} ${label}`}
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
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={
            prefersReduced
              ? { strokeDashoffset: targetOffset }
              : { strokeDashoffset: circumference }
          }
          animate={{ strokeDashoffset: targetOffset }}
          transition={
            prefersReduced ? { duration: 0 } : { type: 'spring', ...SPRING_CONFIG }
          }
        />
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
        {denominator !== undefined ? (
          <div
            className={`${
              isCompact ? 'text-[15px] font-bold' : 'ps-hero-metric'
            } text-[#111817] flex items-baseline tabular-nums`}
          >
            <RollingNumber value={value} />
            <span
              className={`${
                isCompact ? 'text-[13px]' : 'text-[22px]'
              } font-semibold text-[#5A6B68] ml-0.5`}
            >
              /{denominator}
            </span>
          </div>
        ) : (
          <RollingNumber
            value={value}
            suffix={suffix}
            className={`${
              isCompact ? 'text-[15px] font-bold' : 'ps-hero-metric'
            } text-[#111817]`}
          />
        )}
        {!isCompact && label && (
          <span className="ps-metric-label text-[#5A6B68] mt-2">{label}</span>
        )}
      </div>
    </div>
  );
};
