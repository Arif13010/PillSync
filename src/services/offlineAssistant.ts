// Smart Health Assistant Engine for PillSync
// 1. Answers schedule, medicine list, today's doses, food timing, course, and doctor queries directly from local IndexedDB records (100% offline).
// 2. When online with Gemini configured, answers general medication, purpose, side-effect, and interaction questions grounded in the patient's records.

import {
  ReminderSettings,
  StoredMedicine,
  StoredPrescription,
  StoredReminder,
} from './db';
import {
  getLocalDateStr,
  getReminderStatusForDate,
  isReminderScheduledForDate,
} from './reminderScheduler';
import { createDirectGeminiClient, getGeminiApiKey } from './aiConfig';
import { CANDIDATE_GEMINI_MODELS } from './geminiPrompts';

export interface AssistantAnswer {
  text: string;
  isOfflineAnswer: boolean;
  needsInternet?: boolean;
}

export interface AssistantContextOptions {
  prescriptions?: StoredPrescription[];
  settings?: ReminderSettings;
  languageName?: string;
}

function formatTime12h(hhmm: string): string {
  const [hStr, mStr] = (hhmm || '08:00').split(':');
  const h = parseInt(hStr, 10);
  const m = parseInt(mStr, 10);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

function formatMedicineLine(m: StoredMedicine): string {
  const title = [m.name, m.strength].filter(Boolean).join(' ');
  const parts: string[] = [];
  if (m.dose) parts.push(m.dose);
  if (m.frequency) parts.push(m.frequency);
  if (m.timing && m.timing !== 'unspecified') parts.push(m.timing);
  if (m.asNeeded) parts.push('when needed (SOS)');
  if (m.durationDays) parts.push(`${m.durationDays} days`);
  else if (m.ongoing) parts.push('ongoing');
  const detail = parts.length > 0 ? parts.join(' • ') : m.instructions || 'as prescribed';
  return `• ${title} — ${detail}`;
}

export class OfflineAssistantService {
  async answerQuestion(
    query: string,
    medicines: StoredMedicine[],
    reminders: StoredReminder[],
    options?: AssistantContextOptions
  ): Promise<AssistantAnswer> {
    const q = query.toLowerCase().trim();
    const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
    const confirmedMeds = medicines.filter((m) => m.confirmed);
    const prescriptions = options?.prescriptions || [];

    // 1. Next Dose Queries (Works 100% offline)
    if (
      /\b(next\s+dose|next\s+medicine|when\s+is\s+my\s+next|what\s+medicine\s+next|agla\s+dose)\b/i.test(q) ||
      q.includes('अगली दवा')
    ) {
      return this.getNextDoseAnswer(reminders, confirmedMeds, options?.settings);
    }

    // 2. Today's Schedule Queries (Works 100% offline)
    if (
      /\b(today|schedule|remaining|left\s+today|pending\s+doses?|what\s+medicines?\s+today|which\s+medicines?\s+today)\b/i.test(q) ||
      q.includes('आज की दवा')
    ) {
      return this.getTodayScheduleAnswer(confirmedMeds, reminders, options?.settings);
    }

    // 3. Name / List All Active Medicines (Works 100% offline)
    if (
      /\b(name\s+(?:my|all|the)\s+medicines?|what\s+(?:are|r)\s+my\s+medicines?|list\s+(?:my\s+)?medicines?|my\s+medicines?|which\s+(?:medicines?|tablets?|drugs?)|all\s+medicines?|show\s+medicines?)\b/i.test(q)
    ) {
      return this.getMedicineListAnswer(confirmedMeds);
    }

    // 4. Food Timing Queries (Works 100% offline)
    if (/\b(before\s+food|after\s+food|empty\s+stomach|with\s+food|food\s+timing|with\s+meal)\b/i.test(q)) {
      return this.getFoodTimingAnswer(confirmedMeds);
    }

    // 5. Course / Doctor / Follow-up Queries (Works 100% offline)
    if (/\b(course|how\s+many\s+days|revisit|doctor\s+visit|follow\s*up|doctor|clinic)\b/i.test(q)) {
      return this.getCourseAndDoctorAnswer(confirmedMeds, prescriptions);
    }

    // 6. Online Gemini AI for general / purpose / side-effect / interaction / explanation queries
    const apiKey = getGeminiApiKey();
    if (isOnline && apiKey) {
      try {
        const aiText = await this.askGeminiWithContext(
          apiKey,
          query,
          confirmedMeds,
          reminders,
          prescriptions,
          options?.languageName
        );
        if (aiText) {
          return {
            text: aiText,
            isOfflineAnswer: false,
          };
        }
      } catch (err) {
        console.warn('[HealthAssistant] Online Gemini fallback to local:', err);
      }
    }

    // 7. Specific Medicine Name Lookup (Works 100% offline)
    const matchedMed = confirmedMeds.find((m) => {
      const nameTokens = `${m.name} ${m.genericName || ''}`
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((t) => t.length >= 3);
      return nameTokens.some((tok) => q.includes(tok));
    });
    if (matchedMed) {
      const medRems = reminders.filter((r) => r.medicineId === matchedMed.id && r.isActive);
      const timesText =
        medRems.length > 0
          ? `\nScheduled alarms: ${medRems.map((r) => formatTime12h(r.doseTime)).join(', ')}`
          : '';
      return {
        text: `${formatMedicineLine(matchedMed)}${timesText}${
          matchedMed.instructions ? `\nInstructions: ${matchedMed.instructions}` : ''
        }`,
        isOfflineAnswer: true,
      };
    }

    // 8. If offline and general medical query
    if (!isOnline) {
      return {
        text: 'Needs internet to consult AI for general medical questions. Your local schedule remains active offline — ask "Name my medicines", "What medicines today?", or "What is my next dose?".',
        isOfflineAnswer: true,
        needsInternet: true,
      };
    }

    // 9. Helpful local fallback when online without Gemini key
    if (confirmedMeds.length === 0) {
      return {
        text: 'You do not have any saved medicines yet. Scan a prescription or tap "+ Manual" to add one.',
        isOfflineAnswer: true,
      };
    }

    return {
      text: `Here are your ${confirmedMeds.length} active medicine(s):\n\n${confirmedMeds
        .map(formatMedicineLine)
        .join('\n')}\n\nYou can ask "What is my next dose?", "What medicines today?", or "Which ones before food?".`,
      isOfflineAnswer: true,
    };
  }

  private async askGeminiWithContext(
    apiKey: string,
    query: string,
    confirmedMeds: StoredMedicine[],
    reminders: StoredReminder[],
    prescriptions: StoredPrescription[],
    languageName?: string
  ): Promise<string | null> {
    const ai = await createDirectGeminiClient(apiKey);
    const todayStr = getLocalDateStr();
    const medContext =
      confirmedMeds.length > 0
        ? confirmedMeds.map(formatMedicineLine).join('\n')
        : 'No active medicines recorded yet.';
    const remContext =
      reminders.length > 0
        ? reminders
            .filter((r) => isReminderScheduledForDate(r, todayStr))
            .map((r) => `• ${formatTime12h(r.doseTime)}: ${r.medicineName} (${r.foodTiming})`)
            .join('\n')
        : 'No scheduled alarms today.';
    const rxNotes = prescriptions
      .slice(0, 3)
      .map((p) =>
        [
          p.doctorName ? `Doctor: ${p.doctorName}` : '',
          p.clinic ? `Clinic: ${p.clinic}` : '',
          p.notes ? `Notes: ${p.notes}` : '',
          p.followUpText ? `Follow-up: ${p.followUpText}` : '',
        ]
          .filter(Boolean)
          .join(' | ')
      )
      .filter(Boolean)
      .join('\n');

    const systemInstruction = `You are PillSync Health Assistant, a friendly, concise medication companion for patients in India.
Answer clearly in simple everyday ${languageName || 'English'} using short bullet points where helpful.
Ground your answer in the patient's recorded prescriptions below.
Safety rules:
- Never tell the patient to stop, start, or change a dose on their own.
- For urgent symptoms (chest pain, breathing trouble, severe rash/swelling), advise immediate medical care.
- Keep responses concise (3–8 lines) and end with a brief note to confirm medical changes with their doctor or pharmacist.

PATIENT'S ACTIVE MEDICINES:
${medContext}

TODAY'S SCHEDULED ALARMS:
${remContext}

PRESCRIPTION NOTES:
${rxNotes || 'None recorded'}`;

    for (const modelName of CANDIDATE_GEMINI_MODELS) {
      try {
        const res = await ai.models.generateContent({
          model: modelName,
          contents: query,
          config: {
            systemInstruction,
            ...(modelName.startsWith('gemini-4') ? {} : { temperature: 0.2 }),
          },
        });
        if (res.text && res.text.trim()) {
          return res.text.trim();
        }
      } catch {
        // try next model
      }
    }
    return null;
  }

  private getMedicineListAnswer(confirmed: StoredMedicine[]): AssistantAnswer {
    if (confirmed.length === 0) {
      return {
        text: 'No active medicines recorded yet. Scan a prescription or add a medicine manually to get started.',
        isOfflineAnswer: true,
      };
    }

    return {
      text: `You have ${confirmed.length} active medicine${confirmed.length === 1 ? '' : 's'}:\n\n${confirmed
        .map(formatMedicineLine)
        .join('\n')}`,
      isOfflineAnswer: true,
    };
  }

  private getNextDoseAnswer(
    reminders: StoredReminder[],
    confirmed: StoredMedicine[],
    settings?: ReminderSettings
  ): AssistantAnswer {
    const now = new Date();
    const todayStr = getLocalDateStr(now);
    const currentMinutes = now.getHours() * 60 + now.getMinutes();

    const todays = reminders
      .filter((r) => isReminderScheduledForDate(r, todayStr))
      .sort((a, b) => a.doseTime.localeCompare(b.doseTime));

    if (todays.length === 0) {
      const sos = confirmed.filter((m) => m.asNeeded);
      if (sos.length > 0) {
        return {
          text: `No fixed-time doses scheduled today. You have ${sos.length} as-needed (SOS) medicine(s):\n${sos
            .map(formatMedicineLine)
            .join('\n')}`,
          isOfflineAnswer: true,
        };
      }
      return {
        text: 'You have no upcoming doses scheduled today. Scan a prescription or tap + New in Reminders to add one.',
        isOfflineAnswer: true,
      };
    }

    const upcomingToday = todays.find((r) => {
      const st = getReminderStatusForDate(r, todayStr, settings, now);
      if (st === 'taken' || st === 'skipped') return false;
      const [h, m] = r.doseTime.split(':').map(Number);
      return h * 60 + m >= currentMinutes;
    });

    const target = upcomingToday || todays[0];
    const whenPrefix = upcomingToday ? 'Today at' : 'Next scheduled tomorrow at';
    const timingNote =
      target.foodTiming && target.foodTiming !== 'unspecified' ? ` (${target.foodTiming})` : '';

    return {
      text: `Your next scheduled dose is ${target.medicineName} — ${whenPrefix} ${formatTime12h(
        target.doseTime
      )}${timingNote}.`,
      isOfflineAnswer: true,
    };
  }

  private getTodayScheduleAnswer(
    confirmed: StoredMedicine[],
    reminders: StoredReminder[],
    settings?: ReminderSettings
  ): AssistantAnswer {
    const now = new Date();
    const todayStr = getLocalDateStr(now);
    const todaysReminders = reminders
      .filter((r) => isReminderScheduledForDate(r, todayStr))
      .sort((a, b) => a.doseTime.localeCompare(b.doseTime));

    if (confirmed.length === 0 && todaysReminders.length === 0) {
      return {
        text: 'No active medicines recorded yet. You can scan a handwritten prescription or add one manually.',
        isOfflineAnswer: true,
      };
    }

    const lines: string[] = [];

    if (todaysReminders.length > 0) {
      lines.push(`Today's Doses (${todaysReminders.length}):`);
      for (const r of todaysReminders) {
        const st = getReminderStatusForDate(r, todayStr, settings, now);
        const timingNote =
          r.foodTiming && r.foodTiming !== 'unspecified' ? ` (${r.foodTiming})` : '';
        lines.push(`• ${formatTime12h(r.doseTime)}: ${r.medicineName}${timingNote} — ${st}`);
      }
    }

    const scheduledMedIds = new Set(todaysReminders.map((r) => r.medicineId));
    const unscheduledMeds = confirmed.filter((m) => !scheduledMedIds.has(m.id));
    if (unscheduledMeds.length > 0) {
      if (lines.length > 0) lines.push('');
      lines.push(
        todaysReminders.length > 0
          ? 'Other Active / As-Needed Medicines:'
          : `Active Medicines (${unscheduledMeds.length}):`
      );
      for (const m of unscheduledMeds) {
        lines.push(formatMedicineLine(m));
      }
    }

    return {
      text: lines.join('\n'),
      isOfflineAnswer: true,
    };
  }

  private getFoodTimingAnswer(confirmed: StoredMedicine[]): AssistantAnswer {
    if (confirmed.length === 0) {
      return {
        text: 'No confirmed medicines recorded yet.',
        isOfflineAnswer: true,
      };
    }
    return {
      text: `Food timing for your ${confirmed.length} active medicine(s):\n\n${confirmed
        .map((m) => `• ${m.name}${m.strength ? ` ${m.strength}` : ''}: ${m.timing || 'unspecified'}`)
        .join('\n')}`,
      isOfflineAnswer: true,
    };
  }

  private getCourseAndDoctorAnswer(
    confirmed: StoredMedicine[],
    prescriptions: StoredPrescription[]
  ): AssistantAnswer {
    const fixed = confirmed.filter((m) => m.durationDays);
    const ongoing = confirmed.filter((m) => m.ongoing && !m.durationDays);
    const parts: string[] = [];

    if (fixed.length > 0) {
      parts.push(
        `Fixed-Duration Courses:\n${fixed
          .map((m) => `• ${m.name}: ${m.durationDays} days${m.startDate ? ` (started ${m.startDate})` : ''}`)
          .join('\n')}`
      );
    }
    if (ongoing.length > 0) {
      parts.push(`Ongoing Medicines:\n${ongoing.map((m) => `• ${m.name}`).join('\n')}`);
    }
    const rxWithDoc = prescriptions.find((p) => p.doctorName || p.clinic || p.followUpText);
    if (rxWithDoc) {
      const docBits = [
        rxWithDoc.doctorName ? `Doctor: ${rxWithDoc.doctorName}` : '',
        rxWithDoc.clinic ? `Clinic: ${rxWithDoc.clinic}` : '',
        rxWithDoc.followUpText ? `Follow-up: ${rxWithDoc.followUpText}` : '',
      ].filter(Boolean);
      if (docBits.length > 0) parts.push(docBits.join('\n'));
    }

    if (parts.length === 0) {
      return {
        text: 'You do not have any course duration or doctor follow-up notes recorded yet.',
        isOfflineAnswer: true,
      };
    }

    return {
      text: parts.join('\n\n'),
      isOfflineAnswer: true,
    };
  }
}

export const offlineAssistant = new OfflineAssistantService();
