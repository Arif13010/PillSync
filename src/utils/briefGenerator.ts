import { StoredMedicine, StoredReminder, ReminderSettings } from '../services/db';
import { getReminderStatusForDate } from '../services/reminderScheduler';
import {
  getPillsPerDose,
  getPillsPerDay,
  getInitialBottleSupply,
} from './supplyMath';

export { getPillsPerDose, getPillsPerDay, getInitialBottleSupply };

export type SupportedLangCode = 'en' | 'hi' | 'ur' | 'te' | 'bn' | 'mr' | 'ta';

const VALID_LANGS: SupportedLangCode[] = ['en', 'hi', 'ur', 'te', 'bn', 'mr', 'ta'];

const LOCALE_BY_LANG: Record<SupportedLangCode, string> = {
  en: 'en-US',
  hi: 'hi-IN',
  ur: 'ur-PK',
  te: 'te-IN',
  bn: 'bn-IN',
  mr: 'mr-IN',
  ta: 'ta-IN',
};

function normalizeLang(langCode?: string): SupportedLangCode {
  if (langCode && VALID_LANGS.includes(langCode as SupportedLangCode)) {
    return langCode as SupportedLangCode;
  }
  return 'en';
}

export interface BottleSupplySummary {
  medicine: StoredMedicine;
  remainingPills: number;
  totalPills: number;
  pillsPerDay: number;
  daysRemaining: number;
  urgency: 'on_track' | 'approaching' | 'critical';
  runoutDayLabel: string;
  queueByDayLabel: string;
}

function formatWeekdayOffset(daysFromToday: number, langCode?: string): string {
  const d = new Date();
  d.setDate(d.getDate() + Math.max(0, daysFromToday));
  const lang = normalizeLang(langCode);
  return d.toLocaleDateString(LOCALE_BY_LANG[lang], { weekday: 'long' });
}

export function summarizeBottleSupply(
  med: StoredMedicine,
  langCode?: string
): BottleSupplySummary {
  const { total, remaining } = getInitialBottleSupply(med);
  const pillsPerDay = Math.max(1, getPillsPerDay(med));
  const daysRemaining = Math.floor(remaining / pillsPerDay);
  const urgency: BottleSupplySummary['urgency'] =
    daysRemaining > 10 ? 'on_track' : daysRemaining >= 4 ? 'approaching' : 'critical';

  return {
    medicine: med,
    remainingPills: remaining,
    totalPills: total,
    pillsPerDay,
    daysRemaining,
    urgency,
    runoutDayLabel: formatWeekdayOffset(daysRemaining, langCode),
    queueByDayLabel: formatWeekdayOffset(Math.max(0, daysRemaining - 2), langCode),
  };
}

/**
 * Plain-English / localized Adherence Brief for the Today screen (1 concise human sentence).
 */
export function buildAdherenceBrief(params: {
  todayReminders: StoredReminder[];
  todayDateStr: string;
  settings: ReminderSettings;
  nextDue?: StoredReminder | null;
  langCode?: string;
}): string {
  const { todayReminders, todayDateStr, settings, nextDue, langCode } = params;
  const lang = normalizeLang(langCode);
  const total = todayReminders.length;

  if (total === 0) {
    const emptyMsg: Record<SupportedLangCode, string> = {
      en: 'Your shelf is clear. Point your camera at a prescription and we\'ll map out every dose and refill date.',
      hi: 'आज के लिए कोई खुराक निर्धारित नहीं है। ट्रैकिंग शुरू करने के लिए पर्चा स्कैन करें या रिमाइंडर जोड़ें।',
      ur: 'آج کے لیے کوئی خوراک مقرر نہیں ہے۔ ٹریکنگ شروع کرنے کے لیے نسخہ اسکین کریں یا یاد دہانی شامل کریں۔',
      te: 'ఈ రోజుకు ఏ మోతాదు షెడ్యూల్ కాలేదు. ట్రాకింగ్ ప్రారంభించడానికి ప్రిస్క్రిప్షన్ స్కాన్ చేయండి లేదా రిమైండర్ జోడించండి.',
      bn: 'আজকের জন্য কোনো ডোজ নির্ধারিত নেই। ট্র্যাকিং শুরু করতে প্রেসক্রিপশন স্ক্যান করুন বা রিমাইন্ডার যোগ করুন।',
      mr: 'आजसाठी कोणताही डोस ठरवलेला नाही. ट्रॅकिंग सुरू करण्यासाठी प्रिस्क्रिप्शन स्कॅन करा किंवा रिमाइंडर जोडा.',
      ta: 'இன்று எந்த மருந்தும் திட்டமிடப்படவில்லை. கண்காணிக்க மருந்துச்சீட்டை ஸ்கேன் செய்யவும் அல்லது நினைவூட்டலைச் சேர்க்கவும்.',
    };
    return emptyMsg[lang];
  }

  const taken = todayReminders.filter(
    (r) => getReminderStatusForDate(r, todayDateStr, settings) === 'taken'
  ).length;
  const missed = todayReminders.filter(
    (r) => getReminderStatusForDate(r, todayDateStr, settings) === 'missed'
  ).length;

  if (taken === total) {
    const winMsg: Record<SupportedLangCode, string> = {
      en: 'Every dose logged for today. Nothing left until tomorrow\'s breakfast at 8:00 AM.',
      hi: `आज ${total} में से ${taken} खुराक ली जा चुकी हैं। सभी बोतलों की गिनती अपडेट है — कल सुबह 8:00 AM तक कुछ बाकी नहीं।`,
      ur: `آج ${total} میں سے ${taken} خوراکیں لی جا چکی ہیں۔ تمام بوتلوں کی گنتی اپڈیٹ ہے — کل صبح 8:00 AM تک کوئی خوراک باقی نہیں۔`,
      te: `ఈ రోజు ${total} లో ${taken} మోతాదులు తీసుకున్నారు. అన్ని బాటిళ్ల లెక్క సమకాలీకరించబడింది — రేపు ఉదయం 8:00 AM వరకు ఏమీ లేదు.`,
      bn: `আজ ${total}টির মধ্যে ${taken}টি ডোজ নেওয়া হয়েছে। সব বোতলের হিসাব আপডেট — কাল সকাল 8:00 AM পর্যন্ত আর কিছু বাকি নেই।`,
      mr: `आज ${total} पैकी ${taken} डोस घेतले आहेत. सर्व बाटल्यांची मोजणी अपडेट आहे — उद्या सकाळी 8:00 AM पर्यंत काही बाकी नाही.`,
      ta: `இன்று ${total}-ல் ${taken} மருந்துகள் எடுக்கப்பட்டன. அனைத்து பாட்டில் எண்ணிக்கையும் ஒத்திசைக்கப்பட்டது — நாளை காலை 8:00 AM வரை எதுவும் இல்லை.`,
    };
    return winMsg[lang];
  }

  if (missed > 0 && nextDue) {
    const missedMsg: Record<SupportedLangCode, string> = {
      en: `${taken} of ${total} logged today, and ${missed} dose${missed > 1 ? 's' : ''} slipped past schedule. Next up is ${nextDue.medicineName} at ${nextDue.doseTime}.`,
      hi: `आज ${total} में से ${taken} खुराक दर्ज हुईं और ${missed} समय से छूट गईं। अगली खुराक ${nextDue.doseTime} पर ${nextDue.medicineName} है।`,
      ur: `آج ${total} میں سے ${taken} خوراکیں درج ہوئیں اور ${missed} وقت سے رہ گئیں۔ اگلی خوراک ${nextDue.doseTime} پر ${nextDue.medicineName} ہے۔`,
      te: `ఈ రోజు ${total} లో ${taken} నమోదయ్యాయి, ${missed} సమయానికి తప్పిపోయాయి. తదుపరి మోతాదు ${nextDue.doseTime} కి ${nextDue.medicineName}.`,
      bn: `আজ ${total}টির মধ্যে ${taken}টি লগ হয়েছে এবং ${missed}টি সময় পেরিয়ে গেছে। পরবর্তী ডোজ ${nextDue.doseTime}-এ ${nextDue.medicineName}।`,
      mr: `आज ${total} पैकी ${taken} डोस नोंदवले गेले आणि ${missed} वेळेपेक्षा चुकले. पुढील डोस ${nextDue.doseTime} वाजता ${nextDue.medicineName} आहे.`,
      ta: `இன்று ${total}-ல் ${taken} பதிவு செய்யப்பட்டன, ${missed} நேரத்தைக் கடந்தன. அடுத்து ${nextDue.doseTime} மணிக்கு ${nextDue.medicineName}.`,
    };
    return missedMsg[lang];
  }

  if (nextDue) {
    const nextMsg: Record<SupportedLangCode, string> = {
      en: `${taken} of ${total} logged on time today. Next up is ${nextDue.medicineName} at ${nextDue.doseTime}.`,
      hi: `आज ${total} में से ${taken} खुराक समय पर दर्ज हुईं। अगली खुराक ${nextDue.doseTime} पर ${nextDue.medicineName} है।`,
      ur: `آج ${total} میں سے ${taken} خوراکیں وقت پر درج ہوئیں۔ اگلی خوراک ${nextDue.doseTime} پر ${nextDue.medicineName} ہے۔`,
      te: `ఈ రోజు ${total} లో ${taken} సమయానికి నమోదయ్యాయి. తదుపరి మోతాదు ${nextDue.doseTime} కి ${nextDue.medicineName}.`,
      bn: `আজ ${total}টির মধ্যে ${taken}টি সময়মতো লগ হয়েছে। পরবর্তী ডোজ ${nextDue.doseTime}-এ ${nextDue.medicineName}।`,
      mr: `आज ${total} पैकी ${taken} डोस वेळेवर नोंदवले गेले. पुढील डोस ${nextDue.doseTime} वाजता ${nextDue.medicineName} आहे.`,
      ta: `இன்று ${total}-ல் ${taken} சரியான நேரத்தில் பதிவு செய்யப்பட்டன. அடுத்து ${nextDue.doseTime} மணிக்கு ${nextDue.medicineName}.`,
    };
    return nextMsg[lang];
  }

  const fallbackMsg: Record<SupportedLangCode, string> = {
    en: `${taken} of ${total} doses logged today.`,
    hi: `आज ${total} में से ${taken} खुराक दर्ज की गईं।`,
    ur: `آج ${total} میں سے ${taken} خوراکیں درج کی گئیں۔`,
    te: `ఈ రోజు ${total} లో ${taken} మోతాదులు నమోదయ్యాయి.`,
    bn: `আজ ${total}টির মধ্যে ${taken}টি ডোজ লগ হয়েছে।`,
    mr: `आज ${total} पैकी ${taken} डोस नोंदवले गेले.`,
    ta: `இன்று ${total}-ல் ${taken} மருந்துகள் பதிவு செய்யப்பட்டன.`,
  };
  return fallbackMsg[lang];
}

/**
 * Plain-English / localized Refill Brief for the Refill Runway screen and predictive refill alerts.
 */
export function buildRefillBrief(
  summary: BottleSupplySummary,
  langCode?: string
): string {
  const lang = normalizeLang(langCode);
  const { medicine, remainingPills, pillsPerDay, daysRemaining, runoutDayLabel, queueByDayLabel } =
    summary;
  const unit = pillsPerDay === 1 ? 'pill' : 'pills';

  if (remainingPills <= 0) {
    const emptyMsg: Record<SupportedLangCode, string> = {
      en: `${medicine.name} is empty (0 left). Refill this bottle before your next scheduled dose.`,
      hi: `${medicine.name} खत्म हो गई है (0 शेष)। अगली खुराक से पहले इसे रीफ़िल करें।`,
      ur: `${medicine.name} ختم ہو گئی ہے (0 باقی)۔ اگلی خوراک سے پہلے بوتل دوبارہ بھریں۔`,
      te: `${medicine.name} అయిపోయింది (0 మిగిలాయి). తదుపరి మోతాదుకు ముందే రీఫిల్ చేయండి.`,
      bn: `${medicine.name} শেষ হয়ে গেছে (0টি বাকি)। পরবর্তী ডোজের আগে রিফিল করুন।`,
      mr: `${medicine.name} संपले आहे (0 शिल्लक). पुढील डोसपूर्वी बाटली पुन्हा भरा.`,
      ta: `${medicine.name} தீர்ந்துவிட்டது (0 மீதி). அடுத்த வேளைக்கு முன் நிரப்பவும்.`,
    };
    return emptyMsg[lang];
  }

  if (daysRemaining <= 3) {
    const criticalMsg: Record<SupportedLangCode, string> = {
      en: `At ${pillsPerDay} ${unit} a day, ${medicine.name} hits zero ${runoutDayLabel} morning (${remainingPills} left). Queue your refill by ${queueByDayLabel}.`,
      hi: `रोज़ ${pillsPerDay} गोलियों के हिसाब से ${medicine.name} ${runoutDayLabel} सुबह खत्म हो जाएगी (${remainingPills} बची हैं)। ${queueByDayLabel} तक रीफ़िल मंगवा लें।`,
      ur: `روزانہ ${pillsPerDay} گولیوں کے حساب سے ${medicine.name} ${runoutDayLabel} صبح ختم ہو جائے گی (${remainingPills} باقی)۔ ${queueByDayLabel} تک ریفل کا انتظام کریں۔`,
      te: `రోజుకు ${pillsPerDay} మాత్రల చొప్పున ${medicine.name} ${runoutDayLabel} ఉదయానికి అయిపోతుంది (${remainingPills} మిగిలాయి). ${queueByDayLabel} లోపు రీఫిల్ చేసుకోండి.`,
      bn: `দিনে ${pillsPerDay}টি করে খেলে ${medicine.name} ${runoutDayLabel} সকালে শেষ হবে (${remainingPills}টি বাকি)। ${queueByDayLabel}-এর মধ্যে রিফিল করুন।`,
      mr: `दररोज ${pillsPerDay} गोळ्यांनुसार ${medicine.name} ${runoutDayLabel} सकाळी संपेल (${remainingPills} शिल्लक). ${queueByDayLabel} पर्यंत रीफिल करा.`,
      ta: `நாளொன்றுக்கு ${pillsPerDay} மாத்திரைகள் வீதம் ${medicine.name} ${runoutDayLabel} காலை தீரும் (${remainingPills} மீதி). ${queueByDayLabel} அன்றுக்குள் நிரப்பவும்.`,
    };
    return criticalMsg[lang];
  }

  if (daysRemaining <= 10) {
    const approachingMsg: Record<SupportedLangCode, string> = {
      en: `${daysRemaining} days left on ${medicine.name} (${remainingPills} left at ${pillsPerDay} ${unit}/day). Refill by ${queueByDayLabel} so the weekend doesn't slip.`,
      hi: `रोज़ ${pillsPerDay} गोलियों के हिसाब से ${medicine.name} की ${daysRemaining} दिन की दवा बची है (${remainingPills} शेष)। ${runoutDayLabel} से पहले रीफ़िल की योजना बनाएं।`,
      ur: `روزانہ ${pillsPerDay} گولیوں کے حساب سے ${medicine.name} کی ${daysRemaining} دن کی خوراک باقی ہے (${remainingPills} باقی)۔ ${runoutDayLabel} سے پہلے ریفل کی تیاری کریں۔`,
      te: `రోజుకు ${pillsPerDay} మాత్రల చొప్పున ${medicine.name} ${daysRemaining} రోజులకు సరిపడా ఉంది (${remainingPills} మిగిలాయి). ${runoutDayLabel} లోపు రీఫిల్ ప్లాన్ చేయండి.`,
      bn: `দিনে ${pillsPerDay}টি করে খেলে ${medicine.name} আর ${daysRemaining} দিন চলবে (${remainingPills}টি বাকি)। ${runoutDayLabel}-এর আগে রিফিলের পরিকল্পনা করুন।`,
      mr: `दररोज ${pillsPerDay} गोळ्यांनुसार ${medicine.name} चा ${daysRemaining} दिवसांचा साठा आहे (${remainingPills} शिल्लक). ${runoutDayLabel} पूर्वी रीफिलचे नियोजन करा.`,
      ta: `நாளொன்றுக்கு ${pillsPerDay} மாத்திரைகள் வீதம் ${medicine.name} இன்னும் ${daysRemaining} நாட்களுக்கு உள்ளது (${remainingPills} மீதி). ${runoutDayLabel} முன் நிரப்பத் திட்டமிடுங்கள்.`,
    };
    return approachingMsg[lang];
  }

  const stockedMsg: Record<SupportedLangCode, string> = {
    en: `${medicine.name} is well stocked with ${daysRemaining} days remaining (${remainingPills} pills left at ${pillsPerDay} ${unit} a day).`,
    hi: `${medicine.name} का पर्याप्त स्टॉक है — ${daysRemaining} दिन शेष हैं (रोज़ ${pillsPerDay} के हिसाब से ${remainingPills} बची हैं)।`,
    ur: `${medicine.name} کا کافی ذخیرہ موجود ہے — ${daysRemaining} دن باقی ہیں (روزانہ ${pillsPerDay} کے حساب سے ${remainingPills} باقی)۔`,
    te: `${medicine.name} తగినంత స్టాక్ ఉంది — ${daysRemaining} రోజులు మిగిలాయి (రోజుకు ${pillsPerDay} చొప్పున ${remainingPills} ఉన్నాయి).`,
    bn: `${medicine.name} যথেষ্ট মজুত আছে — ${daysRemaining} দিন বাকি (দিনে ${pillsPerDay}টি হিসাবে ${remainingPills}টি বাকি)।`,
    mr: `${medicine.name} पुरेशा प्रमाणात उपलब्ध आहे — ${daysRemaining} दिवस शिल्लक (दररोज ${pillsPerDay} प्रमाणे ${remainingPills} गोळ्या शिल्लक).`,
    ta: `${medicine.name} போதுமான அளவு உள்ளது — ${daysRemaining} நாட்கள் மீதி (நாளொன்றுக்கு ${pillsPerDay} வீதம் ${remainingPills} மாத்திரைகள் உள்ளன).`,
  };
  return stockedMsg[lang];
}

const FOOD_TIMING_LABELS: Record<SupportedLangCode, Record<string, string>> = {
  en: {
    before_food: 'Take before food',
    after_food: 'Take after food',
    with_food: 'Take with food',
    empty_stomach: 'Take on an empty stomach',
    bedtime: 'Take at bedtime',
    ready: 'Ready to log',
  },
  hi: {
    before_food: 'खाने से पहले लें',
    after_food: 'खाने के बाद लें',
    with_food: 'खाने के साथ लें',
    empty_stomach: 'खाली पेट लें',
    bedtime: 'सोते समय लें',
    ready: 'लॉग करने के लिए तैयार',
  },
  ur: {
    before_food: 'کھانے سے پہلے لیں',
    after_food: 'کھانے کے بعد لیں',
    with_food: 'کھانے کے ساتھ لیں',
    empty_stomach: 'خالی پیٹ لیں',
    bedtime: 'سونے سے پہلے لیں',
    ready: 'لاگ کرنے کے لیے تیار',
  },
  te: {
    before_food: 'భోజనానికి ముందు తీసుకోండి',
    after_food: 'భోజనం తర్వాత తీసుకోండి',
    with_food: 'భోజనంతో తీసుకోండి',
    empty_stomach: 'ఖాళీ కడుపుతో తీసుకోండి',
    bedtime: 'నిద్రపోయే ముందు తీసుకోండి',
    ready: 'నమోదు చేయడానికి సిద్ధం',
  },
  bn: {
    before_food: 'খাওয়ার আগে নিন',
    after_food: 'খাওয়ার পরে নিন',
    with_food: 'খাবারের সাথে নিন',
    empty_stomach: 'খালি পেটে নিন',
    bedtime: 'ঘুমানোর আগে নিন',
    ready: 'লগ করার জন্য প্রস্তুত',
  },
  mr: {
    before_food: 'जेवणापूर्वी घ्या',
    after_food: 'जेवणानंतर घ्या',
    with_food: 'जेवणासोबत घ्या',
    empty_stomach: 'रिकाम्या पोटी घ्या',
    bedtime: 'झोपण्यापूर्वी घ्या',
    ready: 'नोंदवण्यासाठी तयार',
  },
  ta: {
    before_food: 'உணவுக்கு முன் எடுக்கவும்',
    after_food: 'உணவுக்குப் பின் எடுக்கவும்',
    with_food: 'உணவுடன் எடுக்கவும்',
    empty_stomach: 'வெறும் வயிற்றில் எடுக்கவும்',
    bedtime: 'தூங்கும் முன் எடுக்கவும்',
    ready: 'பதிவு செய்யத் தயார்',
  },
};

/**
 * Specific human copy for Persistent Dose Alert notifications (DESIGN.md Surface 2).
 */
export function buildPersistentDoseAlertBody(params: {
  doseTimeLabel: string;
  medicineName: string;
  strength?: string | null;
  foodTiming?: string | null;
  remainingPills?: number | null;
  langCode?: string;
}): string {
  const lang = normalizeLang(params.langCode);
  const medLabel = params.strength
    ? `${params.medicineName} (${params.strength})`
    : params.medicineName;
  const rawKey = (params.foodTiming || '').toLowerCase().replace(/\s+/g, '_');
  const timingDict = FOOD_TIMING_LABELS[lang];
  const mealPhrase =
    rawKey && rawKey !== 'unspecified'
      ? timingDict[rawKey] || (lang === 'en' ? `Take ${params.foodTiming!.replace(/_/g, ' ')}` : timingDict.ready)
      : timingDict.ready;

  const hasCount = typeof params.remainingPills === 'number' && params.remainingPills >= 0;
  const count = params.remainingPills ?? 0;

  const alertTemplates: Record<SupportedLangCode, string> = {
    en: `${params.doseTimeLabel} dose (${medLabel}): ${mealPhrase}.${hasCount ? ` ${count} left — tap to log and keep your rhythm steady.` : ' Tap to log and keep your rhythm steady.'}`,
    hi: `${params.doseTimeLabel} ${medLabel} का समय हो गया है। ${mealPhrase}${hasCount ? ` — बोतल में ${count} गोलियां बची हैं।` : '।'}`,
    ur: `${params.doseTimeLabel} ${medLabel} کا وقت ہو گیا ہے۔ ${mealPhrase}${hasCount ? ` — بوتل میں ${count} گولیاں باقی ہیں۔` : '۔'}`,
    te: `${params.doseTimeLabel} ${medLabel} సమయం అయింది. ${mealPhrase}${hasCount ? ` — బాటిల్‌లో ${count} మాత్రలు మిగిలాయి.` : '.'}`,
    bn: `${params.doseTimeLabel} ${medLabel}-এর সময় হয়েছে। ${mealPhrase}${hasCount ? ` — বোতলে ${count}টি বড়ি বাকি।` : '।'}`,
    mr: `${params.doseTimeLabel} ${medLabel} ची वेळ झाली आहे. ${mealPhrase}${hasCount ? ` — बाटलीत ${count} गोळ्या शिल्लक आहेत.` : '.'}`,
    ta: `${params.doseTimeLabel} ${medLabel} நேரம் ஆகிவிட்டது. ${mealPhrase}${hasCount ? ` — பாட்டிலில் ${count} மாத்திரைகள் மீதி.` : '.'}`,
  };
  return alertTemplates[lang];
}

/**
 * Predictive refill runway warning notification body (DESIGN.md Surface 2).
 */
export function buildRefillWarningAlert(
  summary: BottleSupplySummary,
  langCode?: string
): string {
  const lang = normalizeLang(langCode);
  const { medicine, daysRemaining, queueByDayLabel } = summary;
  if (lang === 'en') {
    if (daysRemaining <= 0) {
      return `${medicine.name} has hit zero. Refill before your next dose so your routine doesn't slip.`;
    }
    return `${daysRemaining} day${daysRemaining === 1 ? '' : 's'} left on ${medicine.name}. Refill by ${queueByDayLabel} so the weekend doesn't slip.`;
  }
  return buildRefillBrief(summary, lang);
}
