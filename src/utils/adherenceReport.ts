import type { DoseLog, ReminderSettings, StoredReminder } from '../services/db';
import {
  addLocalDays,
  getLocalDateStr,
  getReminderStatusForDate,
  isReminderScheduledForDate,
} from '../services/reminderScheduler';

export interface MedicineAdherenceRow {
  medicineName: string;
  scheduledCount: number;
  takenCount: number;
  skippedCount: number;
  missedCount: number;
  adherencePct: number;
}

export interface AdherenceReportSummary {
  windowDays: number;
  startDate: string;
  endDate: string;
  totalScheduled: number;
  totalTaken: number;
  totalSkipped: number;
  totalMissed: number;
  adherencePct: number;
  byMedicine: MedicineAdherenceRow[];
  textReport: string;
  csvContent: string;
}

function escapeCsvCell(val: string): string {
  if (/[",\n\r]/.test(val)) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

/**
 * Build a doctor-ready N-day adherence report & RFC-4180 CSV log from scheduled reminders and DoseLogs.
 */
export function buildAdherenceSummaryReport(params: {
  patientName?: string;
  reminders: StoredReminder[];
  doseLogs: DoseLog[];
  settings: ReminderSettings;
  days?: number;
  referenceDate?: Date;
}): AdherenceReportSummary {
  const {
    patientName,
    reminders,
    doseLogs,
    settings,
    days = 30,
    referenceDate = new Date(),
  } = params;

  const windowDays = Math.max(1, days);
  const endDate = getLocalDateStr(referenceDate);
  const startDate = addLocalDays(endDate, -(windowDays - 1));

  const medMap = new Map<string, MedicineAdherenceRow>();
  let totalScheduled = 0;
  let totalTaken = 0;
  let totalSkipped = 0;
  let totalMissed = 0;

  for (let offset = 0; offset < windowDays; offset++) {
    const dStr = addLocalDays(startDate, offset);
    for (const r of reminders) {
      if (!isReminderScheduledForDate(r, dStr)) continue;
      const status = getReminderStatusForDate(r, dStr, settings, referenceDate);
      if (status === 'upcoming') continue;

      let row = medMap.get(r.medicineName);
      if (!row) {
        row = {
          medicineName: r.medicineName,
          scheduledCount: 0,
          takenCount: 0,
          skippedCount: 0,
          missedCount: 0,
          adherencePct: 0,
        };
        medMap.set(r.medicineName, row);
      }

      row.scheduledCount += 1;
      totalScheduled += 1;

      if (status === 'taken') {
        row.takenCount += 1;
        totalTaken += 1;
      } else if (status === 'skipped') {
        row.skippedCount += 1;
        totalSkipped += 1;
      } else if (status === 'missed') {
        row.missedCount += 1;
        totalMissed += 1;
      }
    }
  }

  const byMedicine = Array.from(medMap.values())
    .map((row) => ({
      ...row,
      adherencePct:
        row.scheduledCount > 0
          ? Math.round((row.takenCount / row.scheduledCount) * 100)
          : 0,
    }))
    .sort((a, b) => a.medicineName.localeCompare(b.medicineName));

  const adherencePct =
    totalScheduled > 0 ? Math.round((totalTaken / totalScheduled) * 100) : 0;

  const header = patientName
    ? `PillSync — ${windowDays}-Day Adherence Report (${patientName})`
    : `PillSync — ${windowDays}-Day Adherence Report`;
  const lines: string[] = [
    header,
    `Period: ${startDate} to ${endDate}`,
    `Overall Adherence: ${adherencePct}% (${totalTaken}/${totalScheduled} doses taken, ${totalSkipped} skipped, ${totalMissed} missed)`,
  ];

  if (byMedicine.length > 0) {
    lines.push('');
    lines.push('By Medicine:');
    for (const row of byMedicine) {
      lines.push(
        `- ${row.medicineName}: ${row.adherencePct}% (${row.takenCount}/${row.scheduledCount} taken, ${row.skippedCount} skipped, ${row.missedCount} missed)`
      );
    }
  }

  const filteredLogs = doseLogs
    .filter((l) => l.dateStr >= startDate && l.dateStr <= endDate)
    .sort((a, b) => (a.dateStr + a.scheduledTime).localeCompare(b.dateStr + b.scheduledTime));

  const csvRows = [
    ['Date', 'Scheduled Time', 'Medicine', 'Action', 'Actual Time', 'Source'].join(','),
    ...filteredLogs.map((l) =>
      [
        escapeCsvCell(l.dateStr),
        escapeCsvCell(l.scheduledTime),
        escapeCsvCell(l.medicineName),
        escapeCsvCell(l.action),
        escapeCsvCell(l.actualTimeStr || ''),
        escapeCsvCell(l.source || 'auto'),
      ].join(',')
    ),
  ];

  return {
    windowDays,
    startDate,
    endDate,
    totalScheduled,
    totalTaken,
    totalSkipped,
    totalMissed,
    adherencePct,
    byMedicine,
    textReport: lines.join('\n'),
    csvContent: csvRows.join('\n'),
  };
}

/**
 * Trigger a browser download of a text/CSV report file.
 */
export function downloadReportFile(
  filename: string,
  content: string,
  mimeType = 'text/csv;charset=utf-8'
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
