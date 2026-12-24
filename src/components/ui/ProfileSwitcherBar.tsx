import React from 'react';
import { Users } from 'lucide-react';
import type { PatientProfile } from '../../services/db';

interface ProfileSwitcherBarProps {
  profiles: PatientProfile[];
  selectedProfileId: string;
  onSelectProfile: (profileId: string) => void;
}

/**
 * Compact horizontal family profile switcher rendered when multiple profiles exist.
 */
export const ProfileSwitcherBar: React.FC<ProfileSwitcherBarProps> = ({
  profiles,
  selectedProfileId,
  onSelectProfile,
}) => {
  if (profiles.length <= 1) return null;

  return (
    <div
      className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar"
      role="tablist"
      aria-label="Family profile switcher"
    >
      <Users className="w-5 h-5 text-[#5A6B68] shrink-0" strokeWidth={1.75} />
      {profiles.map((prof) => {
        const active = prof.id === selectedProfileId;
        return (
          <button
            key={prof.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onSelectProfile(prof.id)}
            className={`h-8 px-3 rounded-[999px] text-[13px] font-semibold border shrink-0 transition-colors ${
              active
                ? 'bg-[#0F6E63] border-[#0F6E63] text-white'
                : 'bg-[#FFFFFF] border-[#E4E8E5] text-[#5A6B68] hover:border-[#0F6E63] hover:text-[#111817]'
            }`}
          >
            {prof.name}
          </button>
        );
      })}
    </div>
  );
};
