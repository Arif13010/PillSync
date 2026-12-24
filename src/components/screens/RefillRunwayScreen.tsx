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
import { CoachLine } from '../ui/CoachLine';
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
 * Refill Runway & Bottles Screen — 1 Hero RefillRunwayGauge paired with a Plain-English Coach Verdict,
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
    <div className="flex-1 flex flex-col bg-[#F7F8F6] overflow-y-auto">
      <div className="px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-2 bg-[#F7F8F6] flex items-center justify-between gap-4 shrink-0">
        <div className="min-w-0">
          <span className="ps-metric-label text-[#5A6B68] block">{t('supplyBottlesTitle')}</span>
          <h1 className="ps-screen-title text-[#111817] truncate mt-1">{t('refillRunwayTitle')}</h1>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenScan}
            className="h-10 px-4 bg-[#0F6E63] hover:bg-[#0B5A51] text-white rounded-[16px] flex items-center gap-2 text-[14px] font-semibold"
          >
            <Plus className="w-5 h-5" strokeWidth={1.75} />
            <span>{t('scanShortCta')}</span>
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="w-10 h-10 rounded-[16px] bg-[#FFFFFF] border border-[#E4E8E5] text-[#5A6B68] hover:text-[#0F6E63] flex items-center justify-center"
            title="Settings"
            aria-label="Settings"
          >
            <Settings className="w-5 h-5" strokeWidth={1.75} />
          </button>
        </div>
      </div>

      <div className="p-4 pb-6 space-y-4 flex-1">
        <ProfileSwitcherBar
          profiles={profiles}
          selectedProfileId={selectedProfileId}
          onSelectProfile={onSelectProfile}
        />

        {bottleSummaries.length === 0 && scopedPrescriptions.length === 0 ? (
          <div className="bg-[#FFFFFF] border border-[#E4E8E5] rounded-[16px] p-6 text-center space-y-6">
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
            <p className="ps-body-brief text-[#5A6B68] max-w-xs mx-auto">
              {t('emptyShelfBrief')}
            </p>
            <button
              type="button"
              onClick={onOpenScan}
              className="w-full h-12 bg-[#0F6E63] hover:bg-[#0B5A51] text-white rounded-[16px] text-[15px] font-semibold inline-flex items-center justify-center gap-2"
            >
              <Camera className="w-5 h-5" strokeWidth={1.75} />
              <span>{t('scanPrescriptionCta')}</span>
            </button>
          </div>
        ) : (
          <>
            {/* Hero Supply Gauge + Plain-English Refill Coach Verdict */}
            {lowestSupply && (
              <section className="bg-[#FFFFFF] border border-[#E4E8E5] rounded-[16px] p-6 flex flex-col items-center text-center space-y-4">
                <RefillRunwayGauge
                  daysRemaining={lowestSupply.daysRemaining}
                  totalDays={Math.max(14, Math.ceil(lowestSupply.totalPills / lowestSupply.pillsPerDay))}
                  size={172}
                  strokeWidth={14}
                  hero
                  daysLeftLabel={t('daysLeftLabel')}
                />
                <CoachLine
                  tone={
                    lowestSupply.urgency === 'on_track'
                      ? 'good'
                      : lowestSupply.urgency === 'approaching'
                      ? 'warn'
                      : 'danger'
                  }
                  className="max-w-sm"
                >
                  {buildRefillBrief(lowestSupply, langCode)}
                </CoachLine>
              </section>
            )}

            {/* Bottle Supply Gauges */}
            {bottleSummaries.length > 0 && (
              <div className="space-y-2">
                <h2 className="ps-metric-label text-[#5A6B68] px-1">{t('activeBottlesTitle')}</h2>
                {bottleSummaries.map((item) => {
                  const badgeCls =
                    item.urgency === 'on_track'
                      ? 'bg-[#DCFCE7] text-[#15803D]'
                      : item.urgency === 'approaching'
                      ? 'bg-[#FEF3C7] text-[#B45309]'
                      : 'bg-[#FEE2E2] text-[#B91C1C]';
                  return (
                    <div
                      key={item.medicine.id}
                      className="bg-[#FFFFFF] border border-[#E4E8E5] rounded-[16px] p-4 flex items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-4 min-w-0">
                        <RefillRunwayGauge
                          daysRemaining={item.daysRemaining}
                          totalDays={Math.max(14, Math.ceil(item.totalPills / item.pillsPerDay))}
                        />
                        <div className="min-w-0">
                          <div className="ps-section-header text-[#111817] truncate">
                            {item.medicine.name}
                          </div>
                          <div className="text-[13px] text-[#5A6B68] tabular-nums mt-1">
                            {item.remainingPills}/{item.totalPills} {t('pillsLeftLabel')}
                          </div>
                          <span
                            className={`inline-block mt-1 px-2 py-0.5 rounded-[9999px] text-[11px] font-semibold ${badgeCls}`}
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
                        className="h-10 px-4 bg-[#F7F8F6] border border-[#E4E8E5] hover:border-[#0F6E63] text-[#0F6E63] rounded-[16px] text-[13px] font-semibold shrink-0"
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
                <h2 className="ps-metric-label text-[#5A6B68] px-1">
                  {t('savedPrescriptionsTitle')}
                </h2>
                {scopedPrescriptions.map((rx) => {
                  const rxMeds = medicines.filter((m) => m.prescriptionId === rx.id);
                  return (
                    <div
                      key={rx.id}
                      onClick={() => onViewPrescription(rx)}
                      className="p-4 bg-[#FFFFFF] border border-[#E4E8E5] hover:border-[#0F6E63] rounded-[16px] flex items-center gap-4 cursor-pointer"
                    >
                      <div className="w-12 h-12 rounded-[16px] bg-[#E7F3F1] border border-[#E4E8E5] text-[#0F6E63] flex items-center justify-center shrink-0">
                        <FileText className="w-5 h-5" strokeWidth={1.75} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="ps-section-header text-[#111817] truncate">
                          {rx.doctorName || 'Doctor Prescription'}
                        </div>
                        <div className="text-[13px] text-[#5A6B68] tabular-nums">
                          {rx.prescriptionDate} · {rxMeds.length}{' '}
                          {rxMeds.length === 1 ? 'bottle' : 'bottles'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeletePrescription(rx.id);
                        }}
                        className="p-2 text-[#5A6B68] hover:text-[#B91C1C] rounded-[16px]"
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

      <div className="px-4 py-3 pb-4 bg-[#F7F8F6] border-t border-[#E4E8E5] shrink-0 text-[12px] text-[#5A6B68] text-center">
        {t('medicalDisclaimer')}
      </div>
    </div>
  );
};
