import React, { useEffect, useState } from 'react';
import { Clock, X } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import type { MealTimesConfig } from '../services/db';
import { SPRING_CONFIG } from './ui/RollingNumber';

interface MealAnchorsSheetProps {
  isOpen: boolean;
  mealTimes: MealTimesConfig;
  onClose: () => void;
  onSave: (nextMealTimes: MealTimesConfig) => Promise<void>;
}

const SLOTS: Array<{ key: keyof MealTimesConfig; label: string; hint: string }> = [
  { key: 'breakfast', label: 'Breakfast', hint: 'Morning doses' },
  { key: 'lunch', label: 'Lunch', hint: 'Afternoon doses' },
  { key: 'dinner', label: 'Dinner', hint: 'Evening doses' },
  { key: 'bedtime', label: 'Bedtime', hint: 'Night doses' },
];

/**
 * Dedicated sub-screen/sheet for editing Meal-Synced Schedule Anchors
 * so the Reminders tab keeps strictly one job.
 */
export const MealAnchorsSheet: React.FC<MealAnchorsSheetProps> = ({
  isOpen,
  mealTimes,
  onClose,
  onSave,
}) => {
  const prefersReduced = useReducedMotion();
  const [draft, setDraft] = useState<MealTimesConfig>({ ...mealTimes });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setDraft({ ...mealTimes });
    }
  }, [isOpen, mealTimes]);

  if (!isOpen) return null;

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(draft);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#111817]/40"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Meal-synced schedule anchors"
    >
      <motion.div
        initial={prefersReduced ? false : { y: '100%' }}
        animate={{ y: 0 }}
        transition={prefersReduced ? { duration: 0 } : { type: 'spring', ...SPRING_CONFIG }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-[#F7F8F6] border-t border-[#E4E8E5] rounded-t-[16px] px-4 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-[#111817] space-y-4"
      >
        <div className="w-10 h-1 bg-[#E4E8E5] rounded-[9999px] mx-auto" aria-hidden="true" />

        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <span className="ps-metric-label text-[#5A6B68] block">SCHEDULE ANCHORS</span>
            <h3 className="text-[17px] font-semibold text-[#111817] mt-1">Meal &amp; Sleep Times</h3>
            <p className="text-[14px] text-[#5A6B68] mt-1">
              Meal-based reminders shift automatically when you update these times.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-[9999px] bg-[#FFFFFF] border border-[#E4E8E5] text-[#5A6B68] hover:text-[#111817] flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5" strokeWidth={1.75} />
          </button>
        </div>

        <div className="bg-[#FFFFFF] border border-[#E4E8E5] rounded-[16px] divide-y divide-[#E4E8E5]">
          {SLOTS.map((slot) => (
            <div key={slot.key} className="p-4 flex items-center justify-between gap-4">
              <div className="flex items-center gap-2 min-w-0">
                <Clock className="w-5 h-5 text-[#0F6E63] shrink-0" strokeWidth={1.75} />
                <div>
                  <div className="text-[15px] font-semibold text-[#111817]">{slot.label}</div>
                  <div className="text-[12px] text-[#5A6B68]">{slot.hint}</div>
                </div>
              </div>
              <input
                type="time"
                value={draft[slot.key]}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, [slot.key]: e.target.value }))
                }
                className="h-10 px-3 bg-[#F7F8F6] border border-[#E4E8E5] rounded-[16px] text-[15px] font-semibold text-[#0F6E63] tabular-nums focus:bg-[#FFFFFF] focus:border-[#0F6E63] focus:outline-none"
              />
            </div>
          ))}
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="w-full h-12 bg-[#0F6E63] hover:bg-[#0B5A51] disabled:opacity-60 text-white rounded-[16px] text-[15px] font-semibold transition-colors"
        >
          {saving ? 'Updating Reminders…' : 'Save & Update Reminders'}
        </button>
      </motion.div>
    </div>
  );
};
