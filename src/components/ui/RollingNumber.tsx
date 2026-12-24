import React, { useEffect, useState } from 'react';
import { useSpring, useReducedMotion } from 'motion/react';

export const SPRING_CONFIG = {
  stiffness: 340,
  damping: 28,
  mass: 0.9,
} as const;

interface RollingNumberProps {
  value: number;
  suffix?: string;
  prefix?: string;
  className?: string;
  decimals?: number;
}

/**
 * Spring-animated rolling numeric counter (`stiffness: 340, damping: 28, mass: 0.9`)
 * with mandatory `tabular-nums` for zero layout jitter.
 */
export const RollingNumber: React.FC<RollingNumberProps> = ({
  value,
  suffix = '',
  prefix = '',
  className = '',
  decimals = 0,
}) => {
  const prefersReduced = useReducedMotion();
  const spring = useSpring(value, SPRING_CONFIG);
  const [display, setDisplay] = useState<string>(() =>
    decimals > 0 ? value.toFixed(decimals) : String(Math.round(value))
  );

  useEffect(() => {
    if (prefersReduced) {
      setDisplay(decimals > 0 ? value.toFixed(decimals) : String(Math.round(value)));
      return;
    }
    spring.set(value);
  }, [value, spring, prefersReduced, decimals]);

  useEffect(() => {
    if (prefersReduced) return;
    const unsubscribe = spring.on('change', (latest) => {
      setDisplay(decimals > 0 ? latest.toFixed(decimals) : String(Math.round(latest)));
    });
    return () => unsubscribe();
  }, [spring, prefersReduced, decimals]);

  return (
    <span className={`tabular-nums ${className}`}>
      {prefix}
      {display}
      {suffix}
    </span>
  );
};
