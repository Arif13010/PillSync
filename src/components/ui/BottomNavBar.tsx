import React from 'react';
import { AlarmClock, Camera, Home, Pill } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { SPRING_CONFIG } from './RollingNumber';

export type BottomNavTab = 'home' | 'prescriptions' | 'scan' | 'reminders';

interface BottomNavBarProps {
  activeTab: BottomNavTab;
  onSelectHome: () => void;
  onSelectRefill: () => void;
  onSelectScan: () => void;
  onSelectSchedule: () => void;
}

const ITEMS: Array<{
  key: BottomNavTab;
  label: string;
  ariaLabel: string;
  Icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}> = [
  { key: 'home', label: 'Today', ariaLabel: 'Today', Icon: Home },
  { key: 'prescriptions', label: 'Refill', ariaLabel: 'Refill', Icon: Pill },
  { key: 'scan', label: 'Scan', ariaLabel: 'Scan Prescription', Icon: Camera },
  { key: 'reminders', label: 'Schedule', ariaLabel: 'Schedule', Icon: AlarmClock },
];

/**
 * Single-active-state bottom navigation bar.
 * Exactly one tab is highlighted in #0F6E63 at any moment.
 */
export const BottomNavBar: React.FC<BottomNavBarProps> = ({
  activeTab,
  onSelectHome,
  onSelectRefill,
  onSelectScan,
  onSelectSchedule,
}) => {
  const prefersReduced = useReducedMotion();

  const handlers: Record<BottomNavTab, () => void> = {
    home: onSelectHome,
    prescriptions: onSelectRefill,
    scan: onSelectScan,
    reminders: onSelectSchedule,
  };

  return (
    <nav
      aria-label="Primary navigation"
      className="relative w-full bg-[#FFFFFF] border-t border-[#E4E8E5] pb-[env(safe-area-inset-bottom)] z-30 shrink-0"
    >
      <div className="h-16 grid grid-cols-4 items-center px-2">
        {ITEMS.map(({ key, label, ariaLabel, Icon }) => {
          const isActive = activeTab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={handlers[key]}
              title={ariaLabel}
              aria-label={ariaLabel}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center py-2 transition-colors ${
                isActive ? 'text-[#0F6E63]' : 'text-[#5A6B68] hover:text-[#111817]'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="ps-nav-active-indicator"
                  transition={prefersReduced ? { duration: 0 } : { type: 'spring', ...SPRING_CONFIG }}
                  className="absolute top-0 w-8 h-0.5 rounded-[9999px] bg-[#0F6E63]"
                />
              )}
              <Icon className="w-6 h-6" strokeWidth={1.75} />
              <span className="text-[11px] font-semibold tracking-[0.02em] mt-1">
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
