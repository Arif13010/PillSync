import React from 'react';

export interface SafeAreaLayoutProps {
  children: React.ReactNode;
  edges?: Array<'top' | 'bottom'>;
  className?: string;
}

/**
 * Safe-area wrapper ensuring sticky headers, sheets, and footers clear
 * Android/iOS status bars and gesture navigation bars.
 */
export const SafeAreaLayout: React.FC<SafeAreaLayoutProps> = ({
  children,
  edges = ['top', 'bottom'],
  className = '',
}) => {
  const padTop = edges.includes('top') ? 'pt-[env(safe-area-inset-top)]' : '';
  const padBottom = edges.includes('bottom') ? 'pb-[env(safe-area-inset-bottom)]' : '';

  return (
    <div className={`bg-[#F7F8F6] text-[#111817] ${padTop} ${padBottom} ${className}`}>
      {children}
    </div>
  );
};
