import React from 'react';
import { AlertCircle, CheckCircle2, Info } from 'lucide-react';

export type CoachLineTone = 'neutral' | 'good' | 'warn' | 'danger';

export interface CoachLineProps {
  children: React.ReactNode;
  tone?: CoachLineTone;
  centered?: boolean;
  showIcon?: boolean;
  className?: string;
}

const TONE_CLASS: Record<CoachLineTone, string> = {
  neutral: 'text-[#5A6B68]',
  good: 'text-[#15803D]',
  warn: 'text-[#B45309]',
  danger: 'text-[#B91C1C]',
};

/**
 * Plain-English 1-sentence Medication Coach verdict paired beneath every HeroRing.
 */
export const CoachLine: React.FC<CoachLineProps> = ({
  children,
  tone = 'neutral',
  centered = true,
  showIcon = false,
  className = '',
}) => {
  const Icon =
    tone === 'good'
      ? CheckCircle2
      : tone === 'warn' || tone === 'danger'
      ? AlertCircle
      : Info;

  return (
    <p
      className={`ps-body-brief ${
        centered ? 'text-center justify-center' : 'text-left justify-start'
      } ${
        showIcon ? 'inline-flex items-start gap-2' : 'block'
      } ${tone === 'neutral' ? 'text-[#111817]' : TONE_CLASS[tone]} ${className}`}
    >
      {showIcon && (
        <Icon
          className={`w-5 h-5 shrink-0 mt-0.5 ${TONE_CLASS[tone]}`}
          strokeWidth={1.75}
        />
      )}
      <span>{children}</span>
    </p>
  );
};
