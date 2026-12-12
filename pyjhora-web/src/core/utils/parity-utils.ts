/**
 * 1:1 parity implementations for remaining pure calculation utilities in src/jhora/utils.py.
 */

import type { JhoraDate, Place } from '../types';
import {
  DIVISION_CHART_FACTORS,
  HOUSE_STRENGTHS_OF_PLANETS,
  NAKSHATRA_LORDS,
  STRENGTH_DEBILITATED,
  STRENGTH_EXALTED,
  STRENGTH_FRIEND,
  STRENGTH_NEUTRAL,
  TRIGUNA_DAYS_DICT,
} from '../constants';
import msgStringsEn from '../data/msg-strings-en.json';
import listValuesEn from '../data/list-values-en.json';
import prasnaKp249Json from '../data/prasna-kp-249.json';
import { gregorianToJulianDay, julianDayToGregorian, type DateLike } from './julian';
import { sunriseAsync } from '../ephemeris/swe-adapter';

const PRASNA_KP_249 = prasnaKp249Json as Record<string, number[]>;
const MOOLA_TRIKONA_RANGE: Record<number, [number, number, number]> = {
  0: [4, 0.0, 20.0],
  1: [1, 3.0, 30.0],
  2: [0, 0.0, 12.0],
  3: [5, 15.0, 20.0],
  4: [8, 0.0, 10.0],
  5: [6, 0.0, 15.0],
  6: [10, 0.0, 20.0],
};
const DEEP_EXALTATION = [10.0, 33.0, 298.0, 165.0, 95.0, 357.0, 200.0];
const DEEP_DEBILITATION = [190.0, 213.0, 118.0, 345.0, 275.0, 177.0, 20.0];
const KARANA_LORDS_MAP: Record<number, number[]> = {
  0: [2, 9, 16, 23, 30, 37, 44, 51, 58],
  1: [3, 10, 17, 24, 31, 38, 45, 52, 59],
  2: [4, 11, 18, 25, 32, 39, 46, 53, 60],
  3: [5, 12, 19, 26, 33, 40, 47, 54, 1],
  4: [6, 13, 20, 27, 34, 41, 48, 55],
  5: [7, 14, 21, 28, 35, 42, 49, 56],
  6: [8, 15, 22, 29, 36, 43, 50, 57],
  7: [58, 60],
  8: [1, 59],
};

function toDateObj(d: DateLike): JhoraDate {
  if (Array.isArray(d)) return { year: d[0], month: d[1], day: d[2] };
  return { year: d.year, month: d.month, day: d.day };
}

function pyMod(a: number, b: number): number {
  return ((a % b) + b) % b;
}

function pyToDms24(hours: number): string {
  const sign = hours < 0 ? '-' : '';
  const absH = Math.abs(hours);
  let hh = Math.floor(absH);
  const rem = (absH - hh) * 60;
  let mm = Math.floor(rem);
  let ss = Math.round((rem - mm) * 60);
  if (ss >= 60) { ss -= 60; mm += 1; }
  if (mm >= 60) { mm -= 60; hh += 1; }
  return `${sign}${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

function jdToHours(jd: number): number {
  const frac = (jd + 0.5) - Math.floor(jd + 0.5);
  return frac * 24;
}

// @parity: py=flatten_list
export function flattenList<T>(list: T[][]): T[] {
  const out: T[] = [];
  for (const sub of list) {
    for (const item of sub) out.push(item);
  }
  return out;
}

// @parity: py=sort_tuple
export function sortTuple<T extends unknown[]>(tup: T[], tupIndex: number, reverse = false): T[] {
  return [...tup].sort((a, b) => {
    const x = a[tupIndex] as number | string;
    const y = b[tupIndex] as number | string;
    const cmp = x < y ? -1 : x > y ? 1 : 0;
    return reverse ? -cmp : cmp;
  });
}

// @parity: py=from_dms
export function fromDms(degs: number, mins: number, secs: number): number {
  return degs + mins / 60 + secs / 3600;
}

// @parity: py=from_dms_to_str
export function fromDmsToStr(dmsList: [number, number, number]): string {
  return `${dmsList[0]}\u00b0${dmsList[1]}\u2019${dmsList[2]}"`;
}

// @parity: py=unwrap_angles_old
export function unwrapAnglesOld(angles: number[]): number[] {
  const result = [...angles];
  for (let i = 1; i < result.length; i++) {
    if (result[i]! < result[i - 1]!) result[i]! += 360;
  }
  return result;
}

// @parity: py=norm180
export function norm180(angle: number): number {
  return angle >= 180 ? angle - 360 : angle;
}

// @parity: py=norm360
export function norm360(angle: number): number {
  return pyMod(angle, 360);
}

// @parity: py=gregorian_to_jd
export function gregorianToJdPy(date: DateLike): number {
  return gregorianToJulianDay(toDateObj(date), { hour: 0, minute: 0, second: 0 });
}

// @parity: py=jd_to_gregorian
export function jdToGregorianPy(jd: number): [number, number, number, number] {
  const { date } = julianDayToGregorian(jd);
  return [date.year, date.month, date.day, jdToHours(jd)];
}

// @parity: py=jd_to_local
export function jdToLocal(jd: number, place: Place): [number, number, number, number] {
  const [y, m, d] = jdToGregorianPy(jd);
  const jdUtc = gregorianToJdPy({ year: y, month: m, day: d });
  const fhl = (jd - jdUtc) * 24 + place.timezone;
  return [y, m, d, fhl];
}

// @parity: py=julian_day_number_new
export function julianDayNumberNew(
  dob: [number, number, number],
  tob: [number, number, number],
): [number, number] {
  const [y, m, d] = dob;
  const [h, mm, s] = tob;
  const jdn =
    d +
    Math.trunc((153 * m + 2) / 5) +
    365 * y +
    Math.trunc(y / 4) -
    Math.trunc(y / 100) +
    Math.trunc(y / 400) -
    32045;
  const jdt = h + mm / 60 + s / 3600;
  // Python line 701 literally returns the 2-tuple `(jdn + (jdt - 12)/24, 3)`
  return [jdn + (jdt - 12) / 24, 3];
}

// @parity: py=local_time_to_jdut1
export function localTimeToJdut1(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minutes = 0,
  seconds = 0,
  timezone = 0.0,
): number {
  // Python drops seconds (passes 0 to swe.utc_to_jd after swe.utc_time_zone)
  void seconds;
  const localJd = gregorianToJulianDay({ year, month, day }, { hour, minute: minutes, second: 0 });
  return localJd - timezone / 24.0;
}

// @parity: py=panchanga_date_to_tuple
export function panchangaDateToTuple(d: DateLike): [number, number, number] {
  const obj = toDateObj(d);
  return [obj.year, obj.month, obj.day];
}

// @parity: py=udhayadhi_nazhikai
export async function udhayadhiNazhikaiPy(jd: number, place: Place): Promise<[string, number]> {
  const [, , , birthTimeHrs] = jdToGregorianPy(jd);
  let srHrs = (await sunriseAsync(jd, place)).localTime;
  let timeDiff = birthTimeHrs - srHrs;
  if (birthTimeHrs < srHrs) {
    srHrs = (await sunriseAsync(jd - 1, place)).localTime;
    timeDiff = 24.0 + birthTimeHrs - srHrs;
  }
  const absH = Math.abs(timeDiff);
  let h = Math.floor(absH);
  const remM = (absH - h) * 60;
  let m = Math.floor(remM);
  let s = Math.round((remM - m) * 60);
  if (s >= 60) { s -= 60; m += 1; }
  if (m >= 60) { m -= 60; h += 1; }
  const tharparai1 = h * 9000 + m * 150 + s;
  const naazhigai = Math.floor(tharparai1 / 3600);
  const vinadigal = Math.floor((tharparai1 - naazhigai * 3600) / 60);
  const tharparai = Math.floor(tharparai1 - naazhigai * 3600 - vinadigal * 60);
  return [`${naazhigai}:${vinadigal}:${tharparai}`, tharparai1 / 3600.0];
}

// @parity: py=closest_element_from_list
export function closestElementFromList(listArray: number[], value: number): number {
  let best = listArray[0]!;
  let bestDiff = Math.abs(best - value);
  for (let i = 1; i < listArray.length; i++) {
    const d = Math.abs(listArray[i]! - value);
    if (d < bestDiff) {
      bestDiff = d;
      best = listArray[i]!;
    }
  }
  return best;
}

// @parity: py=get_fraction_old
export function getFractionOld(startTimeHrs: number, endTimeHrs: number, birthTimeHrs: number): number {
  let tl = endTimeHrs - startTimeHrs;
  if (startTimeHrs < 0) {
    tl = 24 + endTimeHrs - Math.abs(startTimeHrs);
  }
  return (endTimeHrs - birthTimeHrs) / tl;
}

// @parity: py=count_stars
export function countStars(fromStar: number, toStar: number, dir = 1, total = 27): number {
  return dir === 1
    ? pyMod(toStar + total - fromStar, total) + 1
    : pyMod(fromStar + total - toStar, total) + 1;
}

// @parity: py=count_rasis
export function countRasis(fromRasi: number, toRasi: number, dir = 1, total = 12): number {
  return dir === 1
    ? pyMod(toRasi + total - fromRasi, total) + 1
    : pyMod(fromRasi + total - toRasi, total) + 1;
}

// @parity: py=get_prasna_lagna_KP_249_for_rasi_chart
export function getPrasnaLagnaKp249ForRasiChart(kpNo: number): number {
  return PRASNA_KP_249[String(kpNo)]![0]!;
}

// @parity: py=get_prasna_lagna_KP_249_for_varga_chart
export function getPrasnaLagnaKp249ForVargaChart(kpNo: number, vargaNo = 1): number {
  if (vargaNo > 1) {
    const row = PRASNA_KP_249[String(kpNo)]!;
    return pyMod(Math.floor((0.5 * (row[2]! + row[3]!)) / (30.0 / vargaNo)), 12);
  }
  return getPrasnaLagnaKp249ForRasiChart(kpNo);
}

// @parity: py=get_prasna_lagna_108_for_rasi_chart
export function getPrasnaLagna108ForRasiChart(kpNo: number): number {
  return Math.floor(kpNo / 9);
}

// @parity: py=get_prasna_lagna_108_for_navamsa
export function getPrasnaLagna108ForNavamsa(kpNo: number): number {
  return kpNo % 12 === 0 ? 11 : (kpNo % 12) - 1;
}

// @parity: py=get_prasna_lagna_108_for_varga_chart
export function getPrasnaLagna108ForVargaChart(nadiNo: number, vargaNo = 1): number {
  if (vargaNo === 1) return getPrasnaLagna108ForRasiChart(nadiNo);
  if (vargaNo === 9) return getPrasnaLagna108ForNavamsa(nadiNo);
  return pyMod(Math.floor(nadiNo / (108 / vargaNo)), 12);
}

// @parity: py=get_prasna_lagna_nadi_for_rasi_chart
export function getPrasnaLagnaNadiForRasiChart(nadiNo: number): number {
  return Math.floor(nadiNo / 150);
}

// @parity: py=get_prasna_lagna_nadi_for_varga_chart
export function getPrasnaLagnaNadiForVargaChart(nadiNo: number, vargaNo = 1): number {
  if (vargaNo > 1) {
    const step = 150 / vargaNo;
    // Match CPython float_divmod: (a - fmod(a, b)) / b
    const rem = nadiNo % step;
    const q = Math.round((nadiNo - rem) / step);
    return pyMod(q, 12);
  }
  return getPrasnaLagnaNadiForRasiChart(nadiNo);
}

// @parity: py=get_2d_list_index
export function get2dListIndex(
  matrix: string[][],
  searchString: string,
  containsInElement = false,
): [number, number] {
  for (let i = 0; i < matrix.length; i++) {
    const row = matrix[i]!;
    for (let j = 0; j < row.length; j++) {
      const el = row[j]!;
      if ((containsInElement && el.includes(searchString)) || (!containsInElement && el === searchString)) {
        return [i, j];
      }
    }
  }
  throw new Error(`Not found: ${searchString}`);
}

// @parity: py=get_1d_list_index
export function get1dListIndex(
  matrix: string[],
  searchString: string,
  containsInElement = false,
): number | null {
  for (let i = 0; i < matrix.length; i++) {
    const el = matrix[i]!;
    if ((containsInElement && el.includes(searchString)) || (!containsInElement && el === searchString)) {
      return i;
    }
  }
  return null;
}

// @parity: py=get_KP_nakshathra_from_kp_no
export function getKpNakshathraFromKpNo(kpNo: number): number {
  return PRASNA_KP_249[String(kpNo)]![1]!;
}

// @parity: py=get_KP_details_from_planet_longitude
export function getKpDetailsFromPlanetLongitude(planetLongitude: number): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const [kpNo, row] of Object.entries(PRASNA_KP_249)) {
    const r = row[0]!;
    const sd = row[2]!;
    const ed = row[3]!;
    if (planetLongitude >= r * 30 + sd && planetLongitude <= r * 30 + ed) {
      out[kpNo] = row;
    }
  }
  return out;
}

// @parity: py=cyclic_count_of_stars_with_abhijit_in_22
export function cyclicCountOfStarsWithAbhijitIn22(
  lst: number[],
  fromStar: number,
  toStar: number,
): number {
  const startIdx = lst.indexOf(fromStar);
  const endIdx = lst.indexOf(toStar);
  return startIdx <= endIdx
    ? (endIdx - startIdx + 1) % lst.length
    : lst.length - startIdx + endIdx + 1;
}

// @parity: py=cyclic_count_of_stars_with_abhijit
export function cyclicCountOfStarsWithAbhijitPy(
  fromStar: number,
  count: number,
  direction = 1,
  starCount = 28,
): number {
  return pyMod(fromStar - 1 + (count - 1) * direction, starCount) + 1;
}

// @parity: py=cyclic_count_of_stars
export function cyclicCountOfStarsPy(fromStar: number, count: number, direction = 1): number {
  return cyclicCountOfStarsWithAbhijitPy(fromStar, count, direction, 27);
}

// @parity: py=cyclic_count_of_stars_without_abhijit
export function cyclicCountOfStarsWithoutAbhijitPy(fromStar: number, count: number, direction = 1): number {
  return cyclicCountOfStarsWithAbhijitPy(fromStar, count, direction, 27);
}

// @parity: py=cyclic_count_of_numbers
export function cyclicCountOfNumbers(
  fromNumber: number,
  toNumber: number,
  dir = 1,
  numberCount = 30,
): number {
  return pyMod(fromNumber - 1 + (toNumber - 1) * dir, numberCount) + 1;
}

// @parity: py=triguna_of_the_day_time
export function trigunaOfTheDayTime(dayIndex: number, timeOfDay: number): [number, number, number] {
  const keys = Object.keys(TRIGUNA_DAYS_DICT).map(Number).sort((a, b) => a - b);
  let minKey = keys[keys.length - 1]!;
  for (const k of keys) {
    if (k <= timeOfDay) minKey = k;
  }
  let nextKey = keys[0]!;
  for (const k of keys) {
    if (k > minKey) {
      nextKey = k;
      break;
    }
  }
  return [TRIGUNA_DAYS_DICT[minKey]![dayIndex]!, minKey, nextKey];
}

// @parity: py=julian_day_to_date_time_string
export function julianDayToDateTimeString(jd: number): string {
  const [jy, jm, jday, jfh] = jdToGregorianPy(jd);
  return `${String(jy).padStart(4, '0')}-${String(jm).padStart(2, '0')}-${String(jday).padStart(2, '0')} ${pyToDms24(jfh)}`;
}

// @parity: py=get_nakshathra_list_with_abhijith
export function getNakshathraListWithAbhijith(): string[] {
  const nl = listValuesEn.NAKSHATRA_LIST;
  return [...nl.slice(0, 20), nl[27]!, ...nl.slice(20, 27)];
}

// @parity: py=karana_lord
export function karanaLord(karanaIndex: number): number {
  for (const [lord, list] of Object.entries(KARANA_LORDS_MAP)) {
    if (list.includes(karanaIndex)) return Number(lord);
  }
  return 0;
}

// @parity: py=nakshathra_lord
export function nakshathraLord(nakNo: number): number {
  return NAKSHATRA_LORDS[nakNo - 1]!;
}

// @parity: py=kali_yuga_jd
export function kaliYugaJd(jd: number): number {
  // swe.julday(-3101, 1, 23, 12, cal=swe.JUL_CAL) = 588440.0
  return jd - 588440.0;
}

// @parity: py=vaakya_tamil_month
export function vaakyaTamilMonth(
  year: number,
  monthNumber: number,
): [string, string, string, number, number] {
  const tamilMonthNames = 'சித்திரை,வைகாசி,ஆனி,ஆடி,ஆவணி,புரட்டாசி,ஐப்பசி,கார்த்திகை,மார்கழி,தை,மாசி,பங்குனி'.split(',');
  const weekdays = 'வெள்ளி சனி ஞாயிறு திங்கள் செவ்வாய் புதன் வியாழன்'.split(' ');
  const tamilMonthStartDays = [
    0, 30.925555, 62.328888, 93.939444, 125.409444, 156.445555,
    186.901666, 216.803611, 246.310277, 275.658333, 305.112777, 334.919444,
  ];
  const kaliYearFinished = year + 3101;
  const kdBase = 365.25868055555554 * kaliYearFinished;
  const kaliSuddaDinam = kdBase - 2.147569444444444;
  const monthStartKd = kaliSuddaDinam + tamilMonthStartDays[monthNumber - 1]!;
  let kddays = Math.trunc(monthStartKd);
  const kdhours = monthStartKd - kddays;
  if (kdhours > 0.5) kddays += 1;
  const weekday = weekdays[pyMod(kddays, 7)]!;
  const diff = kddays - 1826555;
  const baseMs = Date.UTC(1900, 0, 1);
  const mb = new Date(baseMs + diff * 86400000);
  let nextMonKd = monthNumber < 12
    ? kaliSuddaDinam + tamilMonthStartDays[monthNumber]!
    : kaliSuddaDinam + 365.258680555;
  nextMonKd = nextMonKd - Math.trunc(nextMonKd) > 0.5 ? Math.trunc(nextMonKd) + 1 : Math.trunc(nextMonKd);
  const numDays = nextMonKd - kddays;
  const ddStr = `${String(mb.getUTCDate()).padStart(2, '0')}-${String(mb.getUTCMonth() + 1).padStart(2, '0')}-${mb.getUTCFullYear()}`;
  return [tamilMonthNames[monthNumber - 1]!, ddStr, weekday, numDays, monthStartKd];
}

// @parity: py=trim_info_list_lines
export function trimInfoListLines(infoLines: string[], skipLines: number): string[] {
  if (skipLines === 0 || infoLines.length <= skipLines) return infoLines;
  let showMoreIndex: number | null = null;
  for (let i = infoLines.length - 1; i >= 0; i--) {
    if (infoLines[i]!.trim()) {
      showMoreIndex = i;
      break;
    }
  }
  if (showMoreIndex === null || showMoreIndex <= skipLines) return infoLines;
  const trimmed = infoLines.slice(0, showMoreIndex - skipLines);
  trimmed.push(infoLines[showMoreIndex]!);
  return trimmed;
}

// @parity: py=get_resource_messages
export function getResourceMessagesPy(_file?: string): Record<string, string> {
  return msgStringsEn as Record<string, string>;
}

// @parity: py=get_varga_option_dict
export function getVargaOptionDict(): Record<number, [number | null, number | null, null, null]> {
  const resKeys = Object.keys(msgStringsEn);
  const out: Record<number, [number | null, number | null, null, null]> = {};
  out[1] = [null, null, null, null];
  const standardSet = new Set(DIVISION_CHART_FACTORS);
  for (const dcf of DIVISION_CHART_FACTORS.slice(1)) {
    const needle = `d${dcf}_option`;
    const optCount = resKeys.filter((k) => k.includes(needle)).length;
    out[dcf] = [optCount, 1, null, null];
  }
  const customCount = resKeys.filter((k) => k.includes('dn_custom_option')).length;
  for (let dcf = 2; dcf <= 300; dcf++) {
    if (!standardSet.has(dcf)) {
      out[dcf] = [customCount, 0, null, null];
    }
  }
  return out;
}

// @parity: py=is_planet_in_moolatrikona
export function isPlanetInMoolatrikona(
  planetId: number,
  pPosTuple: [number, number] | null = null,
  chart1dHouse: number | null = null,
  enforceTrikonaDegrees = false,
): boolean {
  const entry = MOOLA_TRIKONA_RANGE[planetId];
  if (!entry) return false;
  const [mSign, mStart, mEnd] = entry;
  if (pPosTuple !== null && enforceTrikonaDegrees) {
    const [sign, lon] = pPosTuple;
    return sign === mSign && mStart <= lon && lon <= mEnd;
  }
  if (pPosTuple !== null) return pPosTuple[0] === mSign;
  return chart1dHouse === mSign;
}

function getSignLonFromPositions(
  planetPositions: unknown[],
  planet: number,
): [number, number] {
  const item = planetPositions[planet + 1] as unknown;
  if (Array.isArray(item)) {
    const coords = item[1] as [number, number];
    return [coords[0], coords[1]];
  }
  const obj = item as { rasi: number; longitude: number };
  return [obj.rasi, obj.longitude];
}

// @parity: py=is_planet_in_exalation
export function isPlanetInExaltation(
  planet: number,
  planetHouse: number,
  planetPositions: unknown[] | null = null,
  enforceDeepExaltation = true,
): boolean {
  if (planetPositions !== null && enforceDeepExaltation && planet >= 0 && planet < DEEP_EXALTATION.length) {
    const [signIdx, lonInSign] = getSignLonFromPositions(planetPositions, planet);
    const absLon = signIdx * 30 + lonInSign;
    if (Math.abs(absLon - DEEP_EXALTATION[planet]!) <= 1.0) return true;
  } else {
    if ((HOUSE_STRENGTHS_OF_PLANETS[planet]?.[planetHouse] ?? 0) >= STRENGTH_EXALTED) return true;
  }
  return false;
}

// @parity: py=is_planet_strong
export function isPlanetStrong(
  planet: number,
  planetHouse: number,
  includeNeutralSamam = false,
): boolean {
  const s = HOUSE_STRENGTHS_OF_PLANETS[planet]?.[planetHouse] ?? 0;
  return includeNeutralSamam ? s >= STRENGTH_NEUTRAL : s >= STRENGTH_FRIEND;
}

// @parity: py=is_planet_in_debilitation
export function isPlanetInDebilitation(
  planet: number,
  planetHouse: number,
  planetPositions: unknown[] | null = null,
  enforceDeepDebilitation = true,
): boolean {
  if (planetPositions !== null && enforceDeepDebilitation && planet >= 0 && planet < DEEP_DEBILITATION.length) {
    const [signIdx, lonInSign] = getSignLonFromPositions(planetPositions, planet);
    const absLon = signIdx * 30 + lonInSign;
    if (Math.abs(absLon - DEEP_DEBILITATION[planet]!) <= 1.0) return true;
  } else {
    if ((HOUSE_STRENGTHS_OF_PLANETS[planet]?.[planetHouse] ?? 0) === STRENGTH_DEBILITATED) return true;
  }
  return false;
}

// @parity: py=is_planet_weak
export function isPlanetWeak(
  planet: number,
  planetHouse: number,
  planetPositions: unknown[] | null = null,
  enforceDeepDebilitation = false,
): boolean {
  if (planetPositions !== null && enforceDeepDebilitation && planet >= 0 && planet < DEEP_DEBILITATION.length) {
    const [signIdx, lonInSign] = getSignLonFromPositions(planetPositions, planet);
    const absLon = signIdx * 30 + lonInSign;
    if (Math.abs(absLon - DEEP_DEBILITATION[planet]!) <= 1.0) return true;
  } else {
    if ((HOUSE_STRENGTHS_OF_PLANETS[planet]?.[planetHouse] ?? 0) <= STRENGTH_DEBILITATED) return true;
  }
  return false;
}

function parseStrptimeDate(dateStr: string, fmt: string): [number, number, number] {
  const s = dateStr.trim();
  const normFmt = fmt.replace('%m%-d', '%m-%d');
  if (normFmt === '%Y-%m-%d' || normFmt === '%Y/%m/%d' || normFmt === '%Y,%m,%d') {
    const [y, m, d] = s.split(/[-/,]/).map(Number);
    return [y!, m!, d!];
  }
  if (normFmt === '%d-%m-%Y' || normFmt === '%d/%m/%Y') {
    const [d, m, y] = s.split(/[-/]/).map(Number);
    return [y!, m!, d!];
  }
  if (normFmt === '%m/%d/%Y' || normFmt === '%m-%d-%Y') {
    const [m, d, y] = s.split(/[-/]/).map(Number);
    return [y!, m!, d!];
  }
  const parts = s.split(/[-/,]/).map(Number);
  return [parts[0]!, parts[1]!, parts[2]!];
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

// @parity: py=date_diff_in_years_months_days
export function dateDiffInYearsMonthsDays(
  startDateStr: string,
  endDateStr: string,
  dateFormatStr = '%Y-%m-%d',
): [number, number, number] {
  const [y1, m1, d1] = parseStrptimeDate(startDateStr, dateFormatStr);
  const [y2, m2, d2] = parseStrptimeDate(endDateStr, dateFormatStr);
  let years = y2 - y1;
  let months = m2 - m1;
  let days = d2 - d1;
  if (days < 0) {
    months -= 1;
    const prevMonth = m2 === 1 ? 12 : m2 - 1;
    const prevYear = m2 === 1 ? y2 - 1 : y2;
    days += daysInMonth(prevYear, prevMonth);
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  return [years, months, days];
}

const MONTH_NAME_MAP: Record<string, number> = {
  january: 1, jan: 1, february: 2, feb: 2, march: 3, mar: 3,
  april: 4, apr: 4, may: 5, june: 6, jun: 6, july: 7, jul: 7,
  august: 8, aug: 8, september: 9, sep: 9, october: 10, oct: 10,
  november: 11, nov: 11, december: 12, dec: 12,
};

// @parity: py=get_year_month_day_from_date_format
export function getYearMonthDayFromDateFormat(dateText: string): [number, number, number] {
  let text = dateText.trim();
  let isBce = false;
  const hyphenCount = (text.match(/-/g) ?? []).length;
  if (hyphenCount === 1 || hyphenCount === 4) {
    isBce = true;
    text = text.slice(1);
  }
  const applyBce = (y: number, m: number, d: number): [number, number, number] => [isBce ? -y : y, m, d];

  // Month name format: "February 09, 2025" or "Feb 09, 2025"
  const mName = text.match(/^([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})$/);
  if (mName) {
    const mon = MONTH_NAME_MAP[mName[1]!.toLowerCase()];
    if (mon) return applyBce(Number(mName[3]), mon, Number(mName[2]));
  }

  // Slash formats (match Python's order: %d/%m/%Y, %d/%m/%y, %m/%d/%Y, %Y/%m/%d)
  if (text.includes('/')) {
    const p = text.split('/').map(Number);
    if (p.length === 3) {
      const [a, b, c] = p as [number, number, number];
      if (text.split('/')[0]!.length === 4) return applyBce(a, b, c);
      const yr = c < 100 ? (c >= 69 ? 1900 + c : 2000 + c) : c;
      if (b >= 1 && b <= 12 && a >= 1 && a <= 31) return applyBce(yr, b, a);
      return applyBce(yr, a, b);
    }
  }

  // Comma formats: %Y,%m,%d or %y,%m,%d
  if (text.includes(',')) {
    const p = text.split(',').map((s) => Number(s.trim()));
    if (p.length === 3) {
      const [a, b, c] = p as [number, number, number];
      return applyBce(a, b, c);
    }
  }

  // Hyphen formats: %Y-%m-%d, %d-%m-%Y, %y-%m-%d, %d-%m-%y
  if (text.includes('-')) {
    const parts = text.split('-');
    if (parts.length === 3) {
      const [a, b, c] = parts.map(Number) as [number, number, number];
      if (parts[0]!.length === 4) return applyBce(a, b, c);
      if (parts[2]!.length === 4) return applyBce(c, b, a);
      const yr = a >= 69 ? 1900 + a : 2000 + a;
      return applyBce(yr, b, c);
    }
  }

  const p = text.split(',').map(Number);
  return applyBce(p[0]!, p[1]!, p[2]!);
}
