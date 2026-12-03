export const CURRICULUM_BOARDS = [
  'State Board',
  'CBSE (Central Board of Secondary Education)',
  'ICSE (Indian Certificate of Secondary Education)',
  'ISC (Indian School Certificate)',
  'IB (International Baccalaureate)',
  'IGCSE / Cambridge International',
  'NIOS (National Institute of Open Schooling)',
  'Matriculation',
  'AP Honours (College Board)',
  'British National Curriculum',
  'Montessori / Early Years',
  'Other (Custom Board)',
] as const;

export const MEDIUM_OF_INSTRUCTION_OPTIONS = [
  'English',
  'Bilingual (English + Regional)',
  'Hindi',
  'Regional / State Language',
  'International Immersion',
] as const;

export const GRADE_RANGE_OPTIONS = [
  'Grade 1 – Grade 12',
  'Pre-K – Grade 12',
  'Grade 1 – Grade 10',
  'Grade 1 – Grade 8',
  'Grade 6 – Grade 12',
  'Grade 11 – Grade 12 (Senior Secondary)',
] as const;

export const SCHOOL_FACILITY_OPTIONS = [
  'Science Laboratories',
  'Computer Lab',
  'Library & Digital Archive',
  'Transport Fleet',
  'Auditorium & Sports Complex',
  'Medical / Sick Bay',
  'RFID & Biometric Attendance',
] as const;

export interface PeriodTiming {
  period: number;
  session: 'Morning' | 'Afternoon';
  start: string;
  end: string;
}

export interface DailyScheduleTimings {
  periods: PeriodTiming[];
  lunchStart: string;
  lunchEnd: string;
  morningEnd: string;
  afternoonStart: string;
  computedEndTime: string;
}

function parseMinutes(hhmm: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec((hhmm || '').trim());
  if (!match) return 8 * 60 + 30;
  const h = Math.min(23, Math.max(0, Number(match[1])));
  const m = Math.min(59, Math.max(0, Number(match[2])));
  return h * 60 + m;
}

export function formatMinutes24(totalMinutes: number): string {
  const wrapped = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatTime12h(hhmm: string): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec((hhmm || '').trim());
  if (!match) return hhmm;
  const h24 = Number(match[1]);
  const m = match[2];
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${m} ${suffix}`;
}

export function computeDailyTimings(params: {
  startTime?: string;
  periodsPerDay?: number;
  periodMinutes?: number;
  lunchAfterPeriod?: number;
  lunchMinutes?: number;
}): DailyScheduleTimings {
  const startMins = parseMinutes(params.startTime || '08:30');
  const totalPeriods = Math.max(1, Math.min(12, Math.round(params.periodsPerDay || 8)));
  const pDuration = Math.max(15, Math.min(120, Math.round(params.periodMinutes || 45)));
  const lunchAfter = Math.max(1, Math.min(totalPeriods - 1, Math.round(params.lunchAfterPeriod || 4)));
  const lunchDur = Math.max(10, Math.min(90, Math.round(params.lunchMinutes || 45)));

  const periods: PeriodTiming[] = [];
  let cursor = startMins;
  let lunchStart = formatMinutes24(cursor);
  let lunchEnd = formatMinutes24(cursor + lunchDur);

  for (let p = 1; p <= totalPeriods; p++) {
    const pStart = formatMinutes24(cursor);
    cursor += pDuration;
    const pEnd = formatMinutes24(cursor);
    periods.push({
      period: p,
      session: p <= lunchAfter ? 'Morning' : 'Afternoon',
      start: pStart,
      end: pEnd,
    });

    if (p === lunchAfter) {
      lunchStart = pEnd;
      cursor += lunchDur;
      lunchEnd = formatMinutes24(cursor);
    }
  }

  return {
    periods,
    lunchStart,
    lunchEnd,
    morningEnd: lunchStart,
    afternoonStart: lunchEnd,
    computedEndTime: formatMinutes24(cursor),
  };
}
