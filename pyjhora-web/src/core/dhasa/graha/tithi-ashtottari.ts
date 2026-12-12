/**
 * Tithi Ashtottari Dasha System
 * Ported from PyJHora tithi_ashtottari.py
 *
 * Ashtottari (108 year) dasha based on Tithi instead of Nakshatra.
 * 8 lords with different year durations summing to 108 years.
 */

import {
  PLANET_NAMES_EN,
  SIDEREAL_YEAR
} from '../../constants';
import {
  calculateTithi,
  dailyMoonSpeed,
  dailySunSpeed,
  dayLength,
  nightLength
} from '../../panchanga/drik';
import { siderealLongitude } from '../../ephemeris/swe-adapter';
import type { Place } from '../../types';
import { julianDayToGregorian } from '../../utils/julian';
import { pyFormatJd, pyRound } from '../parity-helpers';

// ============================================================================
// TYPES
// ============================================================================

export interface TithiAshtottariDashaPeriod {
  lord: number;
  lordName: string;
  startJd: number;
  startDate: string;
  durationYears: number;
}

export interface TithiAshtottariBhuktiPeriod {
  dashaLord: number;
  dashaLordName: string;
  bhuktiLord: number;
  bhuktiLordName: string;
  startJd: number;
  startDate: string;
  durationYears: number;
}

export interface TithiAshtottariAntaraPeriod {
  dashaLord: number;
  dashaLordName: string;
  bhuktiLord: number;
  bhuktiLordName: string;
  antaraLord: number;
  antaraLordName: string;
  startJd: number;
  startDate: string;
  durationYears: number;
}

export interface TithiAshtottariResult {
  tithiNumber: number;
  tithiName: string;
  tithiFraction: number;
  dashaBalance: number;
  mahadashas: TithiAshtottariDashaPeriod[];
  bhuktis?: TithiAshtottariBhuktiPeriod[];
}

// ============================================================================
// CONSTANTS
// ============================================================================

const YEAR_DURATION = SIDEREAL_YEAR;
const HUMAN_LIFE_SPAN = 108;

// Tithi Ashtottari adhipati list in order
const ASHTOTTARI_LORDS = [0, 1, 2, 3, 6, 4, 7, 5]; // Sun, Moon, Mars, Mercury, Saturn, Jupiter, Rahu, Venus

// Tithi to lord mapping: tithi -> [lord, duration]
// Tithis 1,9,16,24 -> Sun (6 years)
// Tithis 2,10,17,25 -> Moon (15 years)
// Tithis 3,11,18,26 -> Mars (8 years)
// Tithis 4,12,19,27 -> Mercury (17 years)
// Tithis 7,15,22 -> Saturn (10 years)
// Tithis 5,13,20,28 -> Jupiter (19 years)
// Tithis 8,23,30 -> Rahu (12 years)
// Tithis 6,14,21,29 -> Venus (21 years)

const TITHI_TO_LORD: Record<number, [number, number]> = {};

// Initialize the mapping
[1, 9, 16, 24].forEach(t => TITHI_TO_LORD[t] = [0, 6]);     // Sun
[2, 10, 17, 25].forEach(t => TITHI_TO_LORD[t] = [1, 15]);   // Moon
[3, 11, 18, 26].forEach(t => TITHI_TO_LORD[t] = [2, 8]);    // Mars
[4, 12, 19, 27].forEach(t => TITHI_TO_LORD[t] = [3, 17]);   // Mercury
[7, 15, 22].forEach(t => TITHI_TO_LORD[t] = [6, 10]);       // Saturn
[5, 13, 20, 28].forEach(t => TITHI_TO_LORD[t] = [4, 19]);   // Jupiter
[8, 23, 30].forEach(t => TITHI_TO_LORD[t] = [7, 12]);       // Rahu
[6, 14, 21, 29].forEach(t => TITHI_TO_LORD[t] = [5, 21]);   // Venus

// Duration for each lord
const LORD_DURATIONS: Record<number, number> = {
  0: 6,   // Sun
  1: 15,  // Moon
  2: 8,   // Mars
  3: 17,  // Mercury
  4: 19,  // Jupiter
  5: 21,  // Venus
  6: 10,  // Saturn
  7: 12,  // Rahu
};

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

function formatJdAsDate(jd: number): string {
  const { date, time } = julianDayToGregorian(jd);
  const pad = (n: number) => Math.abs(n).toString().padStart(2, '0');
  const hour12 = time.hour % 12 || 12;
  const ampm = time.hour < 12 ? 'AM' : 'PM';
  const yearStr = date.year < 0 ? `${Math.abs(date.year)} BC` : date.year.toString();
  return `${yearStr}-${pad(date.month)}-${pad(date.day)} ${pad(hour12)}:${pad(time.minute)}:${pad(time.second)} ${ampm}`;
}

/**
 * Get next lord in Ashtottari sequence
 */
function getNextLord(lord: number, direction: number = 1): number {
  const index = ASHTOTTARI_LORDS.indexOf(lord);
  if (index === -1) return ASHTOTTARI_LORDS[0]!;
  const nextIndex = (index + direction + ASHTOTTARI_LORDS.length) % ASHTOTTARI_LORDS.length;
  return ASHTOTTARI_LORDS[nextIndex]!;
}

/**
 * Get tithi lord from tithi number
 */
function getTithiLord(tithiNumber: number): [number, number] {
  return TITHI_TO_LORD[tithiNumber] ?? [0, 6]; // Default to Sun
}

/**
 * Calculate fraction of tithi elapsed
 */
function getTithiFraction(startTime: number, endTime: number, birthTimeHrs: number): number {
  // Handle case where tithi spans midnight
  let adjustedEnd = endTime;
  if (endTime < startTime) {
    adjustedEnd = endTime + 24;
  }
  let adjustedBirth = birthTimeHrs;
  if (birthTimeHrs < startTime) {
    adjustedBirth = birthTimeHrs + 24;
  }

  const total = adjustedEnd - startTime;
  const elapsed = adjustedBirth - startTime;

  if (total <= 0) return 0.5; // Default if calculation fails
  return Math.max(0, Math.min(1, elapsed / total));
}

// ============================================================================
// ANTARA CALCULATION (Level 3)
// ============================================================================

/**
 * Compute all antaras (3rd level sub-periods) for a given bhukti.
 * Ported from Python ashtottari_anthara().
 *
 * In Tithi Ashtottari, the antara sequence starts from the lord NEXT
 * to the bhukti lord (unlike standard Vimsottari where it starts from
 * the bhukti lord itself).
 *
 * @param dashaLord - Mahadasha lord
 * @param bhuktiLord - Bhukti lord
 * @param bhuktiStartJd - Start JD of the bhukti period
 * @returns Map of antara lord to start JD
 */
// @parity: py=ashtottari_anthara
export function ashtottariAnthara(
  dashaLord: number,
  bhuktiLord: number,
  bhuktiStartJd: number
): Map<number, number> {
  const dashaLordDuration = LORD_DURATIONS[dashaLord] ?? 0;
  const antaras = new Map<number, number>();

  // Antara starts from lord NEXT to bhukti lord
  let lord = getNextLord(bhuktiLord);
  let startDate = bhuktiStartJd;

  for (let i = 0; i < ASHTOTTARI_LORDS.length; i++) {
    antaras.set(lord, startDate);

    const lordDuration = LORD_DURATIONS[lord] ?? 0;
    // Python formula: lord_duration * dhasa_lord_duration / human_life_span
    const factor = lordDuration * dashaLordDuration / HUMAN_LIFE_SPAN;
    startDate += factor * YEAR_DURATION;
    lord = getNextLord(lord);
  }

  return antaras;
}

// ============================================================================
// MAIN FUNCTION
// ============================================================================

/**
 * Get Tithi Ashtottari Dasha data
 * @param jd - Julian Day Number (birth time)
 * @param place - Place data
 * @param options - Calculation options
 * @returns Tithi Ashtottari dasha result with mahadashas and optional bhuktis
 */
// @parity: py=get_ashtottari_dhasa_bhukthi
export function getTithiAshtottariDashaBhukti(
  jd: number,
  place: Place,
  options: {
    includeBhuktis?: boolean;
    antardhasaOption?: 1 | 2 | 3 | 4 | 5 | 6;
    useTribhagiVariation?: boolean;
    tithiIndex?: number; // 1-12 for different tithi calculations
  } = {}
): TithiAshtottariResult {
  const {
    includeBhuktis = true,
    antardhasaOption = 3, // Default: next lord, forward
    useTribhagiVariation = false
  } = options;

  // Get tithi information
  const tithiResult = calculateTithi(jd, place);
  const tithiNumber = tithiResult.number;
  const tithiName = tithiResult.name;

  // Get birth time hours
  const { time } = julianDayToGregorian(jd);
  const birthTimeHrs = time.hour + time.minute / 60 + time.second / 3600;

  // Calculate tithi fraction (how much has elapsed)
  const tithiFraction = getTithiFraction(
    tithiResult.startTime,
    tithiResult.endTime,
    birthTimeHrs
  );

  // Get starting lord and duration
  const [startingLord, startingDuration] = getTithiLord(tithiNumber);

  // Calculate dasha start (how many days before birth the dasha began)
  const fractionRemaining = 1 - tithiFraction;
  const periodElapsed = fractionRemaining * startingDuration * YEAR_DURATION;
  let startJd = jd - periodElapsed;

  // Calculate dasha balance
  const dashaBalance = fractionRemaining * startingDuration;

  // Tribhagi variation
  const tribhagiFactor = useTribhagiVariation ? 1 / 3 : 1;
  const cycles = useTribhagiVariation ? 3 : 1;

  const mahadashas: TithiAshtottariDashaPeriod[] = [];
  const bhuktis: TithiAshtottariBhuktiPeriod[] = [];

  for (let cycle = 0; cycle < cycles; cycle++) {
    let currentLord = startingLord;

    for (let i = 0; i < ASHTOTTARI_LORDS.length; i++) {
      const durationYears = LORD_DURATIONS[currentLord]! * tribhagiFactor;

      if (includeBhuktis) {
        // Determine bhukti starting lord and direction based on option
        let bhuktiLord = currentLord;
        let direction = 1;

        if (antardhasaOption === 2) {
          direction = -1;
        } else if (antardhasaOption === 3) {
          bhuktiLord = getNextLord(currentLord, 1);
          direction = 1;
        } else if (antardhasaOption === 4) {
          bhuktiLord = getNextLord(currentLord, 1);
          direction = -1;
        } else if (antardhasaOption === 5) {
          bhuktiLord = getNextLord(currentLord, -1);
          direction = 1;
        } else if (antardhasaOption === 6) {
          bhuktiLord = getNextLord(currentLord, -1);
          direction = -1;
        }

        let bhuktiStart = startJd;
        for (let j = 0; j < ASHTOTTARI_LORDS.length; j++) {
          const bhuktiDuration = (LORD_DURATIONS[bhuktiLord]! * durationYears) / HUMAN_LIFE_SPAN;

          bhuktis.push({
            dashaLord: currentLord,
            dashaLordName: PLANET_NAMES_EN[currentLord] ?? `Planet ${currentLord}`,
            bhuktiLord,
            bhuktiLordName: PLANET_NAMES_EN[bhuktiLord] ?? `Planet ${bhuktiLord}`,
            startJd: bhuktiStart,
            startDate: formatJdAsDate(bhuktiStart),
            durationYears: bhuktiDuration * tribhagiFactor
          });

          bhuktiStart += bhuktiDuration * tribhagiFactor * YEAR_DURATION;
          bhuktiLord = getNextLord(bhuktiLord, direction);
        }
      }

      mahadashas.push({
        lord: currentLord,
        lordName: PLANET_NAMES_EN[currentLord] ?? `Planet ${currentLord}`,
        startJd,
        startDate: formatJdAsDate(startJd),
        durationYears
      });

      startJd += durationYears * YEAR_DURATION;
      currentLord = getNextLord(currentLord, 1);
    }
  }

  return {
    tithiNumber,
    tithiName,
    tithiFraction,
    dashaBalance,
    mahadashas,
    bhuktis: includeBhuktis ? bhuktis : undefined
  };
}

// ============================================================================
// PYTHON PARITY ADAPTERS
// ============================================================================

function getFractionPy(startTimeHrs: number, endTimeHrs: number, birthTimeHrs: number): number {
  let tl = endTimeHrs - startTimeHrs;
  if (startTimeHrs < 0) {
    tl = Math.trunc(Math.abs(startTimeHrs) / 24 + 1) * 24 + endTimeHrs - Math.abs(startTimeHrs);
  }
  return Math.min((endTimeHrs - birthTimeHrs) / tl, 1.0);
}

// @parity: py=ashtottari_adhipathi
export function ashtottariAdhipathiPy(tithiIndex: number): [number, number] | undefined {
  return TITHI_TO_LORD[tithiIndex];
}

// @parity: py=ashtottari_next_adhipati
export function ashtottariNextAdhipatiPy(lord: number, dirn = 1): number {
  const current = ASHTOTTARI_LORDS.indexOf(lord);
  const nextIndex = (((current + dirn) % ASHTOTTARI_LORDS.length) + ASHTOTTARI_LORDS.length) % ASHTOTTARI_LORDS.length;
  return ASHTOTTARI_LORDS[nextIndex]!;
}

function tithiUsingPlanetSpeedPy(jd: number, place: Place, tithiIndex = 1): [number, number, number] {
  const frac = (jd + 0.5) - Math.floor(jd + 0.5);
  const jdHours = frac * 24;
  const jdUtc = jd - place.timezone / 24;
  const p1Long = siderealLongitude(jdUtc, 1);
  const p2Long = siderealLongitude(jdUtc, 0);
  const total = (((tithiIndex * (p1Long - p2Long)) % 360) + 360) % 360;
  const oneTithi = 360 / 30;
  const tit = Math.ceil(total / oneTithi) || 30;
  const degreesLeft = tit * oneTithi - total;
  const oneDayHours = dayLength(jd, place) + nightLength(jd, place);
  const mSpeed = dailyMoonSpeed(jd, place);
  const sSpeed = dailySunSpeed(jd, place);
  const endTime = jdHours + (degreesLeft / (mSpeed - sSpeed)) * oneDayHours;
  const fracLeft = degreesLeft / oneTithi;
  const startTime = endTime - (endTime - jdHours) / fracLeft;
  return [tit, startTime, endTime];
}

// @parity: py=ashtottari_dasha_start_date
export function ashtottariDashaStartDatePy(
  jd: number,
  place: Place,
  tithiIndex = 1,
): [number, number] {
  const frac = (jd + 0.5) - Math.floor(jd + 0.5);
  const birthTimeHrs = frac * 24;
  const tit = tithiUsingPlanetSpeedPy(jd, place, tithiIndex);
  const tFrac = getFractionPy(tit[1], tit[2], birthTimeHrs);
  const [lord, res] = ashtottariAdhipathiPy(tit[0])!;
  const periodElapsed = (1 - tFrac) * res * YEAR_DURATION;
  const startJd = jd - periodElapsed;
  return [lord, startJd];
}

// @parity: py=ashtottari_mahadasa
export function ashtottariMahadasaPy(
  jd: number,
  place: Place,
  tithiIndex: number,
): Map<number, number> {
  let [lord, startDate] = ashtottariDashaStartDatePy(jd, place, tithiIndex);
  const retval = new Map<number, number>();
  for (let i = 0; i < ASHTOTTARI_LORDS.length; i++) {
    retval.set(lord, startDate);
    startDate += LORD_DURATIONS[lord]! * YEAR_DURATION;
    lord = ashtottariNextAdhipatiPy(lord);
  }
  return retval;
}

// @parity: py=ashtottari_bhukthi
export function ashtottariBhukthiPy(
  dhasaLord: number,
  startDate: number,
  antardhasaOption = 3,
): Map<number, number> {
  let lord = dhasaLord;
  if (antardhasaOption === 3 || antardhasaOption === 4) {
    lord = ashtottariNextAdhipatiPy(lord, 1);
  } else if (antardhasaOption === 5 || antardhasaOption === 6) {
    lord = ashtottariNextAdhipatiPy(lord, -1);
  }
  const dirn = (antardhasaOption === 1 || antardhasaOption === 3 || antardhasaOption === 5) ? 1 : -1;
  const dhasaLordDuration = LORD_DURATIONS[dhasaLord]!;
  const retval = new Map<number, number>();
  let cur = startDate;
  for (let i = 0; i < ASHTOTTARI_LORDS.length; i++) {
    retval.set(lord, cur);
    const lordDuration = LORD_DURATIONS[lord]!;
    const factor = (lordDuration * dhasaLordDuration) / HUMAN_LIFE_SPAN;
    cur += factor * YEAR_DURATION;
    lord = ashtottariNextAdhipatiPy(lord, dirn);
  }
  return retval;
}

// @parity: py=get_ashtottari_dhasa_bhukthi
export function getAshtottariDhasaBhukthiPy(
  jd: number,
  place: Place,
  useTribhagiVariation = false,
  includeAntardhasa = true,
  tithiIndex = 1,
  antardhasaOption = 3,
): Array<[number, number, string] | [number, string]> {
  const durnMap: Record<number, number> = { ...LORD_DURATIONS };
  let lifeSpan = HUMAN_LIFE_SPAN;
  if (useTribhagiVariation) {
    const tf = 1 / 3;
    lifeSpan *= tf;
    for (const k of Object.keys(durnMap)) {
      const kn = Number(k);
      durnMap[kn] = pyRound(durnMap[kn]! * tf, 2);
    }
  }
  const frac = (jd + 0.5) - Math.floor(jd + 0.5);
  const birthTimeHrs = frac * 24;
  const tit = tithiUsingPlanetSpeedPy(jd, place, tithiIndex);
  const tFrac = getFractionPy(tit[1], tit[2], birthTimeHrs);
  let [lord] = ashtottariAdhipathiPy(tit[0])!;
  let startDate = jd - (1 - tFrac) * durnMap[lord]! * YEAR_DURATION;
  const dashas = new Map<number, number>();
  for (let i = 0; i < ASHTOTTARI_LORDS.length; i++) {
    dashas.set(lord, startDate);
    startDate += durnMap[lord]! * YEAR_DURATION;
    lord = ashtottariNextAdhipatiPy(lord);
  }
  const dhasaBhukthi: Array<[number, number, string] | [number, string]> = [];
  for (const [dhasaLord, dStart] of dashas.entries()) {
    if (includeAntardhasa) {
      let bLord = dhasaLord;
      if (antardhasaOption === 3 || antardhasaOption === 4) {
        bLord = ashtottariNextAdhipatiPy(bLord, 1);
      } else if (antardhasaOption === 5 || antardhasaOption === 6) {
        bLord = ashtottariNextAdhipatiPy(bLord, -1);
      }
      const dirn = (antardhasaOption === 1 || antardhasaOption === 3 || antardhasaOption === 5) ? 1 : -1;
      const dhasaLordDuration = durnMap[dhasaLord]!;
      let bStart = dStart;
      for (let k = 0; k < ASHTOTTARI_LORDS.length; k++) {
        dhasaBhukthi.push([dhasaLord, bLord, pyFormatJd(bStart, true)]);
        const factor = (durnMap[bLord]! * dhasaLordDuration) / lifeSpan;
        bStart += factor * YEAR_DURATION;
        bLord = ashtottariNextAdhipatiPy(bLord, dirn);
      }
    } else {
      dhasaBhukthi.push([dhasaLord, pyFormatJd(dStart, true)]);
    }
  }
  return dhasaBhukthi;
}
