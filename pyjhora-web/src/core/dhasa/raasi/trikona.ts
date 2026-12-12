/**
 * Trikona Dasha System
 * Ported from PyJHora trikona.py
 * 
 * Raasi-based dasha using trine signs as seed
 * Uses Narayana-style duration calculation
 */

import { EVEN_FOOTED_SIGNS, HOUSE_STRENGTHS_OF_PLANETS, RASI_NAMES_EN, SIDEREAL_YEAR, STRENGTH_DEBILITATED, STRENGTH_EXALTED } from '../../constants';
import { PlanetPosition } from '../../horoscope/charts';
import { getHouseOwnerFromPlanetPositions, getStrongerRasi } from '../../horoscope/house';
import type { Place } from '../../types';
import { julianDayToGregorian, type DateLike, type TimeLike } from '../../utils/julian';
import { dobTobToJd, getDivisionalPositionsWithAsc, pyFormatJd } from '../parity-helpers';

// ============================================================================
// TYPES
// ============================================================================

export interface TrikonaDashaPeriod {
  rasi: number;
  rasiName: string;
  startJd: number;
  startDate: string;
  durationYears: number;
}

export interface TrikonaBhuktiPeriod {
  dashaRasi: number;
  bhuktiRasi: number;
  bhuktiRasiName: string;
  startJd: number;
  startDate: string;
  durationYears: number;
}

export interface TrikonaResult {
  mahadashas: TrikonaDashaPeriod[];
  bhuktis?: TrikonaBhuktiPeriod[];
}

// ============================================================================
// CONSTANTS
// ============================================================================

const YEAR_DURATION = SIDEREAL_YEAR;
const EVEN_SIGNS = [1, 3, 5, 7, 9, 11];

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Get planet positions as PlanetPosition array
 */
function getPlanetPositionsArray(jd: number, place: Place, divisionalChartFactor: number): PlanetPosition[] {
  return getDivisionalPositionsWithAsc(jd, place, divisionalChartFactor);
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

/**
 * Get trines (1st, 5th, 9th) of a sign
 */
function getTrines(sign: number): [number, number, number] {
  return [
    sign,
    (sign + 4) % 12,  // 5th from sign
    (sign + 8) % 12   // 9th from sign
  ];
}

/**
 * Calculate Narayana-style duration based on lord position
 */
function getDhasaDuration(
  planetPositions: PlanetPosition[],
  sign: number
): number {
  const lordOfSign = getHouseOwnerFromPlanetPositions(planetPositions, sign, false);
  
  const lordPosition = planetPositions.find(p => p.planet === lordOfSign);
  if (!lordPosition) {
    return 12;
  }
  
  const houseOfLord = lordPosition.rasi;
  
  let dhasaPeriod: number;
  if (EVEN_FOOTED_SIGNS.includes(sign)) {
    dhasaPeriod = ((sign - houseOfLord) % 12 + 12) % 12;
  } else {
    dhasaPeriod = ((houseOfLord - sign) % 12 + 12) % 12;
  }
  
  dhasaPeriod = dhasaPeriod === 0 ? 12 : dhasaPeriod;

  // Exalted lord: +1 year; Debilitated lord: -1 year
  const strength = HOUSE_STRENGTHS_OF_PLANETS[lordOfSign]?.[houseOfLord];
  if (strength === STRENGTH_EXALTED) {
    dhasaPeriod += 1;
  } else if (strength === STRENGTH_DEBILITATED) {
    dhasaPeriod -= 1;
  }

  return dhasaPeriod;
}

// ============================================================================
// MAIN FUNCTION
// ============================================================================

/**
 * Get Trikona Dasha periods
 * Uses the strongest of the trine signs as seed
 */
// @parity: py=get_dhasa_antardhasa
export function getTrikonaDashaBhukti(
  jd: number,
  place: Place,
  options: {
    divisionalChartFactor?: number;
    includeBhuktis?: boolean;
  } = {}
): TrikonaResult {
  const {
    divisionalChartFactor = 1,
    includeBhuktis = true
  } = options;
  
  const planetPositions = getPlanetPositionsArray(jd, place, divisionalChartFactor);
  
  // Get ascendant (real Ascendant at index 0, planet = -1)
  const ascHouse = planetPositions.find(p => p.planet === -1)?.rasi ?? planetPositions[0]?.rasi ?? 0;
  
  // Get trines of ascendant
  const trikonas = getTrines(ascHouse);
  
  // Find strongest of trines
  const ds1 = getStrongerRasi(planetPositions, trikonas[0], trikonas[1]);
  const dhasaSeedSign = getStrongerRasi(planetPositions, ds1, trikonas[2]);
  
  // Build dasha progression
  let dhasaLords: number[];
  if (EVEN_SIGNS.includes(dhasaSeedSign)) {
    dhasaLords = Array.from({ length: 12 }, (_, h) => (dhasaSeedSign - h + 12) % 12);
  } else {
    dhasaLords = Array.from({ length: 12 }, (_, h) => (dhasaSeedSign + h) % 12);
  }
  
  const mahadashas: TrikonaDashaPeriod[] = [];
  const bhuktis: TrikonaBhuktiPeriod[] = [];
  let startJd = jd;
  
  for (const dhasaLord of dhasaLords) {
    const duration = getDhasaDuration(planetPositions, dhasaLord);
    const rasiName = RASI_NAMES_EN[dhasaLord] ?? `Rasi ${dhasaLord}`;
    
    mahadashas.push({
      rasi: dhasaLord,
      rasiName,
      startJd,
      startDate: formatJdAsDate(startJd),
      durationYears: duration
    });
    
    if (includeBhuktis) {
      // Bhuktis based on even/odd sign direction
      let bhuktiLords: number[];
      if (EVEN_SIGNS.includes(dhasaLord)) {
        bhuktiLords = Array.from({ length: 12 }, (_, h) => (dhasaLord - h + 12) % 12);
      } else {
        bhuktiLords = Array.from({ length: 12 }, (_, h) => (dhasaLord + h) % 12);
      }
      
      const bhuktiDuration = duration / 12;
      let bhuktiStartJd = startJd;
      
      for (const bhuktiLord of bhuktiLords) {
        const bhuktiRasiName = RASI_NAMES_EN[bhuktiLord] ?? `Rasi ${bhuktiLord}`;
        
        bhuktis.push({
          dashaRasi: dhasaLord,
          bhuktiRasi: bhuktiLord,
          bhuktiRasiName,
          startJd: bhuktiStartJd,
          startDate: formatJdAsDate(bhuktiStartJd),
          durationYears: bhuktiDuration
        });
        
        bhuktiStartJd += bhuktiDuration * YEAR_DURATION;
      }
    }
    
    startJd += duration * YEAR_DURATION;
  }
  
  return includeBhuktis ? { mahadashas, bhuktis } : { mahadashas };
}

// ============================================================================
// PYTHON 1:1 PARITY ADAPTER FOR trikona
// ============================================================================

// @parity: py=get_dhasa_antardhasa
export function trikonaGetDhasaAntardhasaPy(
  dob: DateLike,
  tob: TimeLike,
  place: Place,
  divisionalChartFactor = 1,
  _years = 1,
  _months = 1,
  _sixtyHours = 1,
  includeAntardhasa = true,
): Array<[number, number, string, number] | [number, string, number]> {
  const jdAtDob = dobTobToJd(dob, tob);
  const planetPositions = getDivisionalPositionsWithAsc(jdAtDob, place, divisionalChartFactor);
  const trikonas = getTrines(planetPositions[0]!.rasi);
  const ds1 = getStrongerRasi(planetPositions, trikonas[0], trikonas[1]);
  const dhasaSeedSign = getStrongerRasi(planetPositions, ds1, trikonas[2]);
  const dhasaLords = EVEN_SIGNS.includes(dhasaSeedSign)
    ? Array.from({ length: 12 }, (_, h) => (dhasaSeedSign - h + 12) % 12)
    : Array.from({ length: 12 }, (_, h) => (dhasaSeedSign + h) % 12);

  const dhasaInfo: Array<[number, number, string, number] | [number, string, number]> = [];
  let startJd = jdAtDob;
  for (const dhasaLord of dhasaLords) {
    const duration = getDhasaDuration(planetPositions, dhasaLord);
    const bhukthis = EVEN_SIGNS.includes(dhasaLord)
      ? Array.from({ length: 12 }, (_, h) => (dhasaLord - h + 12) % 12)
      : Array.from({ length: 12 }, (_, h) => (dhasaLord + h) % 12);
    if (includeAntardhasa) {
      const dd = duration / 12;
      for (const bhukthiLord of bhukthis) {
        dhasaInfo.push([dhasaLord, bhukthiLord, pyFormatJd(startJd), dd]);
        startJd += dd * YEAR_DURATION;
      }
    } else {
      dhasaInfo.push([dhasaLord, pyFormatJd(startJd), duration]);
      startJd += duration * YEAR_DURATION;
    }
  }
  return dhasaInfo;
}
