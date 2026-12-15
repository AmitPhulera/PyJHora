/**
 * Ashtottari Dasha System
 * Ported from PyJHora ashtottari.py
 * 
 * 108-year dasha cycle with 8 lords (excludes Rahu and Ketu lords)
 */

import {
    JUPITER,
    MARS, MERCURY,
    MOON,
    PLANET_NAMES_EN,
    SATURN,
    SIDEREAL_YEAR,
    SUN,
    VENUS
} from '../../constants';
import { getDivisionalChart, PlanetPosition } from '../../horoscope/charts';
import {
  getHouseOwnerFromPlanetPositions,
  getQuadrantsOfRaasi,
  getTrinesOfRaasi,
  normalizePlanetPositions
} from '../../horoscope/house';
import { getPlanetLongitude } from '../../panchanga/drik';
import type { Place } from '../../types';
import { normalizeDegrees } from '../../utils/angle';
import { julianDayToGregorian } from '../../utils/julian';
import { pyFormatJd } from '../parity-helpers';
import { resolveStartingPlanetLongitude } from './special-planet-helper';

// ============================================================================
// TYPES
// ============================================================================

export interface AshtottariDashaBalance {
  years: number;
  months: number;
  days: number;
}

export interface AshtottariDashaPeriod {
  lord: number;
  lordName: string;
  startJd: number;
  startDate: string;
  durationYears: number;
}

export interface AshtottariBhuktiPeriod {
  dashaLord: number;
  bhuktiLord: number;
  bhuktiLordName: string;
  startJd: number;
  startDate: string;
}

export interface AshtottariResult {
  mahadashas: AshtottariDashaPeriod[];
  bhuktis?: AshtottariBhuktiPeriod[];
}

// ============================================================================
// CONSTANTS
// ============================================================================

/** Total lifespan for Ashtottari = 108 years */
const ASHTOTTARI_TOTAL_YEARS = 108;

/** Year duration in days */
const YEAR_DURATION = SIDEREAL_YEAR;

/** 
 * Ashtottari adhipati (lords) list
 * Order: Sun(6), Moon(15), Mars(8), Mercury(17), Saturn(10), Jupiter(19), Rahu(12), Venus(21)
 * Note: This uses only 8 lords unlike Vimsottari's 9
 */
const ASHTOTTARI_LORDS = [SUN, MOON, MARS, MERCURY, SATURN, JUPITER, 7, VENUS]; // 7 = Rahu placeholder

/** Dasha period for each lord in years */
const ASHTOTTARI_YEARS: Record<number, number> = {
  [SUN]: 6,
  [MOON]: 15,
  [MARS]: 8,
  [MERCURY]: 17,
  [SATURN]: 10,
  [JUPITER]: 19,
  7: 12,  // Rahu
  [VENUS]: 21
};

/**
 * Nakshatra ranges for each lord
 * Format: [startNak, endNak] (1-indexed)
 * Each range corresponds to specific nakshatras
 */
interface NakshatraRange {
  start: number;
  end: number;
  duration: number;
}

const ASHTOTTARI_NAK_RANGES: Record<number, NakshatraRange> = {
  [SUN]: { start: 6, end: 9, duration: 6 },
  [MOON]: { start: 10, end: 12, duration: 15 },
  [MARS]: { start: 13, end: 16, duration: 8 },
  [MERCURY]: { start: 17, end: 19, duration: 17 },
  [SATURN]: { start: 20, end: 22, duration: 10 },
  [JUPITER]: { start: 23, end: 25, duration: 19 },
  7: { start: 26, end: 2, duration: 12 },  // Rahu (wraps around)
  [VENUS]: { start: 3, end: 5, duration: 21 }
};

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Get the Ashtottari adhipati (lord) for a nakshatra
 * @param nakshatra - Nakshatra number (1-27)
 * @returns [lord, nakRangeInfo] or undefined
 */
// @parity: py=ashtottari_adhipathi
export function getAshtottariAdhipati(nakshatra: number): [number, NakshatraRange] | undefined {
  for (const [lordStr, range] of Object.entries(ASHTOTTARI_NAK_RANGES)) {
    const lord = parseInt(lordStr, 10);
    const { start } = range;
    let { end } = range;
    let nak = nakshatra;
    
    // Handle wraparound (e.g., Rahu: 26-2)
    if (end < start) {
      end += 27;
      if (nak < start) {
        nak += 27;
      }
    }
    
    if (nak >= start && nak <= end) {
      return [lord, range];
    }
  }
  return undefined;
}

/**
 * Get the next adhipati in the Ashtottari sequence
 * @param lord - Current lord
 * @param direction - 1 for forward, -1 for backward
 * @returns Next lord
 */
// @parity: py=ashtottari_next_adhipati
export function getNextAshtottariAdhipati(lord: number, direction = 1): number {
  const currentIndex = ASHTOTTARI_LORDS.indexOf(lord);
  if (currentIndex === -1) {
    // Default to first lord if not found
    return ASHTOTTARI_LORDS[0]!;
  }
  const nextIndex = ((currentIndex + direction) % 8 + 8) % 8;
  return ASHTOTTARI_LORDS[nextIndex]!;
}

/**
 * Format Julian Day as date string
 */
function formatJdAsDate(jd: number): string {
  const { date, time } = julianDayToGregorian(jd);
  const pad = (n: number) => Math.abs(n).toString().padStart(2, '0');
  const hour12 = time.hour % 12 || 12;
  const ampm = time.hour < 12 ? 'AM' : 'PM';
  const yearStr = date.year < 0 ? `${Math.abs(date.year)} BC` : date.year.toString();
  return `${yearStr}-${pad(date.month)}-${pad(date.day)} ${pad(hour12)}:${pad(time.minute)}:${pad(time.second)} ${ampm}`;
}

// ============================================================================
// DASHA START DATE CALCULATION
// ============================================================================

/**
 * Calculate the start date of the Ashtottari mahadasha at birth
 * @param jd - Julian Day Number (birth time)
 * @param place - Place data
 * @param starPositionFromMoon - Which nakshatra to use
 * @param startingPlanet - Planet to calculate from
 * @returns [lord, startDate JD]
 */
// @parity: py=ashtottari_dasha_start_date
export function ashtottariDashaStartDate(
  jd: number,
  place: Place,
  starPositionFromMoon = 1,
    startingPlanet = MOON,
    divisionalChartFactor = 1
): [number, number] {
  const oneStar = 360 / 27; // 13°20'
  
  // Get the planet longitude
  let planetLong = getPlanetLongitude(jd, place, startingPlanet);
  
    // Apply Varga correction if divisional chart specified
    if (divisionalChartFactor > 1) {
        const d1Pos: PlanetPosition = { planet: startingPlanet, rasi: Math.floor(planetLong / 30), longitude: planetLong % 30 };
        const vargaPos = getDivisionalChart([d1Pos], divisionalChartFactor)[0];
        if (vargaPos) {
            planetLong = vargaPos.rasi * 30 + vargaPos.longitude;
        }
    }

  // Adjust for star position from moon
  if (startingPlanet === MOON) {
    planetLong += (starPositionFromMoon - 1) * oneStar;
    planetLong = normalizeDegrees(planetLong);
  }
  
  // Calculate nakshatra (1-indexed)
  const nakIndex = Math.floor(planetLong / oneStar);
  const nakNumber = nakIndex + 1;
  
  // Get the lord and range info
  const result = getAshtottariAdhipati(nakNumber);
  if (!result) {
    // Fallback to first lord
    return [SUN, jd];
  }
  
  const [lord, range] = result;
  const { start, duration } = range;
  let { end } = range;
  
  // Handle wraparound
  if (end < start) {
    end += 27;
  }
  const rangeSpan = end - start + 1;
  
  // Calculate position within the range
  const rangeStartLong = (start - 1) * oneStar;
  const rangeSpanDegrees = rangeSpan * oneStar;
  const positionInRange = (planetLong - rangeStartLong + 360) % 360;
  
  // Calculate elapsed period
  const periodElapsedFraction = positionInRange / rangeSpanDegrees;
  const periodElapsedDays = periodElapsedFraction * duration * YEAR_DURATION;
  
  // Start date is that many days before birth
  const startDate = jd - periodElapsedDays;
  
  return [lord, startDate];
}

// ============================================================================
// MAHADASHA CALCULATION
// ============================================================================

/**
 * Calculate all 8 Ashtottari mahadashas
 * @param jd - Julian Day Number
 * @param place - Place data
 * @param starPositionFromMoon - Which nakshatra to use
 * @param startingPlanet - Starting planet
 * @returns Map of lord to start date
 */
// @parity: py=ashtottari_mahadasa
export function ashtottariMahadasha(
  jd: number,
  place: Place,
  starPositionFromMoon = 1,
    startingPlanet = MOON,
    divisionalChartFactor = 1
): Map<number, number> {
  let [lord, startDate] = ashtottariDashaStartDate(
      jd, place, starPositionFromMoon, startingPlanet, divisionalChartFactor
  );
  
  const dashas = new Map<number, number>();
  
  for (let i = 0; i < 8; i++) {
    dashas.set(lord, startDate);
    const periodYears = ASHTOTTARI_YEARS[lord] ?? 0;
    startDate += periodYears * YEAR_DURATION;
    lord = getNextAshtottariAdhipati(lord);
  }
  
  return dashas;
}

// ============================================================================
// BHUKTI CALCULATION
// ============================================================================

/**
 * Calculate bhuktis (sub-periods) for an Ashtottari mahadasha
 * @param mahaLord - Mahadasha lord
 * @param startDate - Start date of mahadasha
 * @param antardashaOption - Variation option (1-6)
 * @returns Map of bhukti lord to start date
 */
// @parity: py=ashtottari_bhukthi
export function ashtottariBhukti(
  mahaLord: number,
  startDate: number,
  antardashaOption = 1
): Map<number, number> {
  let lord = mahaLord;
  
  // Adjust starting lord based on option
  if (antardashaOption === 3 || antardashaOption === 4) {
    lord = getNextAshtottariAdhipati(lord, 1);
  } else if (antardashaOption === 5 || antardashaOption === 6) {
    lord = getNextAshtottariAdhipati(lord, -1);
  }
  
  // Direction
  const direction = (antardashaOption === 1 || antardashaOption === 3 || antardashaOption === 5) ? 1 : -1;
  
  const bhuktis = new Map<number, number>();
  const dashaLordDuration = ASHTOTTARI_YEARS[lord] ?? 0;

  for (let i = 0; i < 8; i++) {
    bhuktis.set(lord, startDate);

    // Bhukti duration = (current lord's duration * dasha lord's duration) / total cycle
    const lordDuration = ASHTOTTARI_YEARS[lord] ?? 0;
    const factor = (lordDuration * dashaLordDuration) / ASHTOTTARI_TOTAL_YEARS;
    
    startDate += factor * YEAR_DURATION;
    lord = getNextAshtottariAdhipati(lord, direction);
  }
  
  return bhuktis;
}

// ============================================================================
// MAIN FUNCTION
// ============================================================================

/**
 * Get complete Ashtottari dasha-bhukti data
 * @param jd - Julian Day Number (birth time)
 * @param place - Place data
 * @param options - Calculation options
 * @returns Ashtottari result with periods
 */
// @parity: py=get_ashtottari_dhasa_bhukthi
export function getAshtottariDashaBhukti(
  jd: number,
  place: Place,
  options: {
    starPositionFromMoon?: number;
    startingPlanet?: number;
    includeBhuktis?: boolean;
    antardashaOption?: number;
      divisionalChartFactor?: number;
  } = {}
): AshtottariResult {
  const {
    starPositionFromMoon = 1,
    startingPlanet = MOON,
    includeBhuktis = true,
      antardashaOption = 1,
      divisionalChartFactor = 1
  } = options;
  
  // Get all mahadashas
    const dashaMap = ashtottariMahadasha(jd, place, starPositionFromMoon, startingPlanet, divisionalChartFactor);
  
  // Convert to array
  const dashaEntries = Array.from(dashaMap.entries());
  const mahadashas: AshtottariDashaPeriod[] = dashaEntries.map((entry) => {
    const [lord, startJd] = entry;
    const periodYears = ASHTOTTARI_YEARS[lord] ?? 0;
    
    // Get lord name (handle Rahu specially)
    const lordName = lord === 7 ? 'Rahu' : (PLANET_NAMES_EN[lord] ?? `Planet ${lord}`);
    
    return {
      lord,
      lordName,
      startJd,
      startDate: formatJdAsDate(startJd),
      durationYears: periodYears
    };
  });
  
  if (!includeBhuktis) {
    return { mahadashas };
  }
  
  // Calculate bhuktis
  const bhuktis: AshtottariBhuktiPeriod[] = [];
  
  for (const dasha of mahadashas) {
    const bhuktiMap = ashtottariBhukti(dasha.lord, dasha.startJd, antardashaOption);
    
    for (const [bhuktiLord, startJd] of bhuktiMap) {
      const bhuktiLordName = bhuktiLord === 7 ? 'Rahu' : (PLANET_NAMES_EN[bhuktiLord] ?? `Planet ${bhuktiLord}`);
      
      bhuktis.push({
        dashaLord: dasha.lord,
        bhuktiLord,
        bhuktiLordName,
        startJd,
        startDate: formatJdAsDate(startJd)
      });
    }
  }
  
  return {
    mahadashas,
    bhuktis
  };
}

// ============================================================================
// PYTHON PARITY ADAPTERS
// ============================================================================

type AshtottariDictEntry = [[number, number], number];

const ASHTOTTARI_DICT_SEED_ENTRIES: Array<[number, AshtottariDictEntry]> = [
  [0, [[6, 9], 6]],
  [1, [[10, 12], 15]],
  [2, [[13, 16], 8]],
  [3, [[17, 19], 17]],
  [6, [[20, 22], 10]],
  [4, [[23, 25], 19]],
  [7, [[26, 2], 12]],
  [5, [[3, 5], 21]],
];

function getAshtottariDictEntriesPy(seedStar = 6): Map<number, AshtottariDictEntry> {
  const m = new Map<number, AshtottariDictEntry>();
  if (seedStar === 6) {
    for (const [k, [[s, e], d]] of ASHTOTTARI_DICT_SEED_ENTRIES) {
      m.set(k, [[s, e], d]);
    }
    return m;
  }
  let nak = seedStar;
  for (const [p, [[nb, ne], durn]] of ASHTOTTARI_DICT_SEED_ENTRIES) {
    const nakDiff = ne - nb;
    const nsb = nak;
    const nse = (((nsb + nakDiff) % 28) + 28) % 28;
    m.set(p, [[nsb, nse], durn]);
    nak = (nse + 1) % 28;
  }
  return m;
}

// @parity: py=applicability_check
export function applicabilityCheckPy(planetPositionsIn: unknown[]): boolean {
  const pp = normalizePlanetPositions(planetPositionsIn);
  const ascHouse = pp[0]!.rasi;
  const lagnaLord = getHouseOwnerFromPlanetPositions(pp, ascHouse);
  const houseOfLagnaLord = pp[lagnaLord + 1]!.rasi;
  const rahuHouse = pp[8]!.rasi;
  const chk1 = getTrinesOfRaasi(houseOfLagnaLord).includes(rahuHouse) && rahuHouse !== ascHouse;
  const chk2 = getQuadrantsOfRaasi(houseOfLagnaLord).includes(rahuHouse) && rahuHouse !== ascHouse;
  return chk1 || chk2;
}

function ashtottariAdhipathiWithDict(
  nak: number,
  dict: Map<number, AshtottariDictEntry>,
): [number, AshtottariDictEntry] | undefined {
  for (const [key, value] of dict.entries()) {
    const startingStar = value[0][0];
    let endingStar = value[0][1];
    let nak1 = nak;
    if (endingStar < startingStar) {
      endingStar += 27;
      if (nak1 < startingStar) nak1 += 27;
    }
    if (nak1 >= startingStar && nak1 <= endingStar) {
      return [key, value];
    }
  }
  return undefined;
}

// @parity: py=ashtottari_adhipathi
export function ashtottariAdhipathiPy(nak: number): [number, AshtottariDictEntry] | undefined {
  return ashtottariAdhipathiWithDict(nak, getAshtottariDictEntriesPy(6));
}

async function ashtottariDashaStartDateWithDict(
  jd: number,
  place: Place,
  divisionalChartFactor: number,
  chartMethod: number,
  starPositionFromMoon: number,
  dhasaStartingPlanet: number | string,
  dict: Map<number, AshtottariDictEntry>,
): Promise<[number, number]> {
  const oneStar = 360 / 27;
  let planetLong = await resolveStartingPlanetLongitude(
    dhasaStartingPlanet,
    jd,
    place,
    divisionalChartFactor,
    chartMethod,
    1,
  );
  if (dhasaStartingPlanet === 1) {
    planetLong += (starPositionFromMoon - 1) * oneStar;
  }
  const nak = Math.floor(planetLong / oneStar);
  const [lord, res] = ashtottariAdhipathiWithDict(nak + 1, dict)!;
  const period = res[1];
  const startNak = res[0][0];
  const endNak = res[0][1];
  let periodElapsed = (planetLong - (startNak - 1) * oneStar) / ((endNak - startNak + 1) * oneStar);
  periodElapsed *= period * YEAR_DURATION;
  const startDate = jd - periodElapsed;
  return [lord, startDate];
}

// @parity: py=ashtottari_dasha_start_date
export async function ashtottariDashaStartDatePy(
  jd: number,
  place: Place,
  divisionalChartFactor = 1,
  chartMethod = 1,
  starPositionFromMoon = 1,
  dhasaStartingPlanet: number | string = 1,
): Promise<[number, number]> {
  return ashtottariDashaStartDateWithDict(
    jd, place, divisionalChartFactor, chartMethod, starPositionFromMoon, dhasaStartingPlanet,
    getAshtottariDictEntriesPy(6),
  );
}

// @parity: py=ashtottari_mahadasa
export async function ashtottariMahadasaPy(
  jd: number,
  place: Place,
  divisionalChartFactor = 1,
  chartMethod = 1,
  starPositionFromMoon = 1,
  dhasaStartingPlanet: number | string = 1,
): Promise<Map<number, number>> {
  const dict = getAshtottariDictEntriesPy(6);
  let [lord, startDate] = await ashtottariDashaStartDateWithDict(
    jd, place, divisionalChartFactor, chartMethod, starPositionFromMoon, dhasaStartingPlanet, dict,
  );
  const retval = new Map<number, number>();
  for (let i = 0; i < ASHTOTTARI_LORDS.length; i++) {
    retval.set(lord, startDate);
    const lordDuration = dict.get(lord)![1];
    startDate += lordDuration * YEAR_DURATION;
    lord = getNextAshtottariAdhipati(lord);
  }
  return retval;
}

// @parity: py=ashtottari_bhukthi
export function ashtottariBhukthiPy(
  dhasaLord: number,
  startDate: number,
  antardhasaOption = 1,
): Map<number, number> {
  return ashtottariBhukti(dhasaLord, startDate, antardhasaOption);
}

// @parity: py=ashtottari_anthara
export function ashtottariAntharaPy(
  dhasaLord: number,
  bhukthiLord: number,
  bhukthiLordStartDate: number,
): Map<number, number> {
  const dhasaLordDuration = ASHTOTTARI_YEARS[dhasaLord] ?? 0;
  const retval = new Map<number, number>();
  let lord = bhukthiLord;
  let cur = bhukthiLordStartDate;
  for (let i = 0; i < ASHTOTTARI_LORDS.length; i++) {
    retval.set(lord, cur);
    const lordDuration = ASHTOTTARI_YEARS[lord] ?? 0;
    const factor = (lordDuration * dhasaLordDuration) / ASHTOTTARI_TOTAL_YEARS;
    cur += factor * YEAR_DURATION;
    lord = getNextAshtottariAdhipati(lord);
  }
  return retval;
}

// @parity: py=get_ashtottari_dhasa_bhukthi
export async function getAshtottariDhasaBhukthiPy(
  jd: number,
  place: Place,
  divisionalChartFactor = 1,
  _chartMethod = 1,
  starPositionFromMoon = 1,
  useTribhagiVariation = false,
  includeAntardhasa = true,
  antardhasaOption = 1,
  dhasaStartingPlanet: number | string = 1,
  seedStar = 6,
): Promise<Array<[number, number, string] | [number, string]>> {
  const dict = getAshtottariDictEntriesPy(seedStar);
  let lifeSpan = ASHTOTTARI_TOTAL_YEARS;
  let dhasaCycles = 1;
  if (useTribhagiVariation) {
    const tribhagiFactor = 1 / 3;
    dhasaCycles = Math.trunc(dhasaCycles / tribhagiFactor);
    lifeSpan *= tribhagiFactor;
    for (const [k, [v1, v2]] of dict.entries()) {
      dict.set(k, [v1, v2 * tribhagiFactor]);
    }
  }
  let [lord, startDate] = await ashtottariDashaStartDateWithDict(
    jd, place, divisionalChartFactor, 1, starPositionFromMoon, dhasaStartingPlanet, dict,
  );
  const dashas = new Map<number, number>();
  for (let i = 0; i < ASHTOTTARI_LORDS.length; i++) {
    dashas.set(lord, startDate);
    const lordDuration = dict.get(lord)![1];
    startDate += lordDuration * YEAR_DURATION;
    lord = getNextAshtottariAdhipati(lord);
  }
  const dhasaBhukthi: Array<[number, number, string] | [number, string]> = [];
  for (let c = 0; c < dhasaCycles; c++) {
    for (const [dhasaLord, dStart] of dashas.entries()) {
      if (includeAntardhasa) {
        let bLord = dhasaLord;
        if (antardhasaOption === 3 || antardhasaOption === 4) {
          bLord = getNextAshtottariAdhipati(dhasaLord, 1);
        } else if (antardhasaOption === 5 || antardhasaOption === 6) {
          bLord = getNextAshtottariAdhipati(dhasaLord, -1);
        }
        const dirn = (antardhasaOption === 1 || antardhasaOption === 3 || antardhasaOption === 5) ? 1 : -1;
        const dhasaLordDuration = dict.get(bLord)![1];
        let bStart = dStart;
        for (let k = 0; k < ASHTOTTARI_LORDS.length; k++) {
          dhasaBhukthi.push([dhasaLord, bLord, pyFormatJd(bStart, true)]);
          const lordDuration = dict.get(bLord)![1];
          const factor = (lordDuration * dhasaLordDuration) / lifeSpan;
          bStart += factor * YEAR_DURATION;
          bLord = getNextAshtottariAdhipati(bLord, dirn);
        }
      } else {
        dhasaBhukthi.push([dhasaLord, pyFormatJd(dStart, true)]);
      }
    }
  }
  return dhasaBhukthi;
}
