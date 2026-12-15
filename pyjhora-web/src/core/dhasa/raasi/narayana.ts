/**
 * Narayana Dasha System
 * Ported from PyJHora narayana.py
 */

import {
  EVEN_FOOTED_SIGNS,
  HOUSE_STRENGTHS_OF_PLANETS,
  KETU,
  ODD_SIGNS,
  RASI_NAMES_EN,
  SATURN,
  SIDEREAL_YEAR,
  STRENGTH_DEBILITATED,
  STRENGTH_EXALTED
} from '../../constants';
import { PlanetPosition } from '../../horoscope/charts';
import { getHouseOwnerFromPlanetPositions, getStrongerRasi } from '../../horoscope/house';
import { nextSolarDate } from '../../panchanga/drik';
import type { Place } from '../../types';
import { julianDayToGregorian, type DateLike, type TimeLike } from '../../utils/julian';
import { dobTobToJd, getDivisionalPositionsWithAsc, pyFormatJd } from '../parity-helpers';

// ============================================================================
// TYPES
// ============================================================================

export interface NarayanaDashaPeriod {
  rasi: number;
  rasiName: string;
  startJd: number;
  startDate: string;
  durationYears: number;
}

export interface NarayanaBhuktiPeriod {
  dashaRasi: number;
  bhuktiRasi: number;
  bhuktiRasiName: string;
  startJd: number;
  startDate: string;
  durationYears: number;
}

export interface NarayanaResult {
  mahadashas: NarayanaDashaPeriod[];
  bhuktis?: NarayanaBhuktiPeriod[];
}

// ============================================================================
// CONSTANTS
// ============================================================================

const YEAR_DURATION = SIDEREAL_YEAR;

export const NARAYANA_DHASA_NORMAL_PROGRESSION = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  [1, 8, 3, 10, 5, 0, 7, 2, 9, 4, 11, 6],
  [2, 10, 6, 5, 1, 9, 8, 4, 0, 11, 7, 3],
  [3, 2, 1, 0, 11, 10, 9, 8, 7, 6, 5, 4],
  [4, 9, 2, 7, 0, 5, 10, 3, 8, 1, 6, 11],
  [5, 9, 1, 2, 6, 10, 11, 3, 7, 8, 0, 4],
  [6, 7, 8, 9, 10, 11, 0, 1, 2, 3, 4, 5],
  [7, 2, 9, 4, 11, 6, 1, 8, 3, 10, 5, 0],
  [8, 4, 0, 11, 7, 3, 2, 10, 6, 5, 1, 9],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 11, 10],
  [10, 3, 8, 1, 6, 11, 4, 9, 2, 7, 0, 5],
  [11, 3, 7, 8, 0, 4, 5, 9, 1, 2, 6, 10]
];

export const NARAYANA_DHASA_SATURN_EXCEPTION_PROGRESSION = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 0],
  [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 0, 1],
  [3, 4, 5, 6, 7, 8, 9, 10, 11, 0, 1, 2],
  [4, 5, 6, 7, 8, 9, 10, 11, 0, 1, 2, 3],
  [5, 6, 7, 8, 9, 10, 11, 0, 1, 2, 3, 4],
  [6, 7, 8, 9, 10, 11, 0, 1, 2, 3, 4, 5],
  [7, 8, 9, 10, 11, 0, 1, 2, 3, 4, 5, 6],
  [8, 9, 10, 11, 0, 1, 2, 3, 4, 5, 6, 7],
  [9, 10, 11, 0, 1, 2, 3, 4, 5, 6, 7, 8],
  [10, 11, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [11, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
];

export const NARAYANA_DHASA_KETU_EXCEPTION_PROGRESSION = [
  [0, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1],
  [1, 6, 11, 4, 9, 2, 7, 0, 5, 10, 3, 8],
  [2, 6, 10, 11, 3, 7, 8, 0, 4, 5, 9, 1],
  [3, 4, 5, 6, 7, 8, 9, 10, 11, 0, 1, 2],
  [4, 11, 6, 1, 8, 3, 10, 5, 0, 7, 2, 9],
  [5, 1, 9, 8, 4, 0, 11, 7, 3, 2, 10, 6],
  [6, 5, 4, 3, 2, 1, 0, 11, 10, 9, 8, 7],
  [7, 0, 5, 10, 3, 8, 1, 6, 11, 4, 9, 2],
  [8, 0, 4, 5, 9, 1, 2, 6, 10, 11, 3, 7],
  [9, 10, 11, 0, 1, 2, 3, 4, 5, 6, 7, 8],
  [10, 5, 0, 7, 2, 9, 4, 11, 6, 1, 8, 3],
  [11, 7, 3, 2, 10, 6, 5, 1, 9, 8, 4, 0]
];

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

export function getPlanetPositionsArray(jd: number, place: Place, divisionalChartFactor: number): PlanetPosition[] {
  return getDivisionalPositionsWithAsc(jd, place, divisionalChartFactor);
}

function formatJdAsDate(jd: number): string {
  const { date, time } = julianDayToGregorian(jd);
  const pad = (n: number) => Math.abs(n).toString().padStart(2, '0');
  const hour12 = time.hour % 12 || 12;
  const ampm = time.hour < 12 ? 'AM' : 'PM';
  const yearStr = date.year < 0 ? `${Math.abs(date.year)} BC` : date.year.toString();
  return `${yearStr}-${pad(date.month)}-${pad(date.day)} ${pad(hour12)}:${pad(time.minute)}:${pad(time.second)} ${ampm}`;
}

function getPlanetToHouseMap(planetPositions: PlanetPosition[]): Map<number, number> {
  const map = new Map<number, number>();
  for (const pos of planetPositions) {
    map.set(pos.planet, pos.rasi);
  }
  return map;
}

function countRasis(start: number, end: number): number {
  return ((end - start) % 12 + 12) % 12 + 1;
}

// @parity: py=_dhasa_duration
export function getNarayanaDashaDuration(
  planetPositions: PlanetPosition[],
  sign: number,
  varshaNarayana: boolean = false
): number {
  const lordOfSign = getHouseOwnerFromPlanetPositions(planetPositions, sign, false);

  const lordPosition = planetPositions.find(p => p.planet === lordOfSign);
  if (!lordPosition) {
    return 12; // Fallback
  }
  
  const houseOfLord = lordPosition.rasi;
  
  // Count
  let dhasaPeriod = 0;
  if (EVEN_FOOTED_SIGNS.includes(sign)) {
    dhasaPeriod = countRasis(houseOfLord, sign);
  } else {
    dhasaPeriod = countRasis(sign, houseOfLord);
  }
  
  dhasaPeriod -= 1; // Subtract one

  // Exception 1: if period is 0 (lord in same sign), becomes 12
  if (dhasaPeriod <= 0) {
    dhasaPeriod = 12;
  }
  
  // Exception 2: Exalted lord -> +1
  // Exception 3: Debilitated lord -> -1
  // Need strength matrix from constants
  const strength = HOUSE_STRENGTHS_OF_PLANETS[lordOfSign]?.[houseOfLord];
  
  if (strength === STRENGTH_EXALTED) {
    dhasaPeriod += 1;
  } else if (strength === STRENGTH_DEBILITATED) {
    dhasaPeriod -= 1;
  }
  
  if (varshaNarayana) {
    dhasaPeriod *= 3;
  }
  
  return dhasaPeriod;
}

// @parity: py=_narayana_antardhasa
export function getNarayanaAntardhasa(planetPositions: PlanetPosition[], dhasaRasi: number): number[] {
  // Logic from _narayana_antardhasa in narayana.py

  // 1. Lord of dhasa rasi
  const lordOfDhasaRasi = getHouseOwnerFromPlanetPositions(planetPositions, dhasaRasi, true);
  const houseOfDhasaRasiLord = planetPositions.find(p => p.planet === lordOfDhasaRasi)?.rasi ?? 0;

  // 2. Lord of 7th house from dhasa rasi
  const seventhHouse = (dhasaRasi + 6) % 12;
  const lordOf7th = getHouseOwnerFromPlanetPositions(planetPositions, seventhHouse, true);
  const houseOf7thLord = planetPositions.find(p => p.planet === lordOf7th)?.rasi ?? 0;

  // 3. Stronger of the two is seed
  const antardhasaSeedRasi = getStrongerRasi(planetPositions, houseOfDhasaRasiLord, houseOf7thLord);

  // 4. Calculate sequence
  const pToH = getPlanetToHouseMap(planetPositions);
  let direction = -1;

  if (pToH.get(SATURN) === antardhasaSeedRasi || ODD_SIGNS.includes(antardhasaSeedRasi)) {
    direction = 1;
  }

  if (pToH.get(KETU) === antardhasaSeedRasi) {
    direction *= -1;
  }

  return Array.from({ length: 12 }, (_, i) =>
    ((antardhasaSeedRasi + direction * i) % 12 + 12) % 12
  );
}

// ============================================================================
// INTERNAL CALCULATION
// ============================================================================

const HUMAN_LIFE_SPAN_NARAYANA = 120;

/**
 * Internal Narayana dasha calculation (shared by standard and varsha variants)
 *
 * When varshaNarayana=true:
 *   - Duration is multiplied by 3 (handled in getNarayanaDashaDuration)
 *   - dhasa_factor = sidereal_year / 360 (annual days per year-unit)
 *   - Life span limit = 120 * 3 = 360
 */
function narayanaDhasaCalculation(
  planetPositions: PlanetPosition[],
  dhasaSeedSign: number,
  startJd: number,
  includeBhuktis: boolean,
  varshaNarayana: boolean = false
): NarayanaResult {
  const pToH = getPlanetToHouseMap(planetPositions);

  const dhasaFactor = varshaNarayana ? YEAR_DURATION / 360 : YEAR_DURATION;
  const lifeSpanLimit = varshaNarayana
    ? HUMAN_LIFE_SPAN_NARAYANA * 3
    : HUMAN_LIFE_SPAN_NARAYANA;

  // Progression
  let dhasaProgression = NARAYANA_DHASA_NORMAL_PROGRESSION[dhasaSeedSign]!;

  if (pToH.get(KETU) === dhasaSeedSign) {
    dhasaProgression = NARAYANA_DHASA_KETU_EXCEPTION_PROGRESSION[dhasaSeedSign]!;
  } else if (pToH.get(SATURN) === dhasaSeedSign) {
    dhasaProgression = NARAYANA_DHASA_SATURN_EXCEPTION_PROGRESSION[dhasaSeedSign]!;
  }

  const mahadashas: NarayanaDashaPeriod[] = [];
  const bhuktis: NarayanaBhuktiPeriod[] = [];
  let currentJd = startJd;
  let totalDuration = 0;
  const firstCycleDurations: number[] = [];

  // First Cycle
  for (const dhasaLord of dhasaProgression) {
    const duration = getNarayanaDashaDuration(planetPositions, dhasaLord, varshaNarayana);
    firstCycleDurations.push(duration);

    const rasiName = RASI_NAMES_EN[dhasaLord] ?? `Rasi ${dhasaLord}`;

    mahadashas.push({
      rasi: dhasaLord,
      rasiName,
      startJd: currentJd,
      startDate: formatJdAsDate(currentJd),
      durationYears: duration
    });

    if (includeBhuktis) {
      const bhuktiLords = getNarayanaAntardhasa(planetPositions, dhasaLord);
      const bhuktiDuration = duration / 12;
      let bhuktiStartJd = currentJd;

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

        bhuktiStartJd += bhuktiDuration * dhasaFactor;
      }
    }

    currentJd += duration * dhasaFactor;
    totalDuration += duration;
  }

  // Second Cycle (if needed)
  if (totalDuration < lifeSpanLimit) {
    for (let c = 0; c < dhasaProgression.length; c++) {
      if (totalDuration >= lifeSpanLimit) break;

      const dhasaLord = dhasaProgression[c]!;
      const secondDuration = 12 - (firstCycleDurations[c] ?? 0);

      if (secondDuration <= 0) continue;

      totalDuration += secondDuration;

      const rasiName = RASI_NAMES_EN[dhasaLord] ?? `Rasi ${dhasaLord}`;

      mahadashas.push({
        rasi: dhasaLord,
        rasiName,
        startJd: currentJd,
        startDate: formatJdAsDate(currentJd),
        durationYears: secondDuration
      });

      if (includeBhuktis) {
        const bhuktiLords = getNarayanaAntardhasa(planetPositions, dhasaLord);
        const bhuktiDuration = secondDuration / 12;
        let bhuktiStartJd = currentJd;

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

          bhuktiStartJd += bhuktiDuration * dhasaFactor;
        }
      }

      currentJd += secondDuration * dhasaFactor;

      if (varshaNarayana && totalDuration >= lifeSpanLimit) break;
    }
  }

  return includeBhuktis ? { mahadashas, bhuktis } : { mahadashas };
}

// ============================================================================
// MAIN FUNCTIONS
// ============================================================================

// @parity: py=narayana_dhasa_for_divisional_chart
export function getNarayanaDashaBhukti(
  jd: number,
  place: Place,
  options: {
    divisionalChartFactor?: number;
    includeBhuktis?: boolean;
    seedSignOverride?: number;
  } = {}
): NarayanaResult {
  const {
    divisionalChartFactor = 1,
    includeBhuktis = true,
    seedSignOverride
  } = options;

  const planetPositions = getPlanetPositionsArray(jd, place, divisionalChartFactor);

  // Determine Seed Sign
  let dhasaSeedSign: number;

  if (seedSignOverride !== undefined && seedSignOverride >= 0) {
    dhasaSeedSign = seedSignOverride;
  } else {
    // Standard D-1 logic
    const ascHouse = planetPositions.find(p => p.planet === -1)?.rasi ?? planetPositions[0]?.rasi ?? 0;
    const seventhHouse = (ascHouse + 6) % 12;
    dhasaSeedSign = getStrongerRasi(planetPositions, ascHouse, seventhHouse);
  }

  return narayanaDhasaCalculation(planetPositions, dhasaSeedSign, jd, includeBhuktis, false);
}

/**
 * Varsha Narayana Dasha (annual variant)
 *
 * Python: varsha_narayana_dhasa_bhukthi()
 *
 * Key differences from standard Narayana:
 *   - Uses solar return positions for the given year
 *   - Seed sign = varga position of the annual house owner
 *   - Duration multiplied by 3
 *   - Factor divided by 360 (annual days instead of years)
 */
// @parity: py=varsha_narayana_dhasa_bhukthi
export function getVarshaNarayanaDashaBhukti(
  jd: number,
  place: Place,
  options: {
    divisionalChartFactor?: number;
    includeBhuktis?: boolean;
    years?: number;
    months?: number;
    sixtyHours?: number;
  } = {}
): NarayanaResult {
  const {
    divisionalChartFactor = 1,
    includeBhuktis = true,
    years = 1,
    months: _months = 1,
    sixtyHours: _sixtyHours = 1
  } = options;

  // Get solar return date
  const jdAtYears = nextSolarDate(jd, place, years);

  // Get rasi chart at solar return
  const rasiPositions = getPlanetPositionsArray(jdAtYears, place, 1);
  const _pToHRasi = getPlanetToHouseMap(rasiPositions);

  // Get varga chart at solar return
  const vargaPositions = getPlanetPositionsArray(jdAtYears, place, divisionalChartFactor);
  const pToHVarga = getPlanetToHouseMap(vargaPositions);

  // Natal lagna (real ascendant at index 0)
  const natalLagna = rasiPositions.find(p => p.planet === -1)?.rasi ?? rasiPositions[0]?.rasi ?? 0;

  // Annual house: (natal_lagna + years - 1 + divisionalChartFactor - 1) % 12
  const annualHouse = (natalLagna + (years - 1) + (divisionalChartFactor - 1)) % 12;

  // Find the owner of the annual house in the varga chart
  const annualHouseOwner = getHouseOwnerFromPlanetPositions(vargaPositions, annualHouse, true);

  // Seed sign = position of the annual house owner in varga chart
  const dhasaSeedSign = pToHVarga.get(annualHouseOwner) ?? 0;

  return narayanaDhasaCalculation(vargaPositions, dhasaSeedSign, jd, includeBhuktis, true);
}

// ============================================================================
// PYTHON 1:1 PARITY ADAPTERS FOR narayana
// ============================================================================

/** Python _narayana_antardhasa uses (dhasa_rasi + 7) % 12 (see narayana.py line 148). */
function narayanaAntardhasaPy(planetPositions: PlanetPosition[], dhasaRasi: number): number[] {
  const lordOfDhasaRasi = getHouseOwnerFromPlanetPositions(planetPositions, dhasaRasi, true);
  const houseOfDhasaRasiLord = planetPositions.find(p => p.planet === lordOfDhasaRasi)?.rasi ?? 0;

  const lordOf7th = getHouseOwnerFromPlanetPositions(planetPositions, (dhasaRasi + 7) % 12, true);
  const houseOf7thLord = planetPositions.find(p => p.planet === lordOf7th)?.rasi ?? 0;

  const antardhasaSeedRasi = getStrongerRasi(planetPositions, houseOfDhasaRasiLord, houseOf7thLord);
  const pToH = getPlanetToHouseMap(planetPositions);
  let direction = -1;
  if (pToH.get(SATURN) === antardhasaSeedRasi || ODD_SIGNS.includes(antardhasaSeedRasi)) {
    direction = 1;
  }
  if (pToH.get(KETU) === antardhasaSeedRasi) {
    direction *= -1;
  }
  return Array.from({ length: 12 }, (_, i) =>
    ((antardhasaSeedRasi + direction * i) % 12 + 12) % 12
  );
}

export type NarayanaPyRow = [number, number, string, number] | [number, string, number];

/** 1:1 port of Python narayana._narayana_dhasa_calculation (shared by lagnamsaka & padhanadhamsa). */
export function narayanaDhasaCalculationPy(
  planetPositions: PlanetPosition[],
  dhasaSeedSign: number,
  dob: DateLike,
  tob: TimeLike,
  place: Place,
  years = 1,
  months = 1,
  sixtyHours = 1,
  includeAntardhasa = true,
  varshaNarayana = false,
): NarayanaPyRow[] {
  const pToH = getPlanetToHouseMap(planetPositions);
  const dhasaFactor = varshaNarayana ? YEAR_DURATION / 360 : YEAR_DURATION;
  let dhasaProgression = NARAYANA_DHASA_NORMAL_PROGRESSION[dhasaSeedSign]!;
  if (pToH.get(KETU) === dhasaSeedSign) {
    dhasaProgression = NARAYANA_DHASA_KETU_EXCEPTION_PROGRESSION[dhasaSeedSign]!;
  } else if (pToH.get(SATURN) === dhasaSeedSign) {
    dhasaProgression = NARAYANA_DHASA_SATURN_EXCEPTION_PROGRESSION[dhasaSeedSign]!;
  }

  const dhasaPeriods: NarayanaPyRow[] = [];
  const jdAtDob = dobTobToJd(dob, tob);
  let dhasaStartJd = nextSolarDate(jdAtDob, place, years, months, sixtyHours);

  for (const dhasaLord of dhasaProgression) {
    let dhasaDuration = getNarayanaDashaDuration(planetPositions, dhasaLord, varshaNarayana);
    const bhukthis = narayanaAntardhasaPy(planetPositions, dhasaLord);
    if (includeAntardhasa) {
      dhasaDuration /= 12;
      for (const bhukthiLord of bhukthis) {
        dhasaPeriods.push([dhasaLord, bhukthiLord, pyFormatJd(dhasaStartJd), dhasaDuration]);
        dhasaStartJd += dhasaDuration * dhasaFactor;
      }
    } else {
      dhasaPeriods.push([dhasaLord, pyFormatJd(dhasaStartJd), dhasaDuration]);
      dhasaStartJd += dhasaDuration * dhasaFactor;
    }
  }

  // Second cycle (mirrors Python narayana.py lines 81-106 verbatim)
  let totalDhasaDuration = dhasaPeriods.reduce((acc, row) => acc + (row[row.length - 1] as number), 0);
  for (let c = 0; c < dhasaProgression.length; c++) {
    const dhasaLord = dhasaProgression[c]!;
    const prevRow = dhasaPeriods[c]!;
    let dhasaDuration = 12 - (prevRow[prevRow.length - 1] as number);
    totalDhasaDuration += dhasaDuration;
    if (dhasaDuration <= 0) continue;
    const bhukthis = narayanaAntardhasaPy(planetPositions, dhasaLord);
    if (includeAntardhasa) {
      dhasaDuration /= 12;
      for (const bhukthiLord of bhukthis) {
        dhasaPeriods.push([dhasaLord, bhukthiLord, pyFormatJd(dhasaStartJd), dhasaDuration]);
        dhasaStartJd += dhasaDuration * dhasaFactor;
      }
    } else {
      dhasaPeriods.push([dhasaLord, pyFormatJd(dhasaStartJd), dhasaDuration]);
      dhasaStartJd += dhasaDuration * dhasaFactor;
    }
    if (varshaNarayana) {
      if (totalDhasaDuration >= HUMAN_LIFE_SPAN_NARAYANA * 3) break;
    } else {
      if (totalDhasaDuration >= HUMAN_LIFE_SPAN_NARAYANA) break;
    }
  }
  return dhasaPeriods;
}

// @parity: py=narayana_dhasa_for_rasi_chart
export function narayanaDhasaForRasiChartPy(
  dob: DateLike,
  tob: TimeLike,
  place: Place,
  years = 1,
  months = 1,
  sixtyHours = 1,
  includeAntardhasa = true,
): NarayanaPyRow[] {
  const jdAtDob = dobTobToJd(dob, tob);
  const planetPositions = getDivisionalPositionsWithAsc(jdAtDob, place, 1);
  const ascHouse = planetPositions[0]!.rasi;
  const seventhHouse = (ascHouse + 6) % 12;
  const dhasaSeedSign = getStrongerRasi(planetPositions, ascHouse, seventhHouse);
  return narayanaDhasaCalculationPy(
    planetPositions, dhasaSeedSign, dob, tob, place,
    years, months, sixtyHours, includeAntardhasa, false,
  );
}

// @parity: py=narayana_dhasa_for_divisional_chart
export function narayanaDhasaForDivisionalChartPy(
  dob: DateLike,
  tob: TimeLike,
  place: Place,
  years = 1,
  months = 1,
  sixtyHours = 1,
  divisionalChartFactor = 1,
  includeAntardhasa = true,
): NarayanaPyRow[] {
  if (divisionalChartFactor === 1) {
    return narayanaDhasaForRasiChartPy(dob, tob, place, years, months, sixtyHours, includeAntardhasa);
  }
  const jdAtDob = dobTobToJd(dob, tob);
  const rasiPositions = getDivisionalPositionsWithAsc(jdAtDob, place, 1);
  const ascHouse = rasiPositions[0]!.rasi;
  const seedHouse = (ascHouse + divisionalChartFactor - 1) % 12;
  const lordOfSeedHouse = getHouseOwnerFromPlanetPositions(rasiPositions, seedHouse, true);

  const vargaPositions = getDivisionalPositionsWithAsc(jdAtDob, place, divisionalChartFactor);
  const pToHVarga = getPlanetToHouseMap(vargaPositions);
  const lordSign = pToHVarga.get(lordOfSeedHouse) ?? 0;
  const seventhHouse = (lordSign + 6) % 12;
  const dhasaSeedSign = getStrongerRasi(vargaPositions, lordSign, seventhHouse);
  return narayanaDhasaCalculationPy(
    vargaPositions, dhasaSeedSign, dob, tob, place,
    years, months, sixtyHours, includeAntardhasa, false,
  );
}

// @parity: py=varsha_narayana_dhasa_bhukthi
export function varshaNarayanaDhasaBhukthiPy(
  dob: DateLike,
  tob: TimeLike,
  place: Place,
  years = 1,
  months = 1,
  sixtyHours = 1,
  divisionalChartFactor = 1,
  includeAntardhasa = true,
): NarayanaPyRow[] {
  const jdAtDob = dobTobToJd(dob, tob);
  const jdAtYears = nextSolarDate(jdAtDob, place, years);
  const rasiPositions = getDivisionalPositionsWithAsc(jdAtYears, place, 1);
  const vargaPositions = getDivisionalPositionsWithAsc(jdAtYears, place, divisionalChartFactor);
  const pToHVarga = getPlanetToHouseMap(vargaPositions);
  const natalLagna = rasiPositions[0]!.rasi;
  const annualHouse = (((natalLagna + (years - 1) + divisionalChartFactor - 1) % 12) + 12) % 12;
  const annualHouseOwner = getHouseOwnerFromPlanetPositions(vargaPositions, annualHouse, true);
  const dhasaSeedSign = pToHVarga.get(annualHouseOwner) ?? 0;
  return narayanaDhasaCalculationPy(
    vargaPositions, dhasaSeedSign, dob, tob, place,
    years, months, sixtyHours, includeAntardhasa, true,
  );
}
