/**
 * Chakra Dasha System
 * Ported from PyJHora chakra.py
 * 
 * Fixed 10-year duration cycles
 * Seed based on time of birth (dawn/day/dusk/night)
 */

import { RASI_NAMES_EN, SIDEREAL_YEAR } from '../../constants';
import { PlanetPosition } from '../../horoscope/charts';
import { getHouseOwnerFromPlanetPositions } from '../../horoscope/house';
import { nextSolarDate } from '../../panchanga/drik';
import { sunrise, sunset } from '../../ephemeris/swe-adapter';
import type { Place } from '../../types';
import { julianDayToGregorian, type DateLike, type TimeLike } from '../../utils/julian';
import { dobTobToJd, getDivisionalPositionsWithAsc, pyFormatJd, pyRound } from '../parity-helpers';

// ============================================================================
// TYPES
// ============================================================================

export interface ChakraDashaPeriod {
  rasi: number;
  rasiName: string;
  startJd: number;
  startDate: string;
  durationYears: number;
}

export interface ChakraBhuktiPeriod {
  dashaRasi: number;
  bhuktiRasi: number;
  bhuktiRasiName: string;
  startJd: number;
  startDate: string;
  durationYears: number;
}

export interface ChakraResult {
  mahadashas: ChakraDashaPeriod[];
  bhuktis?: ChakraBhuktiPeriod[];
}

// ============================================================================
// CONSTANTS
// ============================================================================

const YEAR_DURATION = SIDEREAL_YEAR;
const DHASA_DURATION = 10; // Fixed 10 years per sign

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

function getPlanetPositionsArray(jd: number, place: Place, divisionalChartFactor: number): PlanetPosition[] {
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

/**
 * Determine dasha seed based on time of birth relative to dawn/day/dusk/night.
 * Ports Python chakra._dhasa_seed().
 *
 * - Dawn/Dusk: seed = (lagnaHouse + 1) % 12
 * - Day: seed = lagnaLordHouse
 * - Night: seed = lagnaHouse
 */
function getDhasaSeed(
  jd: number,
  place: Place,
  lagnaHouse: number,
  lagnaLordHouse: number
): number {
  const previousDaySunsetTime = sunset(jd - 1, place).localTime;
  const todaySunsetTime = sunset(jd, place).localTime;
  const todaySunriseTime = sunrise(jd, place).localTime;
  const tomorrowSunriseTime = 24.0 + sunrise(jd + 1, place).localTime;

  const birthTime = ((jd + 0.5) - Math.floor(jd + 0.5)) * 24;

  const nf1 = Math.abs(todaySunriseTime - previousDaySunsetTime) / 6.0;
  const nf2 = Math.abs(tomorrowSunriseTime - todaySunsetTime) / 6.0;

  const dawnStart = todaySunriseTime - nf1;
  const dawnEnd = todaySunriseTime + nf1;
  const dayStart = dawnEnd;
  const dayEnd = todaySunsetTime - nf1;
  const duskStart = dayEnd;
  const duskEnd = todaySunsetTime + nf2;
  const ydayNightStart = -(previousDaySunsetTime + nf1);
  const ydayNightEnd = todaySunriseTime - nf1;
  const tonightStart = todaySunsetTime + nf2;
  const tonightEnd = tomorrowSunriseTime - nf2;

  if (birthTime > dawnStart && birthTime < dawnEnd) {
    // Dawn
    return (lagnaHouse + 1) % 12;
  } else if (birthTime > duskStart && birthTime < duskEnd) {
    // Dusk
    return (lagnaHouse + 1) % 12;
  } else if (birthTime > dayStart && birthTime < dayEnd) {
    // Day
    return lagnaLordHouse;
  } else if (birthTime > ydayNightStart && birthTime < ydayNightEnd) {
    // Yesterday night
    return lagnaHouse;
  } else if (birthTime > tonightStart && birthTime < tonightEnd) {
    // Tonight
    return lagnaHouse;
  }

  // Fallback: use lagna house
  return lagnaHouse;
}

// ============================================================================
// MAIN FUNCTION
// ============================================================================

/**
 * Get Chakra Dasha periods
 * Fixed 10-year duration per sign
 *
 * @param jd - Julian day number at birth
 * @param place - Birth place
 * @param options.divisionalChartFactor - Divisional chart factor (default 1)
 * @param options.includeBhuktis - Whether to include sub-periods (default true)
 * @param options.years - Solar return years (default 1, no advancement)
 * @param options.months - Solar return months (default 1, no advancement)
 * @param options.sixtyHours - Solar return 60-hour count (default 1, no advancement)
 */
// @parity: py=get_dhasa_antardhasa
export function getChakraDashaBhukti(
  jd: number,
  place: Place,
  options: {
    divisionalChartFactor?: number;
    includeBhuktis?: boolean;
    years?: number;
    months?: number;
    sixtyHours?: number;
  } = {}
): ChakraResult {
  const {
    divisionalChartFactor = 1,
    includeBhuktis = true,
    years = 1,
    months = 1,
    sixtyHours: _sixtyHours = 1
  } = options;

  // Advance JD by solar date (Python: drik.next_solar_date)
  // NOTE: Python chakra.py passes sixty_hours=months (not sixty_hours), matching its source:
  //   jd_years = drik.next_solar_date(jd_at_dob, place, years=years, months=months, sixty_hours=months)
  const jdYears = nextSolarDate(jd, place, years, months, months);

  const planetPositions = getPlanetPositionsArray(jdYears, place, divisionalChartFactor);

  // Get lagna house (real ascendant at index 0) and lagna lord's house
  const lagnaHouse = planetPositions.find(p => p.planet === -1)?.rasi ?? planetPositions[0]?.rasi ?? 0;
  const lagnaLord = getHouseOwnerFromPlanetPositions(planetPositions, lagnaHouse, false);
  const lagnaLordHouse = planetPositions.find(p => p.planet === lagnaLord)?.rasi ?? 0;

  const dhasaSeed = getDhasaSeed(jdYears, place, lagnaHouse, lagnaLordHouse);

  // Build progression from seed
  const dhasaLords = Array.from({ length: 12 }, (_, h) => (dhasaSeed + h) % 12);

  const mahadashas: ChakraDashaPeriod[] = [];
  const bhuktis: ChakraBhuktiPeriod[] = [];
  let startJd = jdYears;
  
  for (const dhasaLord of dhasaLords) {
    const rasiName = RASI_NAMES_EN[dhasaLord] ?? `Rasi ${dhasaLord}`;
    
    mahadashas.push({
      rasi: dhasaLord,
      rasiName,
      startJd,
      startDate: formatJdAsDate(startJd),
      durationYears: DHASA_DURATION
    });
    
    if (includeBhuktis) {
      const bhuktiDuration = DHASA_DURATION / 12;
      let bhuktiStartJd = startJd;
      
      for (let h = 0; h < 12; h++) {
        const bhuktiLord = (dhasaLord + h) % 12;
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
    
    startJd += DHASA_DURATION * YEAR_DURATION;
  }
  
  return includeBhuktis ? { mahadashas, bhuktis } : { mahadashas };
}

// ============================================================================
// PYTHON 1:1 PARITY ADAPTER FOR chakra
// ============================================================================

// @parity: py=get_dhasa_antardhasa
export function chakraGetDhasaAntardhasaPy(
  dob: DateLike,
  tob: TimeLike,
  place: Place,
  divisionalChartFactor = 1,
  years = 1,
  months = 1,
  _sixtyHours = 1,
  includeAntardhasa = false,
): Array<[number, number, string, number] | [number, string, number]> {
  const jdAtDob = dobTobToJd(dob, tob);
  // Matches Python chakra.py line 69: sixty_hours=months
  const jdYears = nextSolarDate(jdAtDob, place, years, months, months);
  const pp = getDivisionalPositionsWithAsc(jdYears, place, divisionalChartFactor);
  const lagnaHouse = pp[0]!.rasi;
  const lagnaLord = getHouseOwnerFromPlanetPositions(pp, lagnaHouse, false);
  const lagnaLordHouse = pp.find(p => p.planet === lagnaLord)?.rasi ?? 0;
  const dhasaSeed = getDhasaSeed(jdYears, place, lagnaHouse, lagnaLordHouse);

  const dhasaInfo: Array<[number, number, string, number] | [number, string, number]> = [];
  let startJd = jdYears;
  const bhukthiDuration = DHASA_DURATION / 12.0;
  for (let h = 0; h < 12; h++) {
    const dhasaLord = (dhasaSeed + h) % 12;
    if (includeAntardhasa) {
      for (let b = 0; b < 12; b++) {
        const bhukthiLord = (dhasaLord + b) % 12;
        dhasaInfo.push([dhasaLord, bhukthiLord, pyFormatJd(startJd), pyRound(bhukthiDuration, 2)]);
        startJd += bhukthiDuration * YEAR_DURATION;
      }
    } else {
      dhasaInfo.push([dhasaLord, pyFormatJd(startJd), pyRound(DHASA_DURATION, 2)]);
      startJd += DHASA_DURATION * YEAR_DURATION;
    }
  }
  return dhasaInfo;
}
