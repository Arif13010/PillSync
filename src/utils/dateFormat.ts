/**
 * Shared human-readable date, time, and course-day formatters.
 * Eliminates raw ISO strings (e.g. "2023-03-28") and colliding slot labels (e.g. "(NightToday")
 * across Widget, Notification, Reminder Setup Wizard, and Prescription Detail screens.
 */

const SHORT_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
] as const;

function getLocalYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseYmd(dateStr?: string | null): { y: number; m: number; d: number } | null {
  if (!dateStr) return null;
  const isoMatch = String(dateStr).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!isoMatch) return null;
  const y = parseInt(isoMatch[1], 10);
  const m = parseInt(isoMatch[2], 10);
  const d = parseInt(isoMatch[3], 10);
  if (!y || m < 1 || m > 12 || d < 1 || d > 31) return null;
  return { y, m, d };
}

/**
 * Formats YYYY-MM-DD (or ISO timestamp) into human form: "Mar 28, 2023".
 * If already human-formatted or non-ISO, returns trimmed input safely.
 */
export function formatHumanDate(dateStr?: string | null): string {
  if (!dateStr) return '';
  const raw = String(dateStr).trim();
  const parts = parseYmd(raw);
  if (!parts) return raw;
  return `${SHORT_MONTHS[parts.m - 1]} ${parts.d}, ${parts.y}`;
}

/**
 * Formats YYYY-MM-DD into compact form without year: "Dec 25".
 */
export function formatShortHumanDate(dateStr?: string | null): string {
  if (!dateStr) return '';
  const raw = String(dateStr).trim();
  const parts = parseYmd(raw);
  if (!parts) return raw;
  return `${SHORT_MONTHS[parts.m - 1]} ${parts.d}`;
}

/**
 * Formats HH:MM (24-hour) into human 12-hour form: "8:00 PM".
 */
export function formatTime12h(hhmm?: string | null): string {
  if (!hhmm) return '';
  const raw = String(hhmm).trim();
  const match = raw.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return raw;
  const h = parseInt(match[1], 10);
  const m = parseInt(match[2], 10);
  if (Number.isNaN(h) || Number.isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) return raw;
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

/**
 * Returns clean human day label without collisions:
 * "Tonight" | "Today" | "Tomorrow" | "Dec 25".
 */
export function getDayPeriodLabel(
  hhmm: string,
  isToday: boolean,
  isTomorrow: boolean,
  dateStr?: string
): string {
  if (isToday) {
    const h = parseInt((hhmm || '08:00').split(':')[0], 10);
    if (!Number.isNaN(h) && h >= 17) return 'Tonight';
    return 'Today';
  }
  if (isTomorrow) return 'Tomorrow';
  return dateStr ? formatShortHumanDate(dateStr) : '';
}

/**
 * Formats a first-dose timing label for the Reminder Setup Wizard and Widget:
 * e.g. "Tonight · 8:00 PM", "Tomorrow · 8:00 AM", "Dec 25 · 8:00 AM".
 */
export function formatFirstDoseLabel(
  startDate: string,
  hhmm: string,
  now: Date = new Date()
): string {
  const todayStr = getLocalYmd(now);
  const tomorrowDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const tomorrowStr = getLocalYmd(tomorrowDate);
  const isToday = startDate === todayStr;
  const isTomorrow = startDate === tomorrowStr;
  const dayLabel = getDayPeriodLabel(hhmm, isToday, isTomorrow, startDate);
  const timeLabel = formatTime12h(hhmm);
  if (!dayLabel) return timeLabel;
  if (!timeLabel) return dayLabel;
  return `${dayLabel} · ${timeLabel}`;
}

/**
 * Computes course progress label for notifications:
 * e.g. "Night 1 of 2" (for night/bedtime slots) or "Day 2 of 5" (for multi-slot/day courses).
 */
export function formatCourseDayLabel(params: {
  startDate?: string;
  courseEndDate?: string;
  ongoing?: boolean;
  dateStr: string;
  slotKey?: string;
}): string | null {
  const { startDate, courseEndDate, ongoing, dateStr, slotKey } = params;
  if (ongoing || !startDate || !courseEndDate) return null;
  const s = parseYmd(startDate);
  const e = parseYmd(courseEndDate);
  const c = parseYmd(dateStr);
  if (!s || !e || !c) return null;

  const startUtc = Date.UTC(s.y, s.m - 1, s.d);
  const endUtc = Date.UTC(e.y, e.m - 1, e.d);
  const curUtc = Date.UTC(c.y, c.m - 1, c.d);

  const totalDays = Math.round((endUtc - startUtc) / 86400000) + 1;
  const dayNumber = Math.round((curUtc - startUtc) / 86400000) + 1;
  if (totalDays < 1 || dayNumber < 1 || dayNumber > totalDays) return null;

  const unit = slotKey === 'night' || slotKey === 'bedtime' ? 'Night' : 'Day';
  return `${unit} ${dayNumber} of ${totalDays}`;
}
