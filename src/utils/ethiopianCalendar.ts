// Ethiopian Calendar (Ge'ez / Amharic / Afaan Oromoo) <-> Gregorian Calendar Converter
// Handles Meskerem 1 - Pagume 5/6 (leap years every 4th year when ethYear % 4 === 3).

export type EthLang = 'am' | 'en' | 'om';

export interface EthiopianDate {
  year: number;
  month: number; // 1..13 (13 = Pagume)
  day: number; // 1..30 (Pagume 1..5 or 1..6)
  weekday: number; // 0=Sunday..6=Saturday
}

const ETH_MONTHS_AM = [
  'መስከረም',
  'ጥቅምት',
  'ኅዳር',
  'ታኅሣሥ',
  'ጥር',
  'የካቲት',
  'መጋቢት',
  'ሚያዝያ',
  'ግንቦት',
  'ሰኔ',
  'ሐምሌ',
  'ነሐሴ',
  'ጳጉሜን',
];

const ETH_MONTHS_EN = [
  'Meskerem',
  'Tikimt',
  'Hidar',
  'Tahsas',
  'Tir',
  'Yekatit',
  'Megabit',
  'Miazia',
  'Ginbot',
  'Sene',
  'Hamle',
  'Nehase',
  'Pagume',
];

const ETH_MONTHS_OM = [
  'Fulbaana',
  'Onkoloolessa',
  'Sadaasa',
  'Muddee',
  'Amajjii',
  'Guraandhala',
  'Bitooteessa',
  'Ebila',
  'Caamsaa',
  'Waxabajjii',
  'Adoolessa',
  'Hagayya',
  'Qaammee',
];

const WEEKDAYS_AM = ['እሑድ', 'ሰኞ', 'ማክሰኞ', 'ረቡዕ', 'ሐሙስ', 'ዓርብ', 'ቅዳሜ'];
const WEEKDAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WEEKDAYS_OM = ['Dilbata', 'Wiixata', 'Kibxata', 'Roobii', 'Kamisa', 'Jimaata', 'Sanbata'];

// Julian Day Number at Gregorian midnight UTC
export function gregorianToJdn(year: number, month: number, day: number): number {
  const a = Math.floor((14 - month) / 12);
  const y = year + 4800 - a;
  const m = month + 12 * a - 3;
  return (
    day +
    Math.floor((153 * m + 2) / 5) +
    365 * y +
    Math.floor(y / 4) -
    Math.floor(y / 100) +
    Math.floor(y / 400) -
    32045
  );
}

// Ethiopian Epoch JDN = 1723856 (29 Aug 8 AD Julian / Meskerem 1, 1 E.C.)
const ETHIOPIAN_EPOCH = 1723856;

export function isEthiopianLeapYear(ethYear: number): boolean {
  return ((ethYear % 4) + 4) % 4 === 3;
}

export function getEthiopianMonthDays(ethYear: number, ethMonth: number): number {
  if (ethMonth < 13) return 30;
  return isEthiopianLeapYear(ethYear) ? 6 : 5;
}

export function ethiopianToJdn(year: number, month: number, day: number): number {
  return (
    ETHIOPIAN_EPOCH +
    365 +
    365 * (year - 1) +
    Math.floor(year / 4) +
    30 * (month - 1) +
    day -
    31
  );
}

export function jdnToEthiopian(jdn: number, weekday = 0): EthiopianDate {
  const r = (((jdn - ETHIOPIAN_EPOCH) % 1461) + 1461) % 1461;
  const n = (r % 365) + 365 * Math.floor(r / 1460);
  const year =
    4 * Math.floor((jdn - ETHIOPIAN_EPOCH) / 1461) +
    Math.floor(r / 365) -
    Math.floor(r / 1460);
  const month = Math.floor(n / 30) + 1;
  const day = (n % 30) + 1;
  return { year, month, day, weekday };
}

export function jdnToGregorian(jdn: number): Date {
  const a = jdn + 32044;
  const b = Math.floor((4 * a + 3) / 146097);
  const c = a - Math.floor((146097 * b) / 4);
  const d = Math.floor((4 * c + 3) / 1461);
  const e = c - Math.floor((1461 * d) / 4);
  const m = Math.floor((5 * e + 2) / 153);
  const day = e - Math.floor((153 * m + 2) / 5) + 1;
  const month = m + 3 - 12 * Math.floor(m / 10);
  const year = 100 * b + d - 4800 + Math.floor(m / 10);
  return new Date(Date.UTC(year, month - 1, day));
}

export function toEthiopianDate(input: Date | string): EthiopianDate {
  let d: Date;
  if (typeof input === 'string') {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(input.trim());
    if (m) {
      const y = Number(m[1]);
      const mo = Number(m[2]);
      const da = Number(m[3]);
      d = new Date(Date.UTC(y, mo - 1, da));
    } else {
      d = new Date(input);
    }
  } else {
    d = input;
  }
  const gy = d.getUTCFullYear();
  const gm = d.getUTCMonth() + 1;
  const gd = d.getUTCDate();
  const jdn = gregorianToJdn(gy, gm, gd);
  return jdnToEthiopian(jdn, d.getUTCDay());
}

export function ethiopianToGregorian(ethYear: number, ethMonth: number, ethDay: number): Date {
  const jdn = ethiopianToJdn(ethYear, ethMonth, ethDay);
  return jdnToGregorian(jdn);
}

export function getEthiopianMonthName(month: number, lang: EthLang = 'am'): string {
  const idx = Math.max(0, Math.min(12, month - 1));
  if (lang === 'am') return ETH_MONTHS_AM[idx];
  if (lang === 'om') return ETH_MONTHS_OM[idx];
  return ETH_MONTHS_EN[idx];
}

export function formatEthiopianDate(input: Date | string, lang: EthLang = 'am'): string {
  const eth = toEthiopianDate(input);
  const monthName = getEthiopianMonthName(eth.month, lang);
  const weekdayName =
    lang === 'am'
      ? WEEKDAYS_AM[eth.weekday]
      : lang === 'om'
      ? WEEKDAYS_OM[eth.weekday]
      : WEEKDAYS_EN[eth.weekday];
  const suffix = lang === 'am' ? 'ዓ.ም' : lang === 'om' ? 'B.A.' : 'E.C.';
  return `${weekdayName}፣ ${monthName} ${eth.day} ቀን ${eth.year} ${suffix}`
    .replace('፣ ', lang === 'am' ? '፣ ' : ', ')
    .replace(' ቀን ', lang === 'am' ? ' ቀን ' : ' ');
}

export function formatDualDate(input: Date | string, lang: EthLang = 'am'): { ethiopian: string; gregorian: string } {
  const d = typeof input === 'string' && /^\d{4}-\d{2}-\d{2}/.test(input)
    ? new Date(`${input.slice(0, 10)}T00:00:00Z`)
    : new Date(input);
  const eth = formatEthiopianDate(d, lang);
  const greg = d.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  return { ethiopian: eth, gregorian: greg };
}

export function formatDualDateText(input: Date | string, lang: EthLang = 'am'): string {
  const d = formatDualDate(input, lang);
  return `${d.ethiopian} (${d.gregorian})`;
}

export interface CalendarCell {
  isoDate: string;
  gregDay: number;
  inCurrentMonth: boolean;
  eth: EthiopianDate;
}

export function getGregorianMonthGrid(year: number, monthIndex0: number): CalendarCell[] {
  const firstDay = new Date(Date.UTC(year, monthIndex0, 1));
  const startOffset = firstDay.getUTCDay(); // 0 = Sunday
  const gridStart = new Date(Date.UTC(year, monthIndex0, 1 - startOffset));
  const cells: CalendarCell[] = [];
  for (let i = 0; i < 42; i++) {
    const cellDate = new Date(gridStart.getTime() + i * 86400000);
    const isoDate = cellDate.toISOString().slice(0, 10);
    cells.push({
      isoDate,
      gregDay: cellDate.getUTCDate(),
      inCurrentMonth: cellDate.getUTCMonth() === monthIndex0,
      eth: toEthiopianDate(cellDate),
    });
  }
  return cells;
}
