/**
 * Vratha (observance) date calculations
 * Ported from PyJHora vratha.py
 *
 * Calculates dates for pradosham, sankranti, amavasya, pournami,
 * ekadashi, shivarathri, and other Hindu observances.
 */

import type { Place, JhoraDate } from '../types';
import { gregorianToJulianDay, julianDayToGregorian, addDays } from '../utils/julian';
import {
  sunrise as drikSunrise,
  sunset as drikSunset,
} from '../ephemeris/swe-adapter';
import {
  vaara,
  calculateTithi,
  calculateNakshatra,
  calculateYoga,
  tamilSolarMonthAndDate,
} from './drik';
import {
  lookupFestivals,
  type FestivalEntry,
  type FestivalLanguage,
} from '../data/festivals';

// ============================================================================
// CONSTANTS
// ============================================================================

const SUKLA_ASHTAMI = 8;
const KRISHNA_ASHTAMI = 23;
const PURATTAASI = 6;
const CHANDRA_DARSHAN_TITHI = [1];
const THIRD_CRESCENT_TITHI = [3];
const AMAVASYA_TITHI = [30];
const POURNAMI_TITHI = [15];
const SASHTI_TITHI = [6];
const SANKATAHARA_CHATHURTHI_TITHI = [19];
const SHIVARATHRI_TITHI = [29];
const PRADOSHAM_TITHI = [13, 28];
const EKADHASHI_TITHI = [11, 26];
const SRARTHA_YOGAS = [17, 27];
const SANKRANTHI_INCREMENT_DAYS = 28;
const MAHALAYA_PAKSHA_DAYS = 17;

/** Pradosham window offset from sunset in hours */
export const PRADOSHAM_SUNSET_OFFSET: [number, number] = [-1.5, 1.5];

/** Ekadashi names */
export const EKADHASHI_LIST = [
  'varuthini', 'mohini', 'apara', 'nirjala', 'yogini', 'devshayani', 'kamika',
  'shravan_puthraada', 'parivarthini', 'aja', 'indhra', 'paapankusha', 'raama',
  'devathuna', 'uthapanna', 'mokshadha', 'saphala', 'pausha_puthraada',
  'sathilla', 'jaya', 'vijaya', 'kaamadha', 'paapamochani',
];

/** Manvaadhi tithis: key -> [tithi, tamilMonth] */
export const MANVAADHI_TITHIS: Record<string, [number, number]> = {
  swayambhuva_manvadhi: [3, 1], swarochisha_manvadhi: [15, 1], uttama_manvadhi: [15, 8],
  tamasa_manvadhi: [12, 8], raivata_manvadhi: [10, 4], chakshusha_manvadhi: [15, 4],
  vaivaswata_manvadhi: [15, 3], savarni_manvadhi: [15, 12], daksha_savarni_manvadhi: [9, 7],
  brahma_savarni_manvadhi: [7, 11], dharma_savarni_manvadhi: [11, 10],
  rudra_savarni_manvadhi: [3, 6], daiva_savarni_manvadhi: [30, 5],
  indra_savarni_manvadhi: [23, 5],
};

/** Ashtaka tithis: key -> array of [tithi, tamilMonth] */
export const ASHTAKA_TITHIS: Record<string, Array<[number, number]>> = {
  purvedyu: [[22, 6], [22, 9], [22, 10], [22, 11], [22, 12]],
  ashtaka: [[23, 6], [23, 9], [23, 10], [23, 11], [23, 12]],
  anuvashtaka: [[24, 6], [24, 9], [24, 10], [24, 11], [24, 12]],
};

/** Yugadhi tithis: key -> [tithi, tamilMonth] */
export const YUGADHI_TITHIS: Record<string, [number, number]> = {
  dwapara_yuga: [30, 11], tretha_yuga: [3, 2], kali_yuga: [28, 6], sathya_yuga: [9, 8],
};

/** Vinayaka Chathurthi tithis */
export const VINAYAKA_CHATHURTHI_TITHIS: Record<string, [number, number]> = {
  vinayaka_chathurthi: [4, 5],
};

/** Special vratha type mapping */
export const SPECIAL_VRATHA_MAP: Record<string, string> = {
  pradosham: 'pradosham',
  sankranti: 'sankranti',
  amavasya: 'amavasya',
  pournami: 'pournami',
  ekadhashi: 'ekadhashi',
  sashti: 'sashti',
  sankatahara_chathurthi: 'sankatahara_chathurthi',
  vinayaka_chathurthi: 'vinayaka_chathurthi',
  shivarathri: 'shivarathri',
  chandra_dharshan: 'chandra_dharshan',
  moondraam_pirai: 'moondraam_pirai',
  srartha: 'srartha',
  ashtaka: 'ashtaka',
  manvaadhi: 'manvaadhi',
  yugadhi: 'yugadhi',
  mahalaya_paksha: 'mahalaya_paksha',
  sathyanarayana_puja: 'sathyanarayana_puja',
  durgashtami: 'durgashtami',
  kaalashtami: 'kaalashtami',
};

// ============================================================================
// TYPES
// ============================================================================

export interface VrathaDate {
  date: [number, number, number]; // [year, month, day]
  startTime: number;
  endTime: number;
  tag: string;
}

// ============================================================================
// HELPER: advance/retreat date
// ============================================================================

function nextDay(date: JhoraDate, days: number): JhoraDate {
  const d = new Date(date.year, date.month - 1, date.day + days);
  return { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() };
}

function dateToTuple(d: JhoraDate): [number, number, number] {
  return [d.year, d.month, d.day];
}

function tupleToDate(t: [number, number, number]): JhoraDate {
  return { year: t[0], month: t[1], day: t[2] };
}

// ============================================================================
// TITHI DATES
// ============================================================================

/**
 * Find dates when given tithis occur between start and end dates.
 * If endDate is null, finds the next occurrence only.
 */
// no-parity: py tithi_dates returns localized tuples (needs set_language); shapes diverge intentionally
export function tithiDates(
  place: Place,
  startDate: JhoraDate,
  endDate: JhoraDate | null,
  tithiIndexList: number[],
  tagT: string = ''
): VrathaDate[] {
  const jdStart = gregorianToJulianDay(startDate, { hour: 6, minute: 30, second: 0 });
  const sr = drikSunrise(jdStart, place);
  const sunriseHours = sr.localTime + 0.5;

  const effectiveEnd = endDate ?? nextDay(startDate, 365);
  let curJd = gregorianToJulianDay(startDate, { hour: Math.floor(sunriseHours), minute: 0, second: 0 });
  const endJd = gregorianToJulianDay(effectiveEnd, { hour: Math.floor(sunriseHours), minute: 0, second: 0 });

  const results: VrathaDate[] = [];
  const skipDays = tithiIndexList.length > 1 ? 1 : 14;

  while (curJd < endJd) {
    const curTithi = calculateTithi(curJd, place);
    const { date: curDate } = julianDayToGregorian(curJd);

    if (tithiIndexList.includes(curTithi.number)) {
      const paksha = curTithi.number <= 15 ? 'Sukla' : 'Krishna';
      const tag = `${paksha} / Tithi ${curTithi.number}${tagT ? ' / ' + tagT : ''}`;
      results.push({
        date: dateToTuple(curDate),
        startTime: curTithi.startTime,
        endTime: curTithi.endTime,
        tag,
      });
      if (endDate === null) return results;
      curJd += skipDays;
    }
    curJd += 1;
  }

  return results;
}

// ============================================================================
// NAKSHATRA DATES
// ============================================================================

/**
 * Find dates when given nakshatras occur between start and end dates.
 */
// no-parity: py nakshathra_dates returns localized tuples (needs set_language); shapes diverge intentionally
export function nakshatraDates(
  place: Place,
  startDate: JhoraDate,
  endDate: JhoraDate | null,
  nakshatraIndexList: number[]
): VrathaDate[] {
  const effectiveEnd = endDate ?? nextDay(startDate, 365);
  let curJd = gregorianToJulianDay(startDate, { hour: 0, minute: 0, second: 0 });
  const endJd = gregorianToJulianDay(effectiveEnd, { hour: 0, minute: 0, second: 0 });

  const results: VrathaDate[] = [];
  const skipDays = nakshatraIndexList.length > 1 ? 1 : 26;

  while (curJd < endJd) {
    const curNak = calculateNakshatra(curJd, place);
    const { date: curDate } = julianDayToGregorian(curJd);

    if (nakshatraIndexList.includes(curNak.number)) {
      const tag = `Nakshatra ${curNak.number}`;
      results.push({
        date: dateToTuple(curDate),
        startTime: curNak.startTime,
        endTime: curNak.endTime,
        tag,
      });
      if (endDate === null) return results;
      curJd += skipDays;
    }
    curJd += 1;
  }

  return results;
}

// ============================================================================
// YOGA DATES
// ============================================================================

/**
 * Find dates when given yogas occur between start and end dates.
 */
// no-parity: py yoga_dates returns localized tuples (needs set_language); shapes diverge intentionally
export function yogaDates(
  place: Place,
  startDate: JhoraDate,
  endDate: JhoraDate | null,
  yogaIndexList: number[],
  tagY: string = ''
): VrathaDate[] {
  const effectiveEnd = endDate ?? nextDay(startDate, 365);
  let curJd = gregorianToJulianDay(startDate, { hour: 0, minute: 0, second: 0 });
  const endJd = gregorianToJulianDay(effectiveEnd, { hour: 0, minute: 0, second: 0 });

  const results: VrathaDate[] = [];
  const skipDays = yogaIndexList.length > 0 ? 1 : 26;

  while (curJd < endJd) {
    const curYoga = calculateYoga(curJd, place);
    const { date: curDate } = julianDayToGregorian(curJd);

    if (yogaIndexList.includes(curYoga.number)) {
      const tag = `Yoga ${curYoga.number}${tagY ? ' / ' + tagY : ''}`;
      results.push({
        date: dateToTuple(curDate),
        startTime: 0,
        endTime: curYoga.endTime,
        tag,
      });
      if (endDate === null) return results;
      curJd += skipDays;
    }
    curJd += 1;
  }

  return results;
}

// ============================================================================
// SPECIAL VRATHA DATE FUNCTIONS
// ============================================================================

/** Amavasya dates */
export function amavasyaDates(place: Place, start: JhoraDate, end: JhoraDate | null): VrathaDate[] {
  return tithiDates(place, start, end, AMAVASYA_TITHI, 'Amavasya');
}

/** Pournami dates */
export function pournamiDates(place: Place, start: JhoraDate, end: JhoraDate | null): VrathaDate[] {
  return tithiDates(place, start, end, POURNAMI_TITHI, 'Pournami');
}

/** Sashti dates */
export function sashtiDates(place: Place, start: JhoraDate, end: JhoraDate | null): VrathaDate[] {
  return tithiDates(place, start, end, SASHTI_TITHI, 'Sashti');
}

/** Sankatahara Chathurthi dates */
export function sankataharaChathurthiDates(place: Place, start: JhoraDate, end: JhoraDate | null): VrathaDate[] {
  return tithiDates(place, start, end, SANKATAHARA_CHATHURTHI_TITHI, 'Sankatahara Chathurthi');
}

/** Shivarathri dates */
export function shivarathriDates(place: Place, start: JhoraDate, end: JhoraDate | null): VrathaDate[] {
  return tithiDates(place, start, end, SHIVARATHRI_TITHI, 'Shivarathri');
}

/** Ekadashi dates */
export function ekadhashiDates(place: Place, start: JhoraDate, end: JhoraDate | null): VrathaDate[] {
  return tithiDates(place, start, end, EKADHASHI_TITHI, 'Ekadashi');
}

/** Srartha yoga dates */
export function srarthaYogaDates(place: Place, start: JhoraDate, end: JhoraDate | null): VrathaDate[] {
  return yogaDates(place, start, end, SRARTHA_YOGAS, 'Srartha');
}

// ============================================================================
// PRADOSHAM
// ============================================================================

/**
 * Find pradosham dates between start and end dates.
 * Pradosham occurs on Trayodashi (13th tithi of each paksha).
 */
// no-parity: py pradosham_dates returns localized tuples (needs set_language); shapes diverge intentionally
export function pradoshamDates(
  place: Place,
  startDate: JhoraDate,
  endDate: JhoraDate | null
): VrathaDate[] {
  const pDates = tithiDates(place, startDate, endDate, PRADOSHAM_TITHI);
  const results: VrathaDate[] = [];
  const PRADOSHA_DAYS = ['Bhanu', 'Soma', 'Bhauma', 'Saumya', 'Guru', 'Bhrigu', 'Sthira'];

  for (const pdate of pDates) {
    const jd = gregorianToJulianDay(tupleToDate(pdate.date), { hour: 12, minute: 0, second: 0 });
    const ss = drikSunset(jd, place);
    const sunsetHours = ss.localTime;
    const pradoshamStart = sunsetHours + PRADOSHAM_SUNSET_OFFSET[0];
    const pradoshamEnd = sunsetHours + PRADOSHAM_SUNSET_OFFSET[1];
    const day = vaara(jd);
    const tag = `${PRADOSHA_DAYS[day]} Pradosham / ${pdate.tag}`;
    results.push({
      date: pdate.date,
      startTime: pradoshamStart,
      endTime: pradoshamEnd,
      tag,
    });
    if (endDate === null) return results;
  }

  return results;
}

// ============================================================================
// CONJUNCTION DETECTION
// ============================================================================

/**
 * Check if two planets are in conjunction (within given separation in degrees).
 * Excludes Lagna, Sun, Moon, Rahu, and Ketu (checks Mars through Saturn).
 */
export interface ConjunctionResult {
  date: [number, number, number];
  planets: Array<[number, number]>;
}

// ============================================================================
// DURGASHTAMI / KAALASHTAMI
// ============================================================================

// no-parity: py durgashtami_dates returns localized tuples (needs set_language); shapes diverge intentionally
export function durgashtamiDates(place: Place, start: JhoraDate, end: JhoraDate | null): VrathaDate[] {
  return tithiDates(place, start, end, [SUKLA_ASHTAMI], 'Durgashtami');
}

// no-parity: py kaalashtami_dates returns localized tuples (needs set_language); shapes diverge intentionally
export function kaalashtamiDates(place: Place, start: JhoraDate, end: JhoraDate | null): VrathaDate[] {
  return tithiDates(place, start, end, [KRISHNA_ASHTAMI], 'Kaalashtami');
}

// ============================================================================
// SATHYANARAYANA PUJA
// ============================================================================

// no-parity: py sathyanarayana_puja_dates returns localized tuples (needs set_language); shapes diverge intentionally
export function sathyanarayanaPujaDates(place: Place, start: JhoraDate, end: JhoraDate | null): VrathaDate[] {
  return tithiDates(place, start, end, POURNAMI_TITHI, 'Sathyanarayana Puja');
}

// ============================================================================
// SPECIAL VRATHA DISPATCHER
// ============================================================================

/**
 * Find special vratha dates by type.
 * @param vrathaType - One of the keys in SPECIAL_VRATHA_MAP
 */
// no-parity: py special_vratha_dates returns localized tuples (needs set_language); shapes diverge intentionally
export function specialVrathaDates(
  place: Place,
  startDate: JhoraDate,
  endDate: JhoraDate | null,
  vrathaType: string
): VrathaDate[] | null {
  const key = vrathaType.toLowerCase();
  if (!(key in SPECIAL_VRATHA_MAP)) return null;

  switch (key) {
    case 'pradosham': return pradoshamDates(place, startDate, endDate);
    case 'amavasya': return amavasyaDates(place, startDate, endDate);
    case 'pournami': return pournamiDates(place, startDate, endDate);
    case 'ekadhashi': return ekadhashiDates(place, startDate, endDate);
    case 'sashti': return sashtiDates(place, startDate, endDate);
    case 'sankatahara_chathurthi': return sankataharaChathurthiDates(place, startDate, endDate);
    case 'shivarathri': return shivarathriDates(place, startDate, endDate);
    case 'durgashtami': return durgashtamiDates(place, startDate, endDate);
    case 'kaalashtami': return kaalashtamiDates(place, startDate, endDate);
    case 'sathyanarayana_puja': return sathyanarayanaPujaDates(place, startDate, endDate);
    case 'srartha': return srarthaYogaDates(place, startDate, endDate);
    default: return null;
  }
}

// ============================================================================
// FESTIVAL DATABASE LOOKUP
// ============================================================================

export { type FestivalEntry, type FestivalLanguage } from '../data/festivals';
export { lookupFestivals, searchFestivals, getFestivalName, FESTIVAL_DATA } from '../data/festivals';

/**
 * Get festivals occurring on a given Julian day and place.
 *
 * Replicates the Python `get_festivals_of_the_day` from vratha.py.
 * It checks the festival database against the day's tithi, nakshatra,
 * tamil month/day, and vaara for each calendar type (solar=0, amanta=1, purnimanta=2).
 *
 * For calendar_type 0 (solar), it uses tithi + nakshatra + tamil solar month/day.
 * For calendar_type 1 and 2 (lunar), in a full port the vedic_date function would
 * be used. Here we check against the solar criteria since the lunar date functions
 * are not yet ported. Festivals with calendarType 1 or 2 are matched by tithi
 * and nakshatra alone (month matching uses tamilMonth from the solar calendar as
 * an approximation until lunar month calculation is ported).
 *
 * @param festivalNameContains - Optional substring filter on English festival name
 */
// @parity: py=get_festivals_of_the_day
export function getFestivalsOfTheDay(
  jd: number,
  place: Place,
  festivalNameContains?: string,
): FestivalEntry[] {
  // Get tithi(s) for the day
  const tithiResult = calculateTithi(jd, place);
  const tithis: number[] = [tithiResult.number];
  // If tithi ends before end of day, the next tithi is also active
  if (tithiResult.endTime < 24) {
    const nextTithi = (tithiResult.number % 30) + 1;
    tithis.push(nextTithi);
  }

  // Get nakshatra(s)
  const nakResult = calculateNakshatra(jd, place);
  const nakshatras: number[] = [nakResult.number];
  if (nakResult.endTime < 24) {
    const nextNak = (nakResult.number % 27) + 1;
    nakshatras.push(nextNak);
  }

  // Vaara (Python uses 1-based with Sun=1; our vaara() returns 0-based with Sun=0)
  const dayOfWeek = vaara(jd) + 1;

  // Tamil solar month/day via sankranti calculation, matching Python's
  // tamil_solar_month_and_date (0-based month -> +1 for festival data).
  // Note: Python uses lunar_month_date for calendar types 1/2; the solar
  // month/day is used here for all types until lunar month is available sync.
  const [tm0, td] = tamilSolarMonthAndDate(jd, place);
  const tamilMonth = tm0 + 1;
  const tamilDay = td;

  // Look up festivals for each calendar type
  const results: FestivalEntry[] = [];
  const seen = new Set<string>();

  for (const calType of [0, 1, 2]) {
    const matches = lookupFestivals({
      tithi: tithis,
      nakshatra: nakshatras,
      tamilMonth,
      tamilDay,
      vaara: dayOfWeek,
      calendarType: calType,
    });

    for (const m of matches) {
      // Deduplicate by English name + tithi + month combination
      const key = `${m.en}|${m.tithi}|${m.tamilMonth}`;
      if (seen.has(key)) continue;
      seen.add(key);

      if (festivalNameContains) {
        if (!m.en.toLowerCase().includes(festivalNameContains.toLowerCase())) {
          continue;
        }
      }
      results.push(m);
    }
  }

  return results;
}

// ============================================================================
// PYTHON 1:1 PARITY LAYER FOR ALL 30 vratha.py FUNCTIONS
// ============================================================================

import msgStringsEn from '../data/msg-strings-en.json';
import listValuesEn from '../data/list-values-en.json';
import {
  moonset as drikMoonset,
  sunsetAsync as drikSunsetAsync,
  moonsetAsync as drikMoonsetAsync,
} from '../ephemeris/swe-adapter';
import {
  julianDayNumber,
  type DateLike,
  type TimeLike,
} from '../utils/julian';
import {
  tithiUsingPlanetSpeed,
  nakshatraSync,
  yogamUsingPlanetSpeed,
  nextSankrantiDate,
  lunarMonthDateAsync,
  planetaryPositions,
} from './drik';
import { FESTIVAL_DATA } from '../data/festivals';

type PyDateTuple = [number, number, number];
type PyDateInput = JhoraDate | PyDateTuple;

function toJhoraDate(d: PyDateInput): JhoraDate {
  if (Array.isArray(d)) return { year: d[0], month: d[1], day: d[2] };
  return { year: d.year, month: d.month, day: d.day };
}

function sweJulday(year: number, month: number, day: number, hours = 0.0): number {
  return gregorianToJulianDay({ year, month, day }, { hour: 0, minute: 0, second: 0 }) + hours / 24.0;
}

function jdToYmd(jd: number): PyDateTuple {
  const { date } = julianDayToGregorian(jd);
  return [date.year, date.month, date.day];
}

function jdToYmdHours(jd: number): [number, number, number, number] {
  const { date, time } = julianDayToGregorian(jd);
  const frac = (jd + 0.5) - Math.floor(jd + 0.5);
  const hrs = frac * 24;
  void time;
  return [date.year, date.month, date.day, hrs];
}

function shiftPanchangaDay(d: JhoraDate, deltaDays: number): JhoraDate {
  const jd = sweJulday(d.year, d.month, d.day, 0.0) + deltaDays;
  const [y, m, day] = jdToYmd(jd);
  return { year: y, month: m, day };
}

function getFractionPy(startTime: number, endTime: number, curTime: number): number {
  if (endTime === startTime) return 0;
  return (endTime - curTime) / (endTime - startTime);
}

function compareTuples(a: unknown[], b: unknown[]): number {
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const x = a[i];
    const y = b[i];
    if (Array.isArray(x) && Array.isArray(y)) {
      const c = compareTuples(x, y);
      if (c !== 0) return c;
    } else if (typeof x === 'number' && typeof y === 'number') {
      if (x !== y) return x - y;
    } else if (typeof x === 'string' && typeof y === 'string') {
      if (x < y) return -1;
      if (x > y) return 1;
    }
  }
  return a.length - b.length;
}

function entryToCsvRow(e: FestivalEntry): Record<string, string> {
  return {
    Festival_name: e.name,
    Tithi: e.tithi === null ? '' : String(e.tithi),
    Nakshatra: e.nakshatra === null ? '' : String(e.nakshatra),
    tamil_month: e.tamilMonth === null ? '' : String(e.tamilMonth),
    tamil_day: e.tamilDay === null ? '' : String(e.tamilDay),
    vaara: e.vaara === null ? '' : String(e.vaara),
    adhik_maasa: e.adhikMaasa === null ? '' : String(e.adhikMaasa),
    calendar_type: String(e.calendarType),
    icon_file: e.icon,
    Festival_en: e.en,
    Festival_ta: e.ta,
    Festival_te: e.te,
    Festival_ka: e.ka,
    Festival_hi: e.hi,
    Festival_ml: e.ml,
  };
}

const RES = msgStringsEn as Record<string, string>;

// @parity: py=load_festival_data
export function loadFestivalDataPy(_filePath?: string): null {
  // FESTIVAL_DATA is pre-bundled in TS; Python load_festival_data populates module global and returns None.
  return null;
}

// @parity: py=get_festival
export function getFestivalPy(
  tithi: number | null = null,
  nakshatra: number | null = null,
  tamilMonth: number | null = null,
  tamilDay: number | null = null,
  vaaraVal: number | null = null,
  adhikMaasa: number | null = null,
): Record<string, string>[] {
  const criteria: Record<string, number | null> = {
    Tithi: tithi,
    Nakshatra: nakshatra,
    tamil_month: tamilMonth,
    tamil_day: tamilDay,
    vaara: vaaraVal,
    adhik_maasa: adhikMaasa,
  };
  const out: Record<string, string>[] = [];
  for (const entry of FESTIVAL_DATA) {
    const row = entryToCsvRow(entry);
    let match = true;
    for (const [key, val] of Object.entries(criteria)) {
      if (row[key]) {
        if (val === null || val === undefined || Number.isNaN(Number(row[key])) || Number(row[key]) !== Number(val)) {
          match = false;
          break;
        }
      }
    }
    if (match) out.push(row);
  }
  return out;
}

async function getFestivalsOfTheDayCsvPy(
  jd: number,
  place: Place,
  festivalNameContains: string | null = null,
): Promise<Record<string, string>[]> {
  const [y, m, d] = jdToYmd(jd);
  const dateIn: JhoraDate = { year: y, month: m, day: d };
  const tRet = tithiUsingPlanetSpeed(jd, place);
  const tithis = tRet.length > 3 ? [tRet[0]!, tRet[3]!] : [tRet[0]!];
  const nRet = nakshatraSync(jd, place);
  const naks = nRet.length > 3 ? [nRet[0]!, nRet[3]!] : [nRet[0]!];
  const dayId = vaara(jd);

  const buildCriteria = async (calOpt: boolean | null) => {
    let tm = 0;
    let td = 0;
    let adhik: boolean | number | null = null;
    if (calOpt === null) {
      [tm, td] = tamilSolarMonthAndDate(dateIn, place);
    } else {
      const lmd = await lunarMonthDateAsync(jd, place, calOpt);
      tm = lmd[0] - 1;
      td = lmd[1];
      adhik = lmd[3] ? 1 : 0;
    }
    return {
      Tithi: tithis,
      Nakshatra: naks,
      tamil_month: tm + 1,
      tamil_day: td,
      vaara: dayId + 1,
      adhik_maasa: adhik,
    };
  };

  const criteriaList = [
    await buildCriteria(null),
    await buildCriteria(false),
    await buildCriteria(true),
  ];
  const needle = festivalNameContains ? festivalNameContains.toLowerCase() : null;
  const out: Record<string, string>[] = [];

  for (const entry of FESTIVAL_DATA) {
    if (needle !== null && !entry.en.toLowerCase().includes(needle)) continue;
    const row = entryToCsvRow(entry);
    const crit = criteriaList[entry.calendarType]!;
    let match = true;
    for (const [key, val] of Object.entries(crit)) {
      if (row[key]) {
        const target = Number(row[key]);
        if (Array.isArray(val)) {
          if (!val.some((v) => target === Number(v))) {
            match = false;
            break;
          }
        } else if (val === null || val === undefined || target !== Number(val)) {
          match = false;
          break;
        }
      }
    }
    if (match) out.push(row);
  }
  return out;
}

// @parity: py=get_festivals_between_the_dates
export async function getFestivalsBetweenTheDatesPy(
  startDateIn: PyDateInput,
  endDateIn: PyDateInput,
  place: Place,
  festivalNameContains: string | null = null,
): Promise<Array<[[number, number, number, number], Record<string, string>[]]>> {
  const s = toJhoraDate(startDateIn);
  const e = toJhoraDate(endDateIn);
  let curJd = julianDayNumber(s, [12, 0, 0]);
  const endJd = julianDayNumber(e, [12, 0, 0]);
  const out: Array<[[number, number, number, number], Record<string, string>[]]> = [];
  while (curJd <= endJd) {
    const mfd = await getFestivalsOfTheDayCsvPy(curJd, place, festivalNameContains);
    out.push([jdToYmdHours(curJd), mfd]);
    curJd += 1;
  }
  return out;
}

// @parity: py=tithi_dates
export function tithiDatesPy(
  place: Place,
  startDateIn: PyDateInput,
  endDateIn: PyDateInput | null = null,
  tithiIndexList: number[] = [],
  tagT = '',
): Array<[PyDateTuple, number, number, string]> {
  const startDate = toJhoraDate(startDateIn);
  const jd0 = julianDayNumber(startDate, [6.5, 0, 0]);
  const sunriseHours = drikSunrise(jd0, place).localTime + 0.5;
  const tagSuffix = tagT !== '' ? ` / ${RES[`${tagT}_str`] ?? tagT}` : '';
  const endDate = endDateIn === null ? shiftPanchangaDay(startDate, 365) : toJhoraDate(endDateIn);
  let curJd = sweJulday(startDate.year, startDate.month, startDate.day, sunriseHours);
  const endJd = sweJulday(endDate.year, endDate.month, endDate.day, sunriseHours);
  const results: Array<[PyDateTuple, number, number, string]> = [];
  const skipDays = tithiIndexList.length > 1 ? 1 : 14;

  while (curJd < endJd) {
    const curTithi = tithiUsingPlanetSpeed(curJd, place);
    const curDate = jdToYmd(curJd);
    if (tithiIndexList.includes(curTithi[0]!)) {
      const paksha = curTithi[0]! <= 15 ? 0 : 1;
      let tag = `${listValuesEn.PAKSHA_LIST[paksha]} / ${listValuesEn.TITHI_LIST[curTithi[0]! - 1]}`;
      if (tagSuffix && !tag.includes(tagSuffix)) tag += tagSuffix;
      results.push([curDate, curTithi[1]!, curTithi[2]!, tag]);
      if (endDateIn === null) return results;
      curJd += skipDays;
    } else if (curTithi.length > 3 && tithiIndexList.includes(curTithi[3]!)) {
      const paksha = curTithi[3]! <= 15 ? 0 : 1;
      let tag = `${listValuesEn.PAKSHA_LIST[paksha]} / ${listValuesEn.TITHI_LIST[curTithi[3]! - 1]}`;
      if (tagSuffix && !tag.includes(tagSuffix)) tag += tagSuffix;
      results.push([curDate, curTithi[4]!, curTithi[5]!, tag]);
      if (endDateIn === null) return results;
      curJd += skipDays;
    }
    curJd += 1;
  }
  return results;
}

// @parity: py=nakshathra_dates
export function nakshathraDatesPy(
  place: Place,
  startDateIn: PyDateInput,
  endDateIn: PyDateInput | null = null,
  nakshathraIndexList: number[] = [],
): Array<[PyDateTuple, number, number, string]> {
  const startDate = toJhoraDate(startDateIn);
  const endDate = endDateIn === null ? shiftPanchangaDay(startDate, 365) : toJhoraDate(endDateIn);
  let curJd = sweJulday(startDate.year, startDate.month, startDate.day, 0.0);
  const endJd = sweJulday(endDate.year, endDate.month, endDate.day, 0.0);
  const results: Array<[PyDateTuple, number, number, string]> = [];
  const skipDays = nakshathraIndexList.length > 1 ? 1 : 26;

  while (curJd < endJd) {
    const curNak = nakshatraSync(curJd, place);
    const curDate = jdToYmd(curJd);
    if (nakshathraIndexList.includes(curNak[0]!)) {
      const startsAt = curNak[1]!;
      const endsAt = curNak[2]!;
      const tag = listValuesEn.NAKSHATRA_LIST[curNak[0]! - 1]!;
      if (endsAt < 0) {
        const days = Math.floor(Math.abs(endsAt) / 24) + 1;
        const newEndsAt = Math.abs(endsAt) % 24;
        const prev = shiftPanchangaDay({ year: curDate[0], month: curDate[1], day: curDate[2] }, -days);
        results.push([[prev.year, prev.month, prev.day], startsAt, newEndsAt, tag]);
      } else {
        results.push([curDate, startsAt, endsAt, tag]);
      }
      if (endDateIn === null) return results;
      curJd += skipDays;
    }
    curJd += 1;
  }
  return results;
}

// @parity: py=yoga_dates
export function yogaDatesPy(
  place: Place,
  startDateIn: PyDateInput,
  endDateIn: PyDateInput | null = null,
  yogaIndexList: number[] = [],
  tagY = '',
): Array<[PyDateTuple, number, string]> {
  const startDate = toJhoraDate(startDateIn);
  const tagSuffix = tagY !== '' ? ` / ${RES[`${tagY}_str`] ?? tagY}` : '';
  const endDate = endDateIn === null ? shiftPanchangaDay(startDate, 365) : toJhoraDate(endDateIn);
  let curJd = sweJulday(startDate.year, startDate.month, startDate.day, 0.0);
  const endJd = sweJulday(endDate.year, endDate.month, endDate.day, 0.0);
  const results: Array<[PyDateTuple, number, string]> = [];
  const skipDays = yogaIndexList.length > 0 ? 1 : 26;

  while (curJd < endJd) {
    const curYoga = yogamUsingPlanetSpeed(curJd, place);
    const curDate = jdToYmd(curJd);
    if (yogaIndexList.includes(curYoga[0]!)) {
      let tag = `${listValuesEn.YOGAM_LIST[curYoga[0]! - 1]} ${RES['yogam_str']}`;
      if (tagSuffix && !tag.includes(tagSuffix)) tag += tagSuffix;
      results.push([curDate, curYoga[1]!, tag]);
      if (endDateIn === null) return results;
      curJd += skipDays;
    }
    curJd += 1;
  }
  return results;
}

// @parity: py=sankranti_dates
export function sankrantiDatesPy(
  place: Place,
  startDateIn: PyDateInput,
  endDateIn: PyDateInput | null = null,
): Array<[PyDateTuple, number, string]> {
  const startDate = toJhoraDate(startDateIn);
  const endDate = endDateIn === null ? shiftPanchangaDay(startDate, 365) : toJhoraDate(endDateIn);
  let jdInc = sweJulday(startDate.year, startDate.month, startDate.day, 9.0);
  const jdEnd = sweJulday(endDate.year, endDate.month, endDate.day, 9.0);
  const results: Array<[PyDateTuple, number, string]> = [];
  while (jdInc < jdEnd) {
    const [y, m, d] = jdToYmd(jdInc);
    const sd = nextSankrantiDate({ year: y, month: m, day: d }, place);
    const sankTag = `${listValuesEn.RAASI_LIST[sd[2]]} ${RES['sankranti_str']}`;
    results.push([[sd[0][0], sd[0][1], sd[0][2]], sd[1], sankTag]);
    if (endDateIn === null) return results;
    jdInc += SANKRANTHI_INCREMENT_DAYS;
  }
  return results;
}

// @parity: py=search
export async function searchVrathaPy(
  place: Place,
  startDateIn: PyDateInput,
  endDateIn: PyDateInput | null = null,
  tithiIndex: number | null = null,
  nakshathraIndex: number | null = null,
  yogaIndex: number | null = null,
  tamilMonthIndex: number | null = null,
  description = '',
  festivalNameContains: string | null = null,
): Promise<unknown[][]> {
  const startDate = toJhoraDate(startDateIn);
  const effEndDate = endDateIn === null ? shiftPanchangaDay(startDate, 365) : toJhoraDate(endDateIn);
  let specialDates: unknown[][] = [];

  if (tithiIndex === null && nakshathraIndex === null && yogaIndex === null && tamilMonthIndex === null) {
    const festData = await getFestivalsBetweenTheDatesPy(startDate, effEndDate, place, festivalNameContains);
    for (const [fdate, fests] of festData) {
      const jd = julianDayNumber({ year: fdate[0], month: fdate[1], day: fdate[2] }, [fdate[3], 0, 0]);
      const srHours = drikSunrise(jd, place).localTime;
      if (fests.length > 0) {
        specialDates.push([fdate, srHours, fests[0]!['Festival_en']!]);
      }
    }
  }

  if (tithiIndex !== null) {
    const tr = tithiDatesPy(place, startDate, effEndDate, [tithiIndex]);
    if (tr.length === 0) return [];
    specialDates = tr;
  }

  if (nakshathraIndex !== null) {
    if (specialDates.length === 0) {
      const nr = nakshathraDatesPy(place, startDate, endDateIn, [nakshathraIndex]);
      if (nr.length === 0) return [];
      specialDates = nr;
    } else {
      const nakRes: unknown[][] = [];
      for (const td of specialDates) {
        const dArr = td[0] as PyDateTuple;
        const vTag = td[td.length - 1] as string;
        const curJd = sweJulday(dArr[0], dArr[1], dArr[2], 0.0);
        const nr = nakshatraSync(curJd, place);
        if (nakshathraIndex === nr[0] || nakshathraIndex === nr[3]) {
          const nakTag = listValuesEn.NAKSHATRA_LIST[nakshathraIndex - 1]!;
          nakRes.push([dArr, nr[1]!, nr[2]!, `${vTag} / ${nakTag}`]);
        }
      }
      if (nakRes.length === 0) return [];
      specialDates = nakRes;
    }
  }

  if (yogaIndex !== null) {
    if (specialDates.length === 0) {
      const yr = yogaDatesPy(place, startDate, endDateIn, [yogaIndex]);
      if (yr.length === 0) return [];
      specialDates = yr;
    } else {
      const yogRes: unknown[][] = [];
      for (const td of specialDates) {
        const dArr = td[0] as PyDateTuple;
        const vTag = td[td.length - 1] as string;
        const curJd = sweJulday(dArr[0], dArr[1], dArr[2], 0.0);
        const yr = yogamUsingPlanetSpeed(curJd, place);
        if (yogaIndex === yr[0]) {
          yogRes.push([dArr, yr[1]!, `${vTag} / ${listValuesEn.YOGAM_LIST[yogaIndex - 1]}`]);
        } else if (yr.length > 2 && yogaIndex === yr[2]) {
          yogRes.push([dArr, yr[3]!, `${vTag} / ${listValuesEn.YOGAM_LIST[yogaIndex - 1]}`]);
        }
      }
      if (yogRes.length === 0) return [];
      specialDates = yogRes;
    }
  }

  if (tamilMonthIndex !== null) {
    const tmRes: unknown[][] = [];
    for (const sv of specialDates) {
      const dArr = sv[0] as PyDateTuple;
      const vTag = sv[sv.length - 1] as string;
      const tmDay = tamilSolarMonthAndDate({ year: dArr[0], month: dArr[1], day: dArr[2] }, place);
      if (tmDay[0] + 1 === tamilMonthIndex) {
        const tmTag = listValuesEn.MONTH_LIST[tamilMonthIndex - 1]!;
        tmRes.push([dArr, sv[1], sv[2], `${vTag} / ${tmTag}`]);
      }
    }
    if (tmRes.length === 0) return [];
    specialDates = tmRes;
  }

  if (endDateIn === null) {
    specialDates = specialDates.slice(0, 1);
  }
  return specialDates.map((tup) => [...tup.slice(0, -1), `${tup[tup.length - 1]} / ${description}`]);
}

async function ashtakaManvaadhiDatesPy(
  place: Place,
  startDate: PyDateInput,
  endDate: PyDateInput | null,
  tithiTamilMonthTuples: Record<string, [number, number] | Array<[number, number]>>,
  tag: string,
): Promise<unknown[][] | null> {
  const tagT = RES[`${tag}_str`] ?? tag;
  const groups: unknown[][][] = [];
  for (const [key, val] of Object.entries(tithiTamilMonthTuples)) {
    const pairs: Array<[number, number]> = Array.isArray(val[0])
      ? (val as Array<[number, number]>)
      : [val as [number, number]];
    for (const [tithiIdx, tmIdx] of pairs) {
      const keyTranslated = RES[`${key}_str`] ?? key;
      const mr = await searchVrathaPy(place, startDate, endDate, tithiIdx, null, null, tmIdx, keyTranslated);
      if (mr.length > 0) {
        groups.push(mr.map((row) => [...row.slice(0, -1), `${row[row.length - 1]} / ${tagT}`]));
      }
    }
  }
  if (groups.length === 0) return [];
  let flat = groups.flat();
  flat.sort(compareTuples);
  if (endDate === null) flat = flat.slice(0, 1);
  return flat;
}

// @parity: py=amavasya_dates
export const amavasyaDatesPy = (p: Place, s: PyDateInput, e: PyDateInput | null = null) =>
  tithiDatesPy(p, s, e, AMAVASYA_TITHI, 'amavasya');

// @parity: py=pournami_dates
export const pournamiDatesPy = (p: Place, s: PyDateInput, e: PyDateInput | null = null) =>
  tithiDatesPy(p, s, e, POURNAMI_TITHI, 'pournami');

// @parity: py=sashti_dates
export const sashtiDatesPy = (p: Place, s: PyDateInput, e: PyDateInput | null = null) =>
  tithiDatesPy(p, s, e, SASHTI_TITHI, 'sashti');

// @parity: py=sankatahara_chathurthi_dates
export const sankataharaChathurthiDatesPy = (p: Place, s: PyDateInput, e: PyDateInput | null = null) =>
  tithiDatesPy(p, s, e, SANKATAHARA_CHATHURTHI_TITHI, 'sankatahara_chathurthi');

// @parity: py=shivarathri_dates
export const shivarathriDatesPy = (p: Place, s: PyDateInput, e: PyDateInput | null = null) =>
  tithiDatesPy(p, s, e, SHIVARATHRI_TITHI, 'shivarathri');

// @parity: py=ekadhashi_dates
export const ekadhashiDatesPy = (p: Place, s: PyDateInput, e: PyDateInput | null = null) =>
  tithiDatesPy(p, s, e, EKADHASHI_TITHI, 'ekadhashi');

// @parity: py=srartha_yoga_dates
export const srarthaYogaDatesPy = (p: Place, s: PyDateInput, e: PyDateInput | null = null) =>
  yogaDatesPy(p, s, e, SRARTHA_YOGAS, 'srartha');

// @parity: py=ashtaka_dates
export const ashtakaDatesPy = (p: Place, s: PyDateInput, e: PyDateInput | null = null) =>
  ashtakaManvaadhiDatesPy(p, s, e, ASHTAKA_TITHIS, 'ashtaka');

// @parity: py=manvaadhi_dates
export const manvaadhiDatesPy = (p: Place, s: PyDateInput, e: PyDateInput | null = null) =>
  ashtakaManvaadhiDatesPy(p, s, e, MANVAADHI_TITHIS, 'manvaadhi');

// @parity: py=yugadhi_dates
export const yugadhiDatesPy = (p: Place, s: PyDateInput, e: PyDateInput | null = null) =>
  ashtakaManvaadhiDatesPy(p, s, e, YUGADHI_TITHIS, 'yugadhi');

// @parity: py=vinayaka_chathurthi_dates
export const vinayakaChathurthiDatesPy = (p: Place, s: PyDateInput, e: PyDateInput | null = null) =>
  ashtakaManvaadhiDatesPy(p, s, e, VINAYAKA_CHATHURTHI_TITHIS, 'vinayaka_chathurthi');

// @parity: py=pradosham_dates
export async function pradoshamDatesPy(
  place: Place,
  startDateIn: PyDateInput,
  endDateIn: PyDateInput | null = null,
): Promise<Array<[PyDateTuple, number, number, string]>> {
  const pradoshaList = RES['PRADOSHA_LIST']!.split(',');
  const pdates = tithiDatesPy(place, startDateIn, endDateIn, PRADOSHAM_TITHI);
  const out: Array<[PyDateTuple, number, number, string]> = [];
  for (const [pdate, , , tagT] of pdates) {
    const jdUtc = sweJulday(pdate[0], pdate[1], pdate[2], 0.0);
    const ss = await drikSunsetAsync(jdUtc, place);
    const sunsetHrs = (ss.jdUt - jdUtc) * 24 + place.timezone;
    const day = vaara(jdUtc);
    const tag = `${pradoshaList[day]} ${RES['pradosham_str']} / ${tagT}`;
    out.push([pdate, sunsetHrs + PRADOSHAM_SUNSET_OFFSET[0], sunsetHrs + PRADOSHAM_SUNSET_OFFSET[1], tag]);
    if (endDateIn === null) return out;
  }
  return out;
}

// @parity: py=sathyanarayana_puja_dates
export const sathyanarayanaPujaDatesPy = (p: Place, s: PyDateInput, e: PyDateInput | null = null) =>
  searchVrathaPy(p, s, e, POURNAMI_TITHI[0], null, null, null, RES['sathyanarayana_puja_str']!);

// @parity: py=durgashtami_dates
export const durgashtamiDatesPy = (p: Place, s: PyDateInput, e: PyDateInput | null = null) =>
  searchVrathaPy(p, s, e, SUKLA_ASHTAMI, null, null, null, RES['durgashtami_str']!);

// @parity: py=kaalashtami_dates
export const kaalashtamiDatesPy = (p: Place, s: PyDateInput, e: PyDateInput | null = null) =>
  searchVrathaPy(p, s, e, KRISHNA_ASHTAMI, null, null, null, RES['kaalashtami_str']!);

// @parity: py=mahalaya_paksha_dates
export async function mahalayaPakshaDatesPy(
  place: Place,
  startDateIn: PyDateInput,
  endDateIn: PyDateInput | null = null,
): Promise<unknown[][]> {
  const mpds = await searchVrathaPy(place, startDateIn, endDateIn, AMAVASYA_TITHI[0], null, null, PURATTAASI);
  if (mpds.length === 0) return [];
  const first = mpds[0]!;
  const fDate = first[0] as PyDateTuple;
  const jd = sweJulday(fDate[0], fDate[1], fDate[2], 0.0);
  const mpd: unknown[][] = [first];
  for (let d = 1; d < MAHALAYA_PAKSHA_DAYS; d++) {
    const curTithi = tithiUsingPlanetSpeed(jd - d, place);
    mpd.push([
      jdToYmdHours(jd - d),
      curTithi[1]!,
      curTithi[2]!,
      `${RES['mahalaya_paksha_str']} / ${listValuesEn.TITHI_LIST[curTithi[0]! - 1]}`,
    ]);
    if (
      endDateIn === null ||
      curTithi[0] === POURNAMI_TITHI[0] ||
      (curTithi.length > 3 && curTithi[3] === POURNAMI_TITHI[0])
    ) {
      mpd.sort(compareTuples);
      return mpd;
    }
  }
  mpd.sort(compareTuples);
  return mpd;
}

// @parity: py=srartha_dates
export async function srarthaDatesPy(
  place: Place,
  startDateIn: PyDateInput,
  endDateIn: PyDateInput | null = null,
): Promise<unknown[][]> {
  const results: unknown[][] = [];
  results.push(...amavasyaDatesPy(place, startDateIn, endDateIn));
  results.push(...sankrantiDatesPy(place, startDateIn, endDateIn));
  results.push(...(await mahalayaPakshaDatesPy(place, startDateIn, endDateIn)));
  results.push(...yogaDatesPy(place, startDateIn, endDateIn, SRARTHA_YOGAS));
  const mv = await manvaadhiDatesPy(place, startDateIn, endDateIn);
  if (mv) results.push(...mv);
  const ak = await ashtakaDatesPy(place, startDateIn, endDateIn);
  if (ak) results.push(...ak);
  const yg = await yugadhiDatesPy(place, startDateIn, endDateIn);
  if (yg) results.push(...yg);
  results.sort((a, b) => compareTuples(a[0] as unknown[], b[0] as unknown[]));
  if (endDateIn === null) return results.slice(0, 1);
  return results;
}

// @parity: py=chandra_dharshan_dates
export async function chandraDharshanDatesPy(
  place: Place,
  startDateIn: PyDateInput,
  endDateIn: PyDateInput | null = null,
): Promise<Array<[PyDateTuple, number, number, string]>> {
  const cDates = tithiDatesPy(place, startDateIn, endDateIn, CHANDRA_DARSHAN_TITHI);
  const out: Array<[PyDateTuple, number, number, string]> = [];
  for (const [cDate, , , tagT] of cDates) {
    const jd = sweJulday(cDate[0], cDate[1], cDate[2], 0.0);
    const ss = (await drikSunsetAsync(jd, place)).localTime;
    const ms = (await drikMoonsetAsync(jd, place)).localTime;
    out.push([cDate, ss, ms, `${RES['chandra_dharshan_str']} / ${tagT}`]);
    if (endDateIn === null) return out;
  }
  return out;
}

// @parity: py=moondraam_pirai_dates
export async function moondraamPiraiDatesPy(
  place: Place,
  startDateIn: PyDateInput,
  endDateIn: PyDateInput | null = null,
): Promise<Array<[PyDateTuple, number, number, string]>> {
  const cDates = tithiDatesPy(place, startDateIn, endDateIn, THIRD_CRESCENT_TITHI);
  const out: Array<[PyDateTuple, number, number, string]> = [];
  for (const [cDate, , , tagT] of cDates) {
    const jd = sweJulday(cDate[0], cDate[1], cDate[2], 0.0);
    const ss = (await drikSunsetAsync(jd, place)).localTime;
    const ms = (await drikMoonsetAsync(jd, place)).localTime;
    out.push([cDate, ss, ms, `${RES['moondraam_pirai_str']} / ${tagT}`]);
    if (endDateIn === null) return out;
  }
  return out;
}

// @parity: py=special_vratha_dates
export async function specialVrathaDatesPy(
  place: Place,
  startDateIn: PyDateInput,
  endDateIn: PyDateInput | null = null,
  vrathaType: string | null = null,
  _vrathaIndexList: number[] | null = null,
): Promise<unknown[] | null> {
  if (!vrathaType) return null;
  const key = vrathaType.toLowerCase();
  if (!(key in SPECIAL_VRATHA_MAP)) return null;
  switch (key) {
    case 'pradosham': return pradoshamDatesPy(place, startDateIn, endDateIn);
    case 'sankranti': return sankrantiDatesPy(place, startDateIn, endDateIn);
    case 'amavasya': return amavasyaDatesPy(place, startDateIn, endDateIn);
    case 'pournami': return pournamiDatesPy(place, startDateIn, endDateIn);
    case 'ekadhashi': return ekadhashiDatesPy(place, startDateIn, endDateIn);
    case 'sashti': return sashtiDatesPy(place, startDateIn, endDateIn);
    case 'sankatahara_chathurthi': return sankataharaChathurthiDatesPy(place, startDateIn, endDateIn);
    case 'vinayaka_chathurthi': return vinayakaChathurthiDatesPy(place, startDateIn, endDateIn);
    case 'shivarathri': return shivarathriDatesPy(place, startDateIn, endDateIn);
    case 'chandra_dharshan': return chandraDharshanDatesPy(place, startDateIn, endDateIn);
    case 'moondraam_pirai': return moondraamPiraiDatesPy(place, startDateIn, endDateIn);
    case 'srartha': return srarthaDatesPy(place, startDateIn, endDateIn);
    case 'ashtaka': return ashtakaDatesPy(place, startDateIn, endDateIn);
    case 'manvaadhi': return manvaadhiDatesPy(place, startDateIn, endDateIn);
    case 'yugadhi': return yugadhiDatesPy(place, startDateIn, endDateIn);
    case 'mahalaya_paksha': return mahalayaPakshaDatesPy(place, startDateIn, endDateIn);
    case 'sathyanarayana_puja': return sathyanarayanaPujaDatesPy(place, startDateIn, endDateIn);
    case 'durgashtami': return durgashtamiDatesPy(place, startDateIn, endDateIn);
    case 'kaalashtami': return kaalashtamiDatesPy(place, startDateIn, endDateIn);
    default: return null;
  }
}

// @parity: py=conjunctions
export function conjunctionsPy(
  place: Place,
  startDateIn: PyDateInput,
  endDateIn: PyDateInput,
  minimumSeparationLongitude: number,
  planetsInSameHouse = false,
): unknown[] {
  const s = toJhoraDate(startDateIn);
  const e = toJhoraDate(endDateIn);
  let curJd = julianDayNumber(s, [0, 0, 0]);
  const endJd = julianDayNumber(e, [0, 0, 0]);
  const results: Array<[PyDateTuple, unknown[]]> = [];

  while (curJd < endJd) {
    const curDate = jdToYmd(curJd);
    const ppRaw = planetaryPositions(curJd, place); // [pid, longInSign, rasi]
    const fullLong: Record<number, number> = {};
    const rasiMap: Record<number, number> = {};
    for (const [pid, lon, rasi] of ppRaw) {
      fullLong[pid] = rasi * 30 + lon;
      rasiMap[pid] = rasi;
    }
    const local: unknown[] = [];
    if (planetsInSameHouse) {
      for (let h = 0; h < 12; h++) {
        const ps: number[] = [];
        for (let p = 0; p < 7; p++) {
          if (rasiMap[p] === h) ps.push(p);
        }
        for (let i = 0; i < ps.length; i++) {
          for (let j = i + 1; j < ps.length; j++) {
            const p1 = ps[i]!;
            const p2 = ps[j]!;
            if (Math.abs(fullLong[p1]! - fullLong[p2]!) < minimumSeparationLongitude) {
              local.push([h, [p1, p2]]);
            }
          }
        }
      }
    } else {
      for (let p1 = 2; p1 < 7; p1++) {
        for (let p2 = p1 + 1; p2 < 7; p2++) {
          if (Math.abs(fullLong[p1]! - fullLong[p2]!) < minimumSeparationLongitude) {
            local.push([p1, p2]);
          }
        }
      }
    }
    if (local.length > 0) {
      results.push([curDate, local]);
    }
    curJd += 1;
  }
  // Python returns utils.flatten_list(special_vratha_dates) which flattens top-level tuples one level
  const flattened: unknown[] = [];
  for (const [dt, locs] of results) {
    flattened.push(dt, locs);
  }
  return flattened;
}

// @parity: py=tithi_pravesha
export async function tithiPraveshaPy(
  birthDateIn: DateLike,
  birthTime: TimeLike,
  birthPlace: Place,
  yearNumber: number | null = null,
  plusOrMinusDurationInDays = 30,
): Promise<Array<[PyDateTuple, number, number, string]>> {
  const birthDate = toJhoraDate(birthDateIn as PyDateInput);
  const currentYear = new Date().getFullYear();
  const yr = yearNumber === null || yearNumber <= birthDate.year ? currentYear : yearNumber;
  const anchor: JhoraDate = { year: yr, month: birthDate.month, day: birthDate.day };
  const startDate = shiftPanchangaDay(anchor, -plusOrMinusDurationInDays);
  const endDate = shiftPanchangaDay(startDate, 2 * plusOrMinusDurationInDays);

  const jd = julianDayNumber(birthDate, birthTime);
  const [, , , birthTimeHrs] = jdToYmdHours(jd);
  const t = tithiUsingPlanetSpeed(jd, birthPlace);
  const tm = tamilSolarMonthAndDate(birthDate, birthPlace);
  const tFrac = getFractionPy(t[1]!, t[2]!, birthTimeHrs);

  const sr = await searchVrathaPy(birthPlace, startDate, endDate, t[0]!, null, null, tm[0] + 1);
  const tp: Array<[PyDateTuple, number, number, string]> = [];
  for (const sRes of sr) {
    const sDate = sRes[0] as PyDateTuple;
    const sStart = sRes[1] as number;
    const sEnd = sRes[2] as number;
    const sDesc = sRes[3] as string;
    let tLen = sEnd - sStart;
    if (sStart > 23.99) tLen += 24;
    const tTime = sEnd - tFrac * tLen;
    tp.push([sDate, tTime, sEnd, sDesc]);
  }
  return tp;
}
void drikMoonset;

