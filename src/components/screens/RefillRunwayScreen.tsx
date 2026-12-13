import React from 'react';
import { Camera, FileText, Plus, Settings, Trash2 } from 'lucide-react';
import type {
  PatientProfile,
  StoredMedicine,
  StoredPrescription,
} from '../../services/db';
import {
  buildRefillBrief,
  summarizeBottleSupply,
} from '../../utils/briefGenerator';
import { RefillRunwayGauge } from '../ui/RefillRunwayGauge';
import { ProfileSwitcherBar } from '../ui/ProfileSwitcherBar';

export interface RefillRunwayScreenProps {
  langCode: string;
  profiles: PatientProfile[];
  selectedProfileId: string;
  onSelectProfile: (profileId: string) => void;
  medicines: StoredMedicine[];
  prescriptions: StoredPrescription[];
  t: (key: string) => string;
  onOpenScan: () => void;
  onOpenSettings: () => void;
  onRefillBottle: (medicineId: string, totalPills: number) => void;
  onViewPrescription: (rx: StoredPrescription) => void;
  onDeletePrescription: (rxId: string) => void;
}

/**
 * Refill Runway & Bottles Screen — 1 Hero RefillRunwayGauge paired with a Plain-English Refill Brief,
 * per-bottle supply gauges, and saved prescription scans.
 */
export const RefillRunwayScreen: React.FC<RefillRunwayScreenProps> = ({
  langCode,
  profiles,
  selectedProfileId,
  onSelectProfile,
  medicines,
  prescriptions,
  t,
  onOpenScan,
  onOpenSettings,
  onRefillBottle,
  onViewPrescription,
  onDeletePrescription,
}) => {
  const scopedPrescriptions = selectedProfileId
    ? prescriptions.filter((p) => p.profileId === selectedProfileId)
    : prescriptions;
  const confirmedMeds = medicines.filter(
    (m) => m.confirmed && (!selectedProfileId || m.profileId === selectedProfileId)
  );
  const bottleSummaries = confirmedMeds
    .map((m) => summarizeBottleSupply(m, langCode))
    .sort((a, b) => a.daysRemaining - b.daysRemaining);
  const lowestSupply = bottleSummaries[0] || null;

  return (
    <div className="flex-1 flex flex-col bg-[#F6F7F5] overflow-y-auto">
      <div className="px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-2 bg-[#F6F7F5] flex items-center justify-between gap-2 shrink-0">
        <div>
          <span className="ps-metric-label text-[#5F6B64] block">{t('supplyBottlesTitle')}</span>
          <h1 className="ps-screen-title text-[#111613]">{t('refillRunwayTitle')}</h1>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={onOpenScan}
            className="h-10 px-4 bg-[#0F766E] hover:bg-[#0D655E] text-white rounded-[12px] flex items-center gap-1.5 text-[14px] font-semibold"
          >
            <Plus className="w-5 h-5" strokeWidth={1.75} />
            <span>{t('scanShortCta')}</span>
          </button>
          <button
            onClick={onOpenSettings}
            className="w-10 h-10 rounded-[12px] bg-[#FFFFFF] border border-[#E3E7E4] text-[#5F6B64] hover:text-[#0F766E] flex items-center justify-center"
            title="Settings"
            aria-label="Settings"
          >
            <Settings className="w-5 h-5" strokeWidth={1.75} />
          </button>
        </div>
      </div>

      <div className="p-4 space-y-4 flex-1">
        <ProfileSwitcherBar
          profiles={profiles}
          selectedProfileId={selectedProfileId}
          onSelectProfile={onSelectProfile}
        />

        {bottleSummaries.length === 0 && scopedPrescriptions.length === 0 ? (
          <div className="bg-[#FFFFFF] border border-[#E3E7E4] rounded-[16px] p-6 text-center space-y-6">
            <div className="flex justify-center">
              <RefillRunwayGauge
                daysRemaining={0}
                totalDays={30}
                size={140}
                strokeWidth={12}
                hero
                daysLeftLabel={t('daysLeftLabel')}
              />
            </div>
            <p className="ps-body-brief text-[#5F6B64] max-w-xs mx-auto">
              {t('emptyShelfBrief')}
            </p>
            <button
              type="button"
              onClick={onOpenScan}
              className="w-full h-12 bg-[#0F766E] hover:bg-[#0D655E] text-white rounded-[12px] text-[15px] font-semibold inline-flex items-center justify-center gap-2"
            >
              <Camera className="w-5 h-5" strokeWidth={1.75} />
              <span>{t('scanPrescriptionCta')}</span>
            </button>
          </div>
        ) : (
          <>
            {/* Hero Supply Gauge + Plain-English Refill Brief */}
            {lowestSupply && (
              <section className="bg-[#FFFFFF] border border-[#E3E7E4] rounded-[16px] p-6 flex flex-col items-center text-center space-y-4">
                <RefillRunwayGauge
                  daysRemaining={lowestSupply.daysRemaining}
                  totalDays={Math.max(14, Math.ceil(lowestSupply.totalPills / lowestSupply.pillsPerDay))}
                  size={172}
                  strokeWidth={14}
                  hero
                  daysLeftLabel={t('daysLeftLabel')}
                />
                <p className="ps-body-brief text-[#111613] max-w-sm">
                  {buildRefillBrief(lowestSupply, langCode)}
                </p>
              </section>
            )}

            {/* Bottle Supply Gauges */}
            {bottleSummaries.length > 0 && (
              <div className="space-y-2">
                <h2 className="ps-metric-label text-[#5F6B64] px-1">{t('activeBottlesTitle')}</h2>
                {bottleSummaries.map((item) => {
                  const badgeCls =
                    item.urgency === 'on_track'
                      ? 'bg-[#E9F7EE] text-[#16A34A]'
                      : item.urgency === 'approaching'
                      ? 'bg-[#FEF5E6] text-[#D97706]'
                      : 'bg-[#FDECEC] text-[#DC2626]';
                  return (
                    <div
                      key={item.medicine.id}
                      className="bg-[#FFFFFF] border border-[#E3E7E4] rounded-[16px] p-4 flex items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-4 min-w-0">
                        <RefillRunwayGauge
                          daysRemaining={item.daysRemaining}
                          totalDays={Math.max(14, Math.ceil(item.totalPills / item.pillsPerDay))}
                        />
                        <div className="min-w-0">
                          <div className="ps-section-header text-[#111613] truncate">
                            {item.medicine.name}
                          </div>
                          <div className="text-[13px] text-[#5F6B64] tabular-nums mt-0.5">
                            {item.remainingPills}/{item.totalPills} {t('pillsLeftLabel')}
                          </div>
                          <span
                            className={`inline-block mt-1 px-2 py-0.5 rounded-[999px] text-[12px] font-semibold ${badgeCls}`}
                          >
                            {item.urgency === 'on_track'
                              ? t('statusOnTrack')
                              : item.urgency === 'approaching'
                              ? t('statusRefillApproaching')
                              : t('statusRefillCritical')}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => onRefillBottle(item.medicine.id, item.totalPills)}
                        className="h-10 px-3 bg-[#F6F7F5] border border-[#E3E7E4] hover:border-[#0F766E] text-[#0F766E] rounded-[12px] text-[13px] font-semibold shrink-0"
                      >
                        {t('refillCta')}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Saved Prescriptions List */}
            {scopedPrescriptions.length > 0 && (
              <div className="space-y-2">
                <h2 className="ps-metric-label text-[#5F6B64] px-1">
                  {t('savedPrescriptionsTitle')}
                </h2>
                {scopedPrescriptions.map((rx) => {
                  const rxMeds = medicines.filter((m) => m.prescriptionId === rx.id);
                  return (
                    <div
                      key={rx.id}
                      onClick={() => onViewPrescription(rx)}
                      className="p-4 bg-[#FFFFFF] border border-[#E3E7E4] hover:border-[#0F766E] rounded-[16px] flex items-center gap-4 cursor-pointer"
                    >
                      <div className="w-12 h-12 rounded-[12px] bg-[#F6F7F5] border border-[#E3E7E4] text-[#0F766E] flex items-center justify-center shrink-0">
                        <FileText className="w-5 h-5" strokeWidth={1.75} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="ps-section-header text-[#111613] truncate">
                          {rx.doctorName || 'Doctor Prescription'}
                        </div>
                        <div className="text-[13px] text-[#5F6B64] tabular-nums">
                          {rx.prescriptionDate} · {rxMeds.length}{' '}
                          {rxMeds.length === 1 ? 'bottle' : 'bottles'}
                        </div>
                      </div>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeletePrescription(rx.id);
                        }}
                        className="p-2 text-[#5F6B64] hover:text-[#DC2626] rounded-[12px]"
                        title="Delete Prescription"
                        aria-label="Delete Prescription"
                      >
                        <Trash2 className="w-5 h-5" strokeWidth={1.75} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      <div className="px-4 py-3 bg-[#F6F7F5] border-t border-[#E3E7E4] shrink-0 text-[12px] text-[#5F6B64] text-center">
        {t('medicalDisclaimer')}
      </div>
    </div>
  );
};
