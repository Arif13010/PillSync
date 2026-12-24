import React from 'react';
import { Check } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { SPRING_CONFIG } from './RollingNumber';

export interface CustomCheckboxProps {
  id?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  required?: boolean;
  disabled?: boolean;
  label: React.ReactNode;
  className?: string;
}

/**
 * Accessible custom #0F6E63 checkbox replacing browser-default blue inputs.
 */
export const CustomCheckbox: React.FC<CustomCheckboxProps> = ({
  id,
  checked,
  onChange,
  required = false,
  disabled = false,
  label,
  className = '',
}) => {
  const prefersReduced = useReducedMotion();

  return (
    <label
      htmlFor={id}
      className={`flex items-start gap-2 select-none ${
        disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
      } ${className}`}
    >
      <input
        id={id}
        type="checkbox"
        required={required}
        disabled={disabled}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="sr-only peer"
      />
      <motion.span
        aria-hidden="true"
        animate={
          prefersReduced
            ? undefined
            : { scale: checked ? [1, 1.08, 1] : 1 }
        }
        transition={{ type: 'spring', ...SPRING_CONFIG }}
        className={`mt-0.5 w-5 h-5 rounded-[6px] border-2 flex items-center justify-center shrink-0 transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-[#0F6E63] peer-focus-visible:outline-offset-2 ${
          checked
            ? 'bg-[#0F6E63] border-[#0F6E63] text-white'
            : 'bg-[#FFFFFF] border-[#5A6B68]/50'
        }`}
      >
        {checked && <Check className="w-3.5 h-3.5" strokeWidth={2.5} />}
      </motion.span>
      <span className="text-[14px] text-[#111817] leading-snug">{label}</span>
    </label>
  );
};
