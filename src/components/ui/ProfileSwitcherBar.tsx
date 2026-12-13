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
      <Users className="w-5 h-5 text-[#5F6B64] shrink-0" strokeWidth={1.75} />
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
                ? 'bg-[#0F766E] border-[#0F766E] text-white'
                : 'bg-[#FFFFFF] border-[#E3E7E4] text-[#5F6B64] hover:border-[#0F766E] hover:text-[#111613]'
            }`}
          >
            {prof.name}
          </button>
        );
      })}
    </div>
  );
};
