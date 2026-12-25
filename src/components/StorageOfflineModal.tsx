import React, { useState, useEffect, useRef } from 'react';
import {
  HardDrive,
  X,
  Wifi,
  WifiOff,
  Cloud,
  RefreshCw,
  CheckCircle2,
  Clock,
  Database,
  Download,
  Upload,
  KeyRound,
} from 'lucide-react';
import { dbService, CloudBackupConfig } from '../services/db';
import { sealBackupPayload, unsealBackupPayload } from '../utils/backupPayload';

interface StorageOfflineModalProps {
  isOpen: boolean;
  userId: string;
  encryptionKey: string;
  isOnline: boolean;
  queuedCount: number;
  onClose: () => void;
  onSyncQueuedScans?: () => void;
  onDataRestored?: () => Promise<void> | void;
}

export const StorageOfflineModal: React.FC<StorageOfflineModalProps> = ({
  isOpen,
  userId,
  encryptionKey,
  isOnline,
  queuedCount,
  onClose,
  onSyncQueuedScans,
  onDataRestored,
}) => {
  const [storageInfo, setStorageInfo] = useState({ usageMB: 0, quotaMB: 0, percent: 0 });
  const [cloudConfig, setCloudConfig] = useState<CloudBackupConfig>({ userId, enabled: false });
  const [isSyncing, setIsSyncing] = useState(false);

  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupNotice, setBackupNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen && userId) {
      dbService.getStorageEstimate().then(setStorageInfo);
      dbService.getCloudBackupConfig(userId).then(setCloudConfig);
      setBackupNotice(null);
    }
  }, [isOpen, userId]);

  if (!isOpen) return null;

  const handleToggleCloudBackup = async () => {
    const nextState = !cloudConfig.enabled;
    const updated: CloudBackupConfig = {
      ...cloudConfig,
      enabled: nextState,
      lastSyncedAt: nextState && isOnline ? new Date().toISOString() : cloudConfig.lastSyncedAt,
    };
    setCloudConfig(updated);
    await dbService.saveCloudBackupConfig(updated);
  };

  const handleManualSync = async () => {
    if (!isOnline) return;
    setIsSyncing(true);
    setTimeout(async () => {
      const updated: CloudBackupConfig = {
        ...cloudConfig,
        lastSyncedAt: new Date().toISOString(),
        syncStatus: 'synced',
      };
      setCloudConfig(updated);
      await dbService.saveCloudBackupConfig(updated);
      setIsSyncing(false);
      if (onSyncQueuedScans) onSyncQueuedScans();
    }, 1200);
  };

  const handleExportBackup = async () => {
    setBackupNotice(null);
    if (!userId) return;
    if (backupPassphrase.trim().length < 4) {
      setBackupNotice({ kind: 'err', text: 'Enter a passphrase of at least 4 characters.' });
      return;
    }
    setBackupBusy(true);
    try {
      const snapshot = await dbService.exportUserSnapshot(userId, encryptionKey);
      const sealed = await sealBackupPayload(snapshot, backupPassphrase);
      const blob = new Blob([sealed], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `pillsync-backup-${new Date().toISOString().slice(0, 10)}.pillsync.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setBackupNotice({
        kind: 'ok',
        text: `Exported ${snapshot.prescriptions.length} prescriptions and ${snapshot.medicines.length} bottles.`,
      });
    } catch (err: any) {
      setBackupNotice({ kind: 'err', text: err?.message || 'Backup export failed.' });
    } finally {
      setBackupBusy(false);
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !userId) return;
    setBackupNotice(null);
    if (!backupPassphrase.trim()) {
      setBackupNotice({ kind: 'err', text: 'Enter the backup passphrase before selecting a file.' });
      return;
    }
    setBackupBusy(true);
    try {
      const text = await file.text();
      const restored = await unsealBackupPayload(text, backupPassphrase);
      const counts = await dbService.importUserSnapshot(userId, restored, encryptionKey);
      if (onDataRestored) {
        await onDataRestored();
      }
      setBackupNotice({
        kind: 'ok',
        text: `Restored ${counts.prescriptions} prescriptions, ${counts.medicines} bottles, and ${counts.reminders} reminders.`,
      });
    } catch (err: any) {
      setBackupNotice({ kind: 'err', text: err?.message || 'Could not restore backup.' });
    } finally {
      setBackupBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#111817]/40">
      <div className="w-full max-w-md bg-[#FFFFFF] border border-[#E4E8E5] rounded-[16px] p-6 text-[#111817] max-h-[90vh] overflow-y-auto space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-[#E4E8E5]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-[12px] bg-[#E7F3F1] text-[#0F6E63] flex items-center justify-center">
              <HardDrive className="w-5 h-5" strokeWidth={1.75} />
            </div>
            <div>
              <h3 className="ps-section-header text-[#111817]">Storage &amp; Offline Health</h3>
              <p className="text-[12px] text-[#5A6B68]">Local encrypted storage &amp; device portability</p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close storage manager"
            className="w-8 h-8 rounded-[12px] bg-[#F7F8F6] border border-[#E4E8E5] text-[#5A6B68] hover:text-[#111817] flex items-center justify-center"
          >
            <X className="w-5 h-5" strokeWidth={1.75} />
          </button>
        </div>

        {/* Network & Offline Status */}
        <div className="p-4 rounded-[16px] border border-[#E4E8E5] flex items-center gap-3 bg-[#F7F8F6]">
          {isOnline ? (
            <div className="w-8 h-8 rounded-[12px] bg-[#E7F3F1] text-[#15803D] flex items-center justify-center shrink-0">
              <Wifi className="w-5 h-5" strokeWidth={1.75} />
            </div>
          ) : (
            <div className="w-8 h-8 rounded-[12px] bg-[#FEF3C7] text-[#B45309] flex items-center justify-center shrink-0">
              <WifiOff className="w-5 h-5" strokeWidth={1.75} />
            </div>
          )}
          <div>
            <span className="text-[14px] font-semibold text-[#111817] block">
              {isOnline ? 'Online Connection Active' : 'Operating Completely Offline'}
            </span>
            <span className="text-[12px] text-[#5A6B68]">
              {isOnline
                ? 'All features available including Gemini handwriting OCR'
                : 'Your data stays encrypted and accessible on this device'}
            </span>
          </div>
        </div>

        {/* Local Storage Meter */}
        <div className="p-4 bg-[#F7F8F6] rounded-[16px] border border-[#E4E8E5] space-y-2">
          <div className="flex justify-between items-center text-[13px]">
            <span className="font-semibold text-[#111817] flex items-center gap-2">
              <Database className="w-4 h-4 text-[#0F6E63]" strokeWidth={1.75} />
              <span>Device Storage Used</span>
            </span>
            <span className="tabular-nums text-[#5A6B68] font-semibold">
              {storageInfo.usageMB} MB of {storageInfo.quotaMB || '1000'} MB
            </span>
          </div>

          <div className="w-full h-2 bg-[#E4E8E5] rounded-[999px] overflow-hidden">
            <div
              className="h-full bg-[#0F6E63] rounded-[999px]"
              style={{ width: `${Math.max(2, storageInfo.percent)}%` }}
            />
          </div>

          <div className="text-[12px] text-[#5A6B68] flex justify-between tabular-nums">
            <span>Encrypted with AES-GCM</span>
            <span>{storageInfo.percent}% used</span>
          </div>
        </div>

        {/* Portable Encrypted Backup & Restore (DPDP Data Portability) */}
        <div className="p-4 bg-[#FFFFFF] border border-[#E4E8E5] rounded-[16px] space-y-3">
          <div className="flex items-start gap-2">
            <KeyRound className="w-5 h-5 text-[#0F6E63] shrink-0 mt-0.5" strokeWidth={1.75} />
            <div>
              <h4 className="text-[14px] font-semibold text-[#111817]">
                Encrypted Backup &amp; Restore
              </h4>
              <p className="text-[12px] text-[#5A6B68]">
                Export or restore prescriptions, bottles, and schedules in an AES-GCM encrypted file.
              </p>
            </div>
          </div>

          <input
            type="password"
            value={backupPassphrase}
            onChange={(e) => setBackupPassphrase(e.target.value)}
            placeholder="Backup passphrase (min 4 chars)"
            className="w-full h-11 px-3 bg-[#F7F8F6] border border-[#E4E8E5] rounded-[12px] text-[14px] text-[#111817] focus:bg-[#FFFFFF] focus:border-[#0F6E63] focus:outline-none"
          />

          <input
            ref={restoreInputRef}
            type="file"
            accept=".json,.pillsync.json,application/json"
            onChange={handleRestoreFile}
            className="hidden"
          />

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={backupBusy}
              onClick={handleExportBackup}
              className="h-11 px-3 bg-[#0F6E63] hover:bg-[#0B5A51] disabled:opacity-50 text-white rounded-[12px] text-[13px] font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <Download className="w-4 h-4" strokeWidth={1.75} />
              <span>Export</span>
            </button>
            <button
              type="button"
              disabled={backupBusy}
              onClick={() => restoreInputRef.current?.click()}
              className="h-11 px-3 bg-[#F7F8F6] border border-[#E4E8E5] hover:border-[#0F6E63] disabled:opacity-50 text-[#111817] rounded-[12px] text-[13px] font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <Upload className="w-4 h-4" strokeWidth={1.75} />
              <span>Restore</span>
            </button>
          </div>

          {backupNotice && (
            <div
              className={`p-3 rounded-[12px] text-[12px] font-medium ${
                backupNotice.kind === 'ok'
                  ? 'bg-[#E7F3F1] text-[#15803D]'
                  : 'bg-[#FEE2E2] text-[#B91C1C]'
              }`}
            >
              {backupNotice.text}
            </div>
          )}
        </div>

        {/* Queued Scans Notice */}
        {queuedCount > 0 && (
          <div className="p-4 bg-[#FEF3C7] border border-[#B45309]/30 rounded-[16px] flex items-center justify-between text-[13px]">
            <div className="flex items-center gap-2">
              <Clock className="w-5 h-5 text-[#B45309]" strokeWidth={1.75} />
              <div>
                <span className="font-semibold text-[#111817] block">
                  {queuedCount} Prescription{queuedCount > 1 ? 's' : ''} in Offline Queue
                </span>
                <span className="text-[12px] text-[#5A6B68]">
                  Will sync automatically once reconnected
                </span>
              </div>
            </div>

            {isOnline && (
              <button
                onClick={handleManualSync}
                disabled={isSyncing}
                className="h-9 px-3 bg-[#0F6E63] text-white rounded-[12px] font-semibold text-[12px] flex items-center gap-1"
              >
                <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} strokeWidth={1.75} />
                <span>Read Now</span>
              </button>
            )}
          </div>
        )}

        {/* Offline Capabilities */}
        <div className="space-y-2">
          <h4 className="ps-metric-label text-[#5A6B68]">WHAT WORKS OFFLINE</h4>
          <div className="space-y-1.5 text-[13px] text-[#111817]">
            {[
              'Full Schedule & Meal Timeline (Breakfast, Lunch, Dinner, Bedtime)',
              'Logging, Skipping, Snoozing & Bottle Supply Tracking',
              'Local Alarms & Home-Screen Glance Widget',
              'Manual Medicine Entry & Saved Prescription Viewer',
            ].map((item) => (
              <div
                key={item}
                className="p-3 bg-[#E7F3F1] border border-[#15803D]/20 rounded-[12px] flex items-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0" strokeWidth={1.75} />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Optional Cloud Backup Toggle */}
        <div className="p-4 bg-[#F7F8F6] border border-[#E4E8E5] rounded-[16px]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Cloud className="w-5 h-5 text-[#0F6E63]" strokeWidth={1.75} />
              <div>
                <span className="text-[14px] font-semibold text-[#111817] block">
                  Optional Cloud Backup
                </span>
                <span className="text-[12px] text-[#5A6B68]">
                  OFF by default. Syncs when online.
                </span>
              </div>
            </div>

            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={cloudConfig.enabled}
                onChange={handleToggleCloudBackup}
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-[#E4E8E5] rounded-[999px] peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#0F6E63]"></div>
            </label>
          </div>
        </div>

        <button
          onClick={onClose}
          className="w-full h-11 bg-[#F7F8F6] border border-[#E4E8E5] hover:border-[#0F6E63] text-[#111817] font-semibold rounded-[12px] text-[14px] transition-colors"
        >
          Close Storage Manager
        </button>
      </div>
    </div>
  );
};
