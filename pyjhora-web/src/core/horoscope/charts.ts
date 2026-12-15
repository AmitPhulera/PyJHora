/**
 * Divisional Chart (Varga) Calculations
 * Dispatcher for calculating various divisional charts.
 * Also includes pure-calculation utility functions for chart analysis.
 */

import {
    calculateCyclicVarga,
    calculateD10_Dasamsa_Parashara,
    calculateD12_Dwadasamsa_Parashara,
    calculateD16_Shodasamsa_Parashara,
    calculateD20_Vimsamsa_Parashara,
    calculateD24_Chaturvimsamsa_Parashara,
    calculateD27_Bhamsa_Parashara,
    calculateD2_Hora_Parashara,
    calculateD2_Hora_ParivrittiEvenReverse,
    calculateD2_Hora_Raman,
    calculateD2_Hora_ParivrittiCyclic,
    calculateD2_Hora_Somanatha,
    calculateD30_Trimsamsa_Parashara,
    calculateD3_Drekkana_Parashara,
    calculateD3_Drekkana_ParivrittiCyclic,
    calculateD3_Drekkana_Somanatha,
    calculateD3_Drekkana_Jagannatha,
    calculateD3_Drekkana_ParivrittiEvenReverse,
    calculateD40_Khavedamsa_Parashara,
    calculateD45_Akshavedamsa_Parashara,
    calculateD4_Chaturthamsa_Parashara,
    calculateD4_ParivrittiCyclic,
    calculateD4_ParivrittiEvenReverse,
    calculateD4_Somanatha,
    calculateD60_Shashtiamsa_Parashara,
    calculateD7_Saptamsa_Parashara,
    calculateD7_ParivrittiCyclic,
    calculateD7_ParivrittiEvenReverse,
    calculateD7_Somanatha,
    calculateD9_Navamsa_Parashara,
    calculateD9_Navamsa_ParivrittiCyclic,
    calculateD9_Navamsa_Kalachakra,
    calculateD9_Navamsa_ParivrittiEvenReverse,
    calculateD9_Navamsa_Somanatha,
    calculateD10_ParivrittiCyclic,
    calculateD10_ParivrittiEvenReverse,
    calculateD10_Somanatha,
    calculateD12_ParivrittiEvenReverse,
    calculateD12_Somanatha,
    calculateD7_Saptamsa_ParasharaEvenBackward,
    calculateD7_Saptamsa_ParasharaReverseEnd7th,
    calculateD10_Dasamsa_ParasharaEvenBackward,
    calculateD10_Dasamsa_ParasharaEvenReverse,
    calculateD12_Dwadasamsa_ParasharaEvenReverse,
    calculateD5_Panchamsa_Parashara,
    calculateD6_Shashthamsa_Parashara,
    calculateD8_Ashtamsa_Parashara,
    calculateD11_Rudramsa_Parashara,
    calculateD11_Rudramsa_BVRaman,
    calculateParivrittiEvenReverse,
    calculateParivrittiAlternate,
    dasavargaFromLong
} from './varga-utils';

import {
  SUN, MOON, MARS, MERCURY, JUPITER, VENUS, SATURN, RAHU, KETU,
  NATURAL_BENEFICS, NATURAL_MALEFICS,
  PP_COUNT_UPTO_KETU,
  COMBUSTION_RANGE_OF_PLANETS_FROM_SUN,
  COMBUSTION_RANGE_OF_PLANETS_FROM_SUN_WHILE_RETROGRADE,
  PLANETS_RETROGRADE_LIMITS_FROM_SUN,
  PLANET_RETROGRESSION_CALCULATION_METHOD,
  MARANA_KARAKA_STHANA_OF_PLANETS,
  PUSHKARA_NAVAMSA,
  PUSHKARA_BHAGAS,
  HOUSE_OWNERS,
  ASCENDANT_SYMBOL,
  VIMSOTTARI_ADHIPATI_LIST,
  PAACHAKAADI_SAMBHANDHA,
  LATTA_STARS_OF_PLANETS,
  ODD_SIGNS,
  EVEN_SIGNS,
  MOVABLE_SIGNS,
  FIXED_SIGNS,
  DUAL_SIGNS,
  FIRE_SIGNS,
  EARTH_SIGNS,
  AIR_SIGNS,
  WATER_SIGNS,
  HOUSE_STRENGTHS_OF_PLANETS,
  STRENGTH_OWN_SIGN,
  STRENGTH_FRIEND,
  MOOLA_TRIKONA_OF_PLANETS,
  DIVISION_CHART_FACTORS,
  DHASAVARGA_AMSA_VIMSOPAKA,
  SHADVARGA_AMSA_VIMSOPAKA,
  SAPTHAVARGA_AMSA_VIMSOPAKA,
  SHODHASA_VARGA_AMSA_VIMSOPAKA,
  DHASAVARGA_AMSA_VAISESHIKAMSA,
  SHADVARGA_AMSA_VAISESHIKAMSA,
  SAPTHAVARGA_AMSA_VAISESHIKAMSA,
  SHODHASA_VARGA_AMSA_VAISESHIKAMSA,
  VIMSAMSA_VARGA_AMSA_FACTORS,
} from '../constants';

import { PRASNA_KP_249_DICT } from '../kp-data';

import { JhoraDate, JhoraTime, Place } from '../types';
import { julianDayNumber, asJhoraTime, type DateLike, type TimeLike } from '../utils/julian';
import { inverseLagrange } from '../utils/interpolation';
import { countRasis } from '../utils/angle';
import { ascendantAsync, setAyanamsaMode } from '../ephemeris/swe-adapter';
import amsaRulersEn from '../data/amsa-rulers-en.json';
import {
  horaLagnaAsync, horaLagnaMixedChart,
  dasavargaFromLong as drikDasavargaFromLong,
  ascendant as drikAscendant, planetaryPositions as drikPlanetaryPositions,
  getPlanetLongitude as drikGetPlanetLongitude,
  bhaavaMadhyaNew as drikBhaavaMadhyaNew,
  planetsSpeedInfo as drikPlanetsSpeedInfo,
  kaalaLongitudeAsync, mrityuLongitudeAsync, arthaPraharakaLongitudeAsync,
  yamaGhantakaLongitudeAsync, gulikaLongitudeAsync, maandiLongitudeAsync,
  solarUpagrahaLongitudes as drikSolarUpagrahaLongitudes
} from '../panchanga/drik';

import { nakshatraPada, cyclicCountOfStarsWithAbhijit, tithiUsingPlanetSpeed } from '../panchanga/drik';

import { kendras, getRelativeHouseOfPlanet, getCompoundRelationshipsOfPlanets } from './house';

export interface PlanetPosition {
  planet: number;
  rasi: number;
  longitude: number; // In degrees (0-30 within sign)
}

/** Python-style planet position tuple: [planet_id_or_'L', [rasi, longitude]] */
export type PyPlanetPositionTuple = [number | string, [number, number]];
/** Either TS object positions or Python-style tuple positions. */
export type PlanetPositionsLike = PlanetPosition[] | PyPlanetPositionTuple[];

/** True if positions are in Python tuple format [[id, [rasi, long]], ...]. */
const isPyPositionTuples = (positions: PlanetPositionsLike): positions is PyPlanetPositionTuple[] =>
  Array.isArray(positions) && positions.length > 0 && Array.isArray(positions[0]);

/**
 * Normalize positions to PlanetPosition[] objects.
 * Accepts Python-style tuples ('L' or -1 for Lagna) for parity with Python APIs.
 */
export function asPlanetPositions(positions: PlanetPositionsLike): PlanetPosition[] {
  if (!isPyPositionTuples(positions)) return positions;
  return positions.map(([id, [rasi, longitude]]) => ({
    planet: id === 'L' ? -1 : Number(id),
    rasi,
    longitude,
  }));
}

/** Convert PlanetPosition[] back to Python tuple format (-1 -> 'L'). */
const toPyPositionTuples = (positions: PlanetPosition[]): PyPlanetPositionTuple[] =>
  positions.map(p => [p.planet === -1 ? 'L' : p.planet, [p.rasi, p.longitude]]);

/**
 * Calculate the longitude within the varga sign
 * Formula: (Total Longitude * D) % 30
 * @param totalLongitude - Absolute longitude (0-360)
 * @param divisionFactor - D-Chart factor (e.g. 9 for Navamsa)
 * @returns Longitude in degrees (0-30)
 */
export const getLongitudeInVarga = (totalLongitude: number, divisionFactor: number): number => {
  return (totalLongitude * divisionFactor) % 30;
};

/**
 * Calculate the varga sign for a given longitude, factor, and chart method.
 * Python: Each chart has chart_method parameter (1=Parashara default, 2-6 vary by chart).
 */
const getVargaSignForMethod = (totalLongitude: number, divisionFactor: number, chartMethod: number): number => {
  switch (divisionFactor) {
    case 2: // Hora (Python default is chart_method=2 = Traditional Parasara)
      switch (chartMethod) {
        case 1: return calculateD2_Hora_ParivrittiEvenReverse(totalLongitude);
        case 2: return calculateD2_Hora_Parashara(totalLongitude); // Traditional (Leo/Cancer only)
        case 3: return calculateD2_Hora_Raman(totalLongitude);
        case 4: return calculateD2_Hora_ParivrittiCyclic(totalLongitude);
        case 6: return calculateD2_Hora_Somanatha(totalLongitude);
        default: return calculateD2_Hora_Parashara(totalLongitude); // Default = Traditional
      }
    case 3: // Drekkana
      switch (chartMethod) {
        case 1: return calculateD3_Drekkana_Parashara(totalLongitude);
        case 2: return calculateD3_Drekkana_ParivrittiCyclic(totalLongitude);
        case 3: return calculateD3_Drekkana_Somanatha(totalLongitude);
        case 4: return calculateD3_Drekkana_Jagannatha(totalLongitude);
        case 5: return calculateD3_Drekkana_ParivrittiEvenReverse(totalLongitude);
        default: return calculateD3_Drekkana_Parashara(totalLongitude);
      }
    case 4: // Chaturthamsa
      switch (chartMethod) {
        case 1: return calculateD4_Chaturthamsa_Parashara(totalLongitude);
        case 2: return calculateD4_ParivrittiCyclic(totalLongitude);
        case 3: return calculateD4_ParivrittiEvenReverse(totalLongitude);
        case 4: return calculateD4_Somanatha(totalLongitude);
        default: return calculateD4_Chaturthamsa_Parashara(totalLongitude);
      }
    case 7: // Saptamsa
      switch (chartMethod) {
        case 1: return calculateD7_Saptamsa_Parashara(totalLongitude);
        case 2: return calculateD7_Saptamsa_ParasharaEvenBackward(totalLongitude);
        case 3: return calculateD7_Saptamsa_ParasharaReverseEnd7th(totalLongitude);
        case 4: return calculateD7_ParivrittiCyclic(totalLongitude);
        case 5: return calculateD7_ParivrittiEvenReverse(totalLongitude);
        case 6: return calculateD7_Somanatha(totalLongitude);
        default: return calculateD7_Saptamsa_Parashara(totalLongitude);
      }
    case 9: // Navamsa
      switch (chartMethod) {
        case 1: return calculateD9_Navamsa_Parashara(totalLongitude);
        case 2: return calculateD9_Navamsa_ParivrittiEvenReverse(totalLongitude); // UKM
        case 3: return calculateD9_Navamsa_Kalachakra(totalLongitude);
        case 5: return calculateD9_Navamsa_ParivrittiCyclic(totalLongitude);
        case 6: return calculateD9_Navamsa_Somanatha(totalLongitude);
        default: return calculateD9_Navamsa_Parashara(totalLongitude);
      }
    case 10: // Dasamsa
      switch (chartMethod) {
        case 1: return calculateD10_Dasamsa_Parashara(totalLongitude);
        case 2: return calculateD10_Dasamsa_ParasharaEvenBackward(totalLongitude);
        case 3: return calculateD10_Dasamsa_ParasharaEvenReverse(totalLongitude);
        case 4: return calculateD10_ParivrittiCyclic(totalLongitude);
        case 5: return calculateD10_ParivrittiEvenReverse(totalLongitude);
        case 6: return calculateD10_Somanatha(totalLongitude);
        default: return calculateD10_Dasamsa_Parashara(totalLongitude);
      }
    case 12: // Dwadasamsa
      switch (chartMethod) {
        case 1: return calculateD12_Dwadasamsa_Parashara(totalLongitude);
        case 2: return calculateD12_Dwadasamsa_ParasharaEvenReverse(totalLongitude);
        case 3: return calculateCyclicVarga(totalLongitude, 12);
        case 4: return calculateD12_ParivrittiEvenReverse(totalLongitude);
        case 5: return calculateD12_Somanatha(totalLongitude);
        default: return calculateD12_Dwadasamsa_Parashara(totalLongitude);
      }
    case 5: // Panchamsa
      switch (chartMethod) {
        case 1: return calculateD5_Panchamsa_Parashara(totalLongitude);
        case 2: return calculateCyclicVarga(totalLongitude, 5);
        case 3: return calculateParivrittiEvenReverse(totalLongitude, 5);
        case 4: return calculateParivrittiAlternate(totalLongitude, 5);
        default: return calculateD5_Panchamsa_Parashara(totalLongitude);
      }
    case 6: // Shashthamsa
      switch (chartMethod) {
        case 1: return calculateD6_Shashthamsa_Parashara(totalLongitude);
        case 2: return calculateCyclicVarga(totalLongitude, 6);
        case 3: return calculateParivrittiEvenReverse(totalLongitude, 6);
        case 4: return calculateParivrittiAlternate(totalLongitude, 6);
        default: return calculateD6_Shashthamsa_Parashara(totalLongitude);
      }
    case 8: // Ashtamsa
      switch (chartMethod) {
        case 1: return calculateD8_Ashtamsa_Parashara(totalLongitude);
        case 2: return calculateCyclicVarga(totalLongitude, 8);
        case 3: return calculateParivrittiEvenReverse(totalLongitude, 8);
        case 4: return calculateParivrittiAlternate(totalLongitude, 8);
        default: return calculateD8_Ashtamsa_Parashara(totalLongitude);
      }
    case 11: // Rudramsa
      switch (chartMethod) {
        case 1: return calculateD11_Rudramsa_Parashara(totalLongitude);
        case 2: return calculateD11_Rudramsa_BVRaman(totalLongitude);
        case 3: return calculateCyclicVarga(totalLongitude, 11);
        case 4: return calculateParivrittiEvenReverse(totalLongitude, 11);
        case 5: return calculateParivrittiAlternate(totalLongitude, 11);
        default: return calculateD11_Rudramsa_Parashara(totalLongitude);
      }
    case 16: return calculateD16_Shodasamsa_Parashara(totalLongitude);
    case 20: return calculateD20_Vimsamsa_Parashara(totalLongitude);
    case 24: {
      if (chartMethod === 1) return calculateD24_Chaturvimsamsa_Parashara(totalLongitude);
      const sign = Math.floor(((totalLongitude % 360) + 360) % 360 / 30);
      const lonInSign = (((totalLongitude % 360) + 360) % 360) % 30;
      const l = Math.floor(lonInSign / (30.0 / 24));
      const dLong = (lonInSign * 24) % 30;
      const evenDirn = chartMethod === 2 ? -1 : 1;
      const oddBase = 4;
      const evenBase = chartMethod === 3 ? 4 : 3;
      const isEven = EVEN_SIGNS.includes(sign);
      const r = isEven
        ? (((evenBase + evenDirn * l) % 12) + 12) % 12
        : (oddBase + l) % 12;
      return r;
    }
    case 27: return calculateD27_Bhamsa_Parashara(totalLongitude);
    case 30: return calculateD30_Trimsamsa_Parashara(totalLongitude);
    case 40: return calculateD40_Khavedamsa_Parashara(totalLongitude);
    case 45: return calculateD45_Akshavedamsa_Parashara(totalLongitude);
    case 60: return calculateD60_Shashtiamsa_Parashara(totalLongitude);
    case 81: // Nava Navamsa (m=1=Cyclic default, m=4=Kalachakra handled in getDivisionalChart)
      switch (chartMethod) {
        case 1: return calculateCyclicVarga(totalLongitude, 81);
        case 2: return calculateParivrittiEvenReverse(totalLongitude, 81);
        case 3: return calculateParivrittiAlternate(totalLongitude, 81);
        default: return calculateCyclicVarga(totalLongitude, 81);
      }
    case 108: // Ashtotharamsa (m=1=composite handled in getDivisionalChart)
      switch (chartMethod) {
        case 2: return calculateCyclicVarga(totalLongitude, 108);
        case 3: return calculateParivrittiEvenReverse(totalLongitude, 108);
        case 4: return calculateParivrittiAlternate(totalLongitude, 108);
        default: return calculateCyclicVarga(totalLongitude, 108);
      }
    case 144: // Dwadas Dwadasamsa (m=1=composite handled in getDivisionalChart)
      switch (chartMethod) {
        case 2: return calculateCyclicVarga(totalLongitude, 144);
        case 3: return calculateParivrittiEvenReverse(totalLongitude, 144);
        case 4: return calculateParivrittiAlternate(totalLongitude, 144);
        default: return calculateCyclicVarga(totalLongitude, 144);
      }
    default:
      // For charts without specific Parashara methods, try generic parivritti
      if (chartMethod > 1) {
        switch (chartMethod) {
          case 2: return calculateCyclicVarga(totalLongitude, divisionFactor);
          case 3: return calculateParivrittiEvenReverse(totalLongitude, divisionFactor);
          case 4: return calculateParivrittiAlternate(totalLongitude, divisionFactor);
        }
      }
      return calculateCyclicVarga(totalLongitude, divisionFactor);
  }
};

/**
 * Get planetary positions for a specific divisional chart
 * @param d1Positions - Positions in Rasi chart (D1)
 * @param divisionFactor - Chart to calculate (e.g. 9)
 * @param chartMethod - Chart calculation method (1=Parashara default, higher=variants)
 * @returns Array of transformed positions
 */
// @parity: py=divisional_positions_from_rasi_positions
export function getDivisionalChart(
  d1Positions: PlanetPosition[], divisionFactor: number, chartMethod?: number
): PlanetPosition[];
export function getDivisionalChart(
  d1Positions: PyPlanetPositionTuple[], divisionFactor: number, chartMethod?: number
): PyPlanetPositionTuple[];
export function getDivisionalChart(
  d1PositionsLike: PlanetPositionsLike,
  divisionFactor: number,
  chartMethod: number = 1
): PlanetPosition[] | PyPlanetPositionTuple[] {
  // Round-trip Python tuple shape for parity with Python APIs.
  if (isPyPositionTuples(d1PositionsLike)) {
    return toPyPositionTuples(
      divisionalChartCore(asPlanetPositions(d1PositionsLike), divisionFactor, chartMethod)
    );
  }
  return divisionalChartCore(d1PositionsLike, divisionFactor, chartMethod);
}

// Default chartMethod=1 matches Python divisional_chart(chart_method=1);
// for D2 this is Parivritti Even Reverse, NOT traditional Parasara.
const divisionalChartCore = (
  d1Positions: PlanetPosition[],
  divisionFactor: number,
  chartMethod: number
): PlanetPosition[] => {
  // Composite charts (apply two vargas sequentially)
  if (divisionFactor === 81 && chartMethod === 4) {
    // D-81 m=4: Kalachakra Nava Navamsa (D-9 Kalachakra applied twice)
    return getMixedDivisionalChart(d1Positions, 9, 3, 9, 3);
  }
  if (divisionFactor === 108 && (chartMethod <= 1)) {
    // D-108 Parashara: D-9 (Parashara) then D-12 (Parashara)
    return getMixedDivisionalChart(d1Positions, 9, 1, 12, 1);
  }
  if (divisionFactor === 144 && (chartMethod <= 1)) {
    // D-144 Parashara: D-12 (Parashara) then D-12 (Parashara)
    return getMixedDivisionalChart(d1Positions, 12, 1, 12, 1);
  }

  return d1Positions.map(pos => {
    const totalLongitude = pos.rasi * 30 + pos.longitude;

    if (divisionFactor === 1) {
      const d1Result = dasavargaFromLong(totalLongitude, 1);
      return { planet: pos.planet, rasi: d1Result.rasi, longitude: d1Result.longitude };
    }

    const vargaSign = getVargaSignForMethod(totalLongitude, divisionFactor, chartMethod);

    // Calculate new longitude in the varga
    const vargaLong = getLongitudeInVarga(totalLongitude, divisionFactor);

    return {
      planet: pos.planet,
      rasi: vargaSign,
      longitude: vargaLong
    };
  });
};

/**
 * Get composite (mixed) divisional chart by applying two varga transformations sequentially.
 * Used for D-108 (D9 then D12) and D-144 (D12 then D12).
 */
// @parity: py=mixed_chart_from_rasi_positions
export function getMixedDivisionalChart(
  d1Positions: PlanetPosition[],
  vargaFactor1: number, chartMethod1?: number,
  vargaFactor2?: number, chartMethod2?: number
): PlanetPosition[];
export function getMixedDivisionalChart(
  d1Positions: PyPlanetPositionTuple[],
  vargaFactor1: number, chartMethod1?: number,
  vargaFactor2?: number, chartMethod2?: number
): PyPlanetPositionTuple[];
export function getMixedDivisionalChart(
  d1Positions: PlanetPositionsLike,
  vargaFactor1: number,
  chartMethod1: number = 1,
  vargaFactor2: number = 1,
  chartMethod2: number = 1
): PlanetPosition[] | PyPlanetPositionTuple[] {
  // getDivisionalChart round-trips Python tuple shape, so this composes either shape.
  const pp1 = getDivisionalChart(d1Positions as PlanetPosition[], vargaFactor1, chartMethod1);
  return getDivisionalChart(pp1, vargaFactor2, chartMethod2);
}

/**
 * Get positions for Ascendant and Planets for a specific chart
 * Assumes d1Positions includes Ascendant (usually as special ID or separate)
 * Standardizing input to include everything.
 */
export const calculateDivisionalChart = (
  jd: number, // Not used directly if we have D1 positions, but kept for signature compatibility with future
  d1Positions: PlanetPosition[],
  divisionFactor: number
): PlanetPosition[] => {
  return getDivisionalChart(d1Positions, divisionFactor);
};

// ============================================================================
// HOUSE-PLANET LIST CONVERSION
// ============================================================================

/**
 * Convert planet positions to a house-planet list.
 * Returns an array of 12 strings, one per house (rasi 0-11).
 * Each string contains planet identifiers separated by '/'.
 * Lagna (planet=-1) is represented as 'L'.
 *
 * Python: utils.get_house_planet_list_from_planet_positions(planet_positions)
 *
 * @param positions - Array of PlanetPosition
 * @returns Array of 12 strings, e.g. ['0', '1/5', '', 'L/3', ...]
 */
export const getHousePlanetListFromPositions = (positions: PlanetPosition[]): string[] => {
  const hToP: string[] = Array(12).fill('');
  for (const pos of positions) {
    const label = pos.planet === -1 ? ASCENDANT_SYMBOL : String(pos.planet);
    hToP[pos.rasi] += label + '/';
  }
  return hToP.map(x => x.endsWith('/') ? x.slice(0, -1) : x);
};

/**
 * Convert a house-planet list to a planet-house dict.
 * Given a chart as 12 strings (house-planet list), returns a map
 * from planet identifier to rasi index.
 *
 * @param chart - Array of 12 strings from getHousePlanetListFromPositions
 * @returns Map from planet string to rasi index
 */
export const getPlanetHouseDict = (chart: string[]): Record<string, number> => {
  const result: Record<string, number> = {};
  for (let h = 0; h < 12; h++) {
    if (chart[h] === '') continue;
    const planets = chart[h].split('/');
    for (const p of planets) {
      result[p.trim()] = h;
    }
  }
  return result;
};

// ============================================================================
// RETROGRADE DETECTION
// ============================================================================

/**
 * Determine planets in retrograde using the old (house-based) method.
 * This is used when PLANET_RETROGRESSION_CALCULATION_METHOD === 1.
 *
 * Python: _planets_in_retrograde_old(planet_positions)
 *
 * @param positions - Planet positions array (index 0=Lagna, 1=Sun, 2=Moon, 3-7=Mars..Saturn, 8=Rahu, 9=Ketu)
 * @returns Array of planet indices that are retrograde
 */
const _planetsInRetrogradeOld = (positions: PlanetPosition[]): number[] => {
  const retrogradePlanets: number[] = [];
  const sunPos = positions.find(p => p.planet === SUN);
  if (!sunPos) return retrogradePlanets;

  const sunHouse = sunPos.rasi;
  const sunLong = sunPos.rasi * 30 + sunPos.longitude;

  // Only check Mars(2) through Saturn(6), excluding Lagna, Sun, Moon, Rahu, Ketu
  for (const pos of positions) {
    const p = pos.planet;
    if (p < MARS || p > SATURN) continue;

    const planetHouse = pos.rasi;
    const planetLong = pos.rasi * 30 + pos.longitude;

    if (p === MARS) {
      // Mars retrograde if in 6th-8th house from Sun
      const relHouse = getRelativeHouseOfPlanet(sunHouse, planetHouse);
      if (relHouse >= 6 && relHouse <= 8) {
        retrogradePlanets.push(p);
      }
    } else if (p === MERCURY) {
      // Mercury retrograde if within 20 degrees of Sun
      if (planetLong > sunLong - 20 && planetLong < sunLong + 20) {
        retrogradePlanets.push(p);
      }
    } else if (p === JUPITER) {
      // Jupiter retrograde if in 5th-9th house from Sun
      const relHouse = getRelativeHouseOfPlanet(sunHouse, planetHouse);
      if (relHouse >= 5 && relHouse <= 9) {
        retrogradePlanets.push(p);
      }
    } else if (p === VENUS) {
      // Venus retrograde if within 30 degrees of Sun
      if (planetLong > sunLong - 30 && planetLong < sunLong + 30) {
        retrogradePlanets.push(p);
      }
    } else if (p === SATURN) {
      // Saturn retrograde if in 4th-10th house from Sun
      const relHouse = getRelativeHouseOfPlanet(sunHouse, planetHouse);
      if (relHouse >= 4 && relHouse <= 10) {
        retrogradePlanets.push(p);
      }
    }
  }
  return retrogradePlanets;
};

/**
 * Determine planets in retrograde using the degree-based (wiki) method.
 * This is used when PLANET_RETROGRESSION_CALCULATION_METHOD === 2.
 *
 * Python: planets_in_retrograde (method 2 branch)
 *
 * @param positions - Planet positions array
 * @returns Array of planet indices that are retrograde
 */
const _planetsInRetrogradeNew = (positions: PlanetPosition[]): number[] => {
  const retrogradePlanets: number[] = [];
  const sunPos = positions.find(p => p.planet === SUN);
  if (!sunPos) return retrogradePlanets;

  const sunLong = sunPos.rasi * 30 + sunPos.longitude;

  for (const pos of positions) {
    const p = pos.planet;
    if (p < MARS || p > SATURN) continue;

    const planetLong = pos.rasi * 30 + pos.longitude;
    const limits = PLANETS_RETROGRADE_LIMITS_FROM_SUN[p];
    if (!limits) continue;

    let pLongFromSun1 = (sunLong + 360 + limits[0]) % 360;
    let pLongFromSun2 = (sunLong + 360 + limits[1]) % 360;
    if (pLongFromSun2 < pLongFromSun1) {
      pLongFromSun2 += 360;
    }
    if (planetLong > pLongFromSun1 && planetLong < pLongFromSun2) {
      retrogradePlanets.push(p);
    }
  }
  return retrogradePlanets;
};

/**
 * Get the list of planets that are in retrograde based on planet positions.
 * Uses the calculation method set in PLANET_RETROGRESSION_CALCULATION_METHOD.
 *
 * NOTE: For accurate results, use drik.planetsInRetrograde(jd, place) if available.
 * This function uses position-based estimation only.
 *
 * Python: planets_in_retrograde(planet_positions)
 *
 * @param positions - Planet positions from divisional chart (must include Sun)
 * @param method - Override calculation method (1=old house-based, 2=degree-based). Defaults to constant.
 * @returns Array of planet indices (2-6) that are estimated to be retrograde
 */
// @parity: py=planets_in_retrograde
export const planetsInRetrograde = (
  positionsLike: PlanetPositionsLike,
  method: number = PLANET_RETROGRESSION_CALCULATION_METHOD
): number[] => {
  const positions = asPlanetPositions(positionsLike);
  if (method === 1) {
    return _planetsInRetrogradeOld(positions);
  }
  return _planetsInRetrogradeNew(positions);
};

// ============================================================================
// COMBUSTION DETECTION
// ============================================================================

/**
 * Get the list of planets that are in combustion based on planet positions.
 * A planet is combust when it is within certain degrees of the Sun.
 * The combustion range differs for direct and retrograde planets.
 *
 * Python: planets_in_combustion(planet_positions, use_absolute_longitude=True)
 *
 * @param positions - Planet positions from divisional chart
 * @param useAbsoluteLongitude - If true, use absolute longitude (rasi*30+long). If false, use rasi longitude only.
 * @returns Array of planet indices that are combust
 */
// @parity: py=planets_in_combustion
export const planetsInCombustion = (
  positionsLike: PlanetPositionsLike,
  useAbsoluteLongitude: boolean = true
): number[] => {
  const positions = asPlanetPositions(positionsLike);
  const retrogradePlanets = planetsInRetrograde(positions);
  const sunPos = positions.find(p => p.planet === SUN);
  if (!sunPos) return [];

  const sunLong = useAbsoluteLongitude
    ? sunPos.rasi * 30 + sunPos.longitude
    : sunPos.longitude;

  const combustionPlanets: number[] = [];

  // Check Moon(1) through Saturn(6), skipping Sun(0), Rahu(7), Ketu(8)
  for (const pos of positions) {
    const p = pos.planet;
    if (p < MOON || p > SATURN) continue;

    const pLong = useAbsoluteLongitude
      ? pos.rasi * 30 + pos.longitude
      : pos.longitude;

    // Index into combustion arrays: Moon=0, Mars=1, Mercury=2, Jupiter=3, Venus=4, Saturn=5
    // Python uses p-2 index (where p is planet 2-7 for Mars-Saturn, but starts from Moon at p=1)
    // Actually Python iterates planet_positions[2:8] which is Moon(1)..Saturn(6) with index p-2
    // So Moon(1) -> index 1-1=0 (wait, Python does p-2 for combustion_range index)
    // Let me re-read: for p,(h,h_long) in planet_positions[2:8] means positions index 2..7
    // In Python positions: index 0=L, 1=Sun, 2=Moon, 3=Mars, 4=Mercury, 5=Jupiter, 6=Venus, 7=Saturn
    // So the planets are Moon(1),Mars(2),Mercury(3),Jupiter(4),Venus(5),Saturn(6)
    // combustion_range[p-2] where p=1 => index -1?  No...
    // Wait: Python planet id p for Moon=1, p-2=-1? That can't be right.
    // Let me re-check: the slice [2:8] gives indices 2,3,4,5,6,7
    // At index 2: p=1(Moon), index 3: p=2(Mars), ..., index 7: p=6(Saturn)
    // combustion_range[p-2] => Moon: 1-2=-1 (would be last element = Saturn's 15??) No...
    // Actually looking more carefully at the Python: planet_positions[2:8] gives 6 entries
    // These are [1,(h,l)], [2,(h,l)], [3,(h,l)], [4,(h,l)], [5,(h,l)], [6,(h,l)]
    // So p goes 1,2,3,4,5,6
    // combustion_range_of_planets_from_sun = [12,17,14,10,11,15] #moon,mars,mercury,jupiter,venus,saturn
    // p-2: for Moon(1) => -1 which in Python wraps to last index (15=Saturn). That seems like a bug.
    // But actually the comment says order is moon,mars,merc,jup,venus,saturn
    // So index 0=Moon, 1=Mars, 2=Mercury, 3=Jupiter, 4=Venus, 5=Saturn
    // For Moon p=1, p-2=-1 wraps to 5=15(Saturn range). But the Moon range should be 12.
    // Wait, let me re-check... Hmm, this is a potential bug in Python but the function note says
    // "Exclude Lagna, Sun, Rahu and Ketu" - so it checks Moon through Saturn.
    // With Python negative indexing, combustion_range[-1] = 15 (Saturn's range for Moon).
    // But looking at the constant comment: [12,17,14,10,11,15] = Moon,Mars,Merc,Jup,Venus,Saturn
    // So p-1 would be the correct index for Moon=1: p-1=0=12. Let me recheck.
    // Actually wait, Python code says: for p,(h,h_long) in planet_positions[2:8]
    // And combustion_range[p-2] where:
    //   Moon: p=1, p-2=-1 => 15 (this is wrong if intent was 12)
    // Hmm, but maybe the intent was planet_positions[3:8] for Mars..Saturn?
    // Actually re-reading: "planet_positions[2:8]: # Exclude Lagna, Sun, Rahu and Ketu"
    // But index 2 is Moon... So Moon IS included. The indexing p-2 for Moon gives -1.
    // In Python, list[-1] gives the last element = 15 (Saturn). Moon's combustion should be 12 (index 0).
    // This looks like a genuine off-by-one that uses Saturn's range (15) for Moon combustion.
    // We'll match Python's behavior exactly.
    const combustionIndex = p - 2;
    const combustionRange = retrogradePlanets.includes(p)
      ? COMBUSTION_RANGE_OF_PLANETS_FROM_SUN_WHILE_RETROGRADE
      : COMBUSTION_RANGE_OF_PLANETS_FROM_SUN;

    // Match Python negative indexing: combustion_range[p-2]
    const idx = combustionIndex < 0
      ? combustionRange.length + combustionIndex
      : combustionIndex;

    if (idx >= 0 && idx < combustionRange.length) {
      const range = combustionRange[idx];
      if (pLong >= sunLong - range && pLong <= sunLong + range) {
        combustionPlanets.push(p);
      }
    }
  }
  return combustionPlanets;
};

// ============================================================================
// BENEFICS AND MALEFICS CLASSIFICATION
// ============================================================================

/**
 * Classify planets as benefics and malefics based on chart positions and tithi.
 *
 * Rules (PVR Narasimha Rao method, method=2):
 * - Jupiter and Venus are always natural benefics.
 * - Sun, Mars, Rahu, Ketu are always natural malefics.
 * - Waxing Moon (tithi <= 15, Sukla paksha) is benefic; waning Moon is malefic.
 * - Mercury is benefic if alone or with more benefics; malefic if with more malefics.
 *   If equal count, the planet closest to Mercury in longitude decides.
 *
 * Rules (BV Raman method, method=1):
 * - Moon benefic if tithi 8-15 (bright half), malefic if tithi 23-30 (dark half)
 *
 * Python: benefics_and_malefics(jd, place, ...)
 * NOTE: This version takes tithi and positions as parameters instead of jd/place
 * to avoid Swiss Ephemeris dependency.
 *
 * @param positions - Planet positions from divisional chart
 * @param tithi - Tithi number (1-30). Sukla paksha: 1-15, Krishna paksha: 16-30.
 * @param method - 1=BV Raman, 2=PVR Narasimha Rao (default)
 * @param excludeRahuKetu - If true, exclude Rahu/Ketu from malefics list
 * @returns Tuple [benefics, malefics] where each is a sorted array of planet indices
 */
export const beneficsAndMalefics = (
  positions: PlanetPosition[],
  tithi: number,
  method: number = 2,
  excludeRahuKetu: boolean = false
): [number[], number[]] => {
  const beneficsList = [...NATURAL_BENEFICS];
  const maleficsList = excludeRahuKetu
    ? NATURAL_MALEFICS.filter(p => p !== RAHU && p !== KETU)
    : [...NATURAL_MALEFICS];

  // Classify Moon
  if (method === 2) {
    if (tithi > 15) {
      maleficsList.push(MOON);
    } else {
      beneficsList.push(MOON);
    }
  } else {
    if (tithi >= 8 && tithi <= 15) beneficsList.push(MOON);
    if (tithi >= 23 && tithi <= 30) maleficsList.push(MOON);
  }

  // Classify Mercury based on association
  const mercuryPos = positions.find(p => p.planet === MERCURY);
  if (mercuryPos) {
    const mercuryHouse = mercuryPos.rasi;

    // Count benefics and malefics in Mercury's house (Mars = Mercury's house in Python,
    // the variable name is misleading - it checks planets in Mercury's house)
    const marsMalefics = maleficsList.filter(p => {
      const pPos = positions.find(pos => pos.planet === p);
      return pPos && pPos.rasi === mercuryHouse;
    });
    const marsBenefics = beneficsList.filter(p => {
      const pPos = positions.find(pos => pos.planet === p);
      return pPos && pPos.rasi === mercuryHouse;
    });

    if (marsBenefics.length === 0 && marsMalefics.length === 0) {
      // Mercury alone -> benefic
      beneficsList.push(MERCURY);
    } else if (marsBenefics.length > marsMalefics.length) {
      beneficsList.push(MERCURY);
    } else if (marsMalefics.length > marsBenefics.length) {
      maleficsList.push(MERCURY);
    } else {
      // Equal count: closest planet to Mercury in longitude decides
      const planetsInMercuryHouse = positions.filter(
        pos => pos.rasi === mercuryHouse && pos.planet !== MERCURY && pos.planet !== -1
      );
      if (planetsInMercuryHouse.length > 0) {
        const closest = planetsInMercuryHouse.reduce((prev, curr) =>
          Math.abs(curr.longitude - mercuryPos.longitude) < Math.abs(prev.longitude - mercuryPos.longitude)
            ? curr
            : prev
        );
        if (beneficsList.includes(closest.planet)) {
          beneficsList.push(MERCURY);
        } else {
          maleficsList.push(MERCURY);
        }
      } else {
        // No other planets => benefic
        beneficsList.push(MERCURY);
      }
    }
  }

  // Deduplicate and sort
  const uniqueBenefics = [...new Set(beneficsList)].sort((a, b) => a - b);
  const uniqueMalefics = [...new Set(maleficsList)].sort((a, b) => a - b);
  return [uniqueBenefics, uniqueMalefics];
};

/**
 * Get list of benefic planets.
 * Convenience wrapper around beneficsAndMalefics.
 *
 * @param positions - Planet positions
 * @param tithi - Tithi number (1-30)
 * @param method - Classification method (1 or 2)
 * @param excludeRahuKetu - Whether to exclude Rahu/Ketu
 * @returns Sorted array of benefic planet indices
 */
export const getBenefics = (
  positions: PlanetPosition[],
  tithi: number,
  method: number = 2,
  excludeRahuKetu: boolean = false
): number[] => {
  return beneficsAndMalefics(positions, tithi, method, excludeRahuKetu)[0];
};

/**
 * Get list of malefic planets.
 * Convenience wrapper around beneficsAndMalefics.
 *
 * @param positions - Planet positions
 * @param tithi - Tithi number (1-30)
 * @param method - Classification method (1 or 2)
 * @param excludeRahuKetu - Whether to exclude Rahu/Ketu
 * @returns Sorted array of malefic planet indices
 */
export const getMalefics = (
  positions: PlanetPosition[],
  tithi: number,
  method: number = 2,
  excludeRahuKetu: boolean = false
): number[] => {
  return beneficsAndMalefics(positions, tithi, method, excludeRahuKetu)[1];
};

/**
 * Benefics and malefics computed from JD/place (Python-style API).
 * Computes the tithi and the divisional chart internally.
 *
 * Python: benefics_and_malefics(jd, place, ayanamsa_mode, divisional_chart_factor, method, exclude_rahu_ketu)
 */
// @parity: py=benefics_and_malefics
export const beneficsAndMaleficsFromJd = (
  jd: number, place: Place,
  _ayanamsaMode?: string,
  divisionalChartFactor: number = 1,
  method: number = 2,
  excludeRahuKetu: boolean = false
): [number[], number[]] => {
  const tithi = tithiUsingPlanetSpeed(jd, place)[0]!;
  const positions = getDivisionalChart(buildD1PositionsFromJd(jd, place), divisionalChartFactor);
  return beneficsAndMalefics(positions, tithi, method, excludeRahuKetu);
};

/**
 * Benefics computed from JD/place (Python-style API).
 * Python: benefics(jd, place, divisional_chart_factor, method, ayanamsa_mode, exclude_rahu_ketu)
 */
// @parity: py=benefics
export const getBeneficsFromJd = (
  jd: number, place: Place,
  divisionalChartFactor: number = 1,
  method: number = 2,
  _ayanamsaMode?: string,
  excludeRahuKetu: boolean = false
): number[] => {
  return beneficsAndMaleficsFromJd(jd, place, _ayanamsaMode, divisionalChartFactor, method, excludeRahuKetu)[0];
};

/**
 * Malefics computed from JD/place (Python-style API).
 * Python: malefics(jd, place, divisional_chart_factor, method, ayanamsa_mode, exclude_rahu_ketu)
 */
// @parity: py=malefics
export const getMaleficsFromJd = (
  jd: number, place: Place,
  divisionalChartFactor: number = 1,
  method: number = 2,
  _ayanamsaMode?: string,
  excludeRahuKetu: boolean = false
): number[] => {
  return beneficsAndMaleficsFromJd(jd, place, _ayanamsaMode, divisionalChartFactor, method, excludeRahuKetu)[1];
};

// ============================================================================
// MARANA KARAKA STHANA
// ============================================================================

/**
 * Get planets that are in their Marana Karaka Sthana (death-inflicting positions).
 * A planet is in MKS when it occupies a specific house relative to the ascendant:
 * Sun/12th, Moon/8th, Mars/7th, Mercury/7th, Jupiter/3rd, Venus/6th,
 * Saturn/1st, Rahu/9th, Ketu/4th.
 *
 * Python: get_planets_in_marana_karaka_sthana(planet_positions, consider_ketu_4th_house=True)
 *
 * @param positions - Planet positions (must include Lagna as planet=-1)
 * @param considerKetu4thHouse - If true, include Ketu; if false, check up to Rahu only.
 * @returns Array of [planet, house_number] pairs for planets in MKS
 */
// @parity: py=get_planets_in_marana_karaka_sthana
export const getPlanetsInMaranaKarakaSthana = (
  positionsLike: PlanetPositionsLike,
  considerKetu4thHouse: boolean = true
): [number, number][] => {
  const positions = asPlanetPositions(positionsLike);
  const mksResults: [number, number][] = [];
  const lagnaPos = positions.find(p => p.planet === -1);
  if (!lagnaPos) return mksResults;

  const ascHouse = lagnaPos.rasi;
  const maxPlanet = considerKetu4thHouse ? KETU : RAHU - 1;

  for (const pos of positions) {
    const p = pos.planet;
    if (p < SUN || p > maxPlanet) continue;

    const planetHouse = getRelativeHouseOfPlanet(ascHouse, pos.rasi);
    if (planetHouse === MARANA_KARAKA_STHANA_OF_PLANETS[p]) {
      mksResults.push([p, planetHouse]);
    }
  }
  return mksResults;
};

// ============================================================================
// PUSHKARA NAVAMSA AND BHAGA
// ============================================================================

/**
 * Find planets in Pushkara Navamsa and Pushkara Bhaga positions.
 * Pushkara Navamsa: specific navamsa ranges within each sign considered auspicious.
 * Pushkara Bhaga: specific degree points within each sign considered auspicious.
 *
 * Python: planets_in_pushkara_navamsa_bhaga(planet_positions)
 *
 * @param positions - Planet positions (should include Sun through Ketu, Lagna excluded from results)
 * @returns Tuple [pushkaraNavamsaPlanets, pushkaraBhagaPlanets]
 */
// @parity: py=planets_in_pushkara_navamsa_bhaga
export const planetsInPushkaraNavamsaBhaga = (
  positionsLike: PlanetPositionsLike
): [number[], number[]] => {
  const positions = asPlanetPositions(positionsLike);
  const pna: number[] = [];
  const pb: number[] = [];

  // Process planets only (skip Lagna at planet=-1)
  // Python slices [1:PP_COUNT_UPTO_KETU] which is Sun(index 1) through Ketu(index 9)
  const planetPositions = positions.filter(p => p.planet >= SUN && p.planet <= KETU);

  for (const pos of planetPositions) {
    const sign = pos.rasi;
    const long = pos.longitude;
    const pushNavStart = PUSHKARA_NAVAMSA[sign];
    const navamsaSpan = 30 / 9; // 3.333... degrees

    // Check two pushkara navamsa ranges per sign
    if ((long >= pushNavStart && long < pushNavStart + navamsaSpan) ||
        (long >= pushNavStart + 60 / 9 && long < pushNavStart + 10)) {
      pna.push(pos.planet);
    }

    // Check pushkara bhaga (1-degree range ending at the pushkara bhaga degree)
    const pushBhaga = PUSHKARA_BHAGAS[sign];
    if (long >= pushBhaga - 1 && long < pushBhaga) {
      pb.push(pos.planet);
    }
  }

  return [pna, pb];
};

// ============================================================================
// 64TH NAVAMSA AND 22ND DREKKANA
// ============================================================================

/**
 * Calculate the 64th navamsa for each planet/lagna from navamsa positions.
 * The 64th navamsa is the 4th sign from the navamsa position (i.e., (rasi+3) % 12),
 * along with its lord.
 *
 * Python: get_64th_navamsa(navamsa_planet_positions)
 *
 * @param navamsaPositions - Planet positions in the D-9 (Navamsa) chart
 * @returns Map from planet id to [64th_navamsa_rasi, lord_of_that_rasi]
 */
// @parity: py=get_64th_navamsa
export const get64thNavamsa = (
  navamsaPositionsLike: PlanetPositionsLike
): Record<number, [number, number]> => {
  const navamsaPositions = asPlanetPositions(navamsaPositionsLike);
  // Lagna is keyed 'L' to match Python's dict keys.
  const result: Record<number | string, [number, number]> = {};
  for (const pos of navamsaPositions) {
    const navamsa64 = (pos.rasi + 3) % 12;
    const lord = HOUSE_OWNERS[navamsa64];
    result[pos.planet === -1 ? 'L' : pos.planet] = [navamsa64, lord];
  }
  return result as Record<number, [number, number]>;
};

/**
 * Calculate the 22nd drekkana for each planet/lagna from drekkana positions.
 * The 22nd drekkana is the 8th sign from the drekkana position (i.e., (rasi+7) % 12),
 * along with its lord.
 *
 * Python: get_22nd_drekkana(drekkana_planet_positions)
 *
 * @param drekkanaPositions - Planet positions in the D-3 (Drekkana) chart
 * @returns Map from planet id to [22nd_drekkana_rasi, lord_of_that_rasi]
 */
// @parity: py=get_22nd_drekkana
export const get22ndDrekkana = (
  drekkanaPositionsLike: PlanetPositionsLike
): Record<number, [number, number]> => {
  const drekkanaPositions = asPlanetPositions(drekkanaPositionsLike);
  // Lagna is keyed 'L' to match Python's dict keys.
  const result: Record<number | string, [number, number]> = {};
  for (const pos of drekkanaPositions) {
    const drekkana22 = (pos.rasi + 7) % 12;
    const lord = HOUSE_OWNERS[drekkana22];
    result[pos.planet === -1 ? 'L' : pos.planet] = [drekkana22, lord];
  }
  return result as Record<number, [number, number]>;
};

// ============================================================================
// PLANET ORDERING & HOUSE ASSIGNMENT
// ============================================================================

/**
 * Order planets starting from the kendra houses of a given rasi.
 * Planets within the same house are sorted by longitude (descending, most advanced first).
 *
 * Python: order_planets_from_kendras_of_raasi(planet_positions, raasi, include_lagna)
 *
 * @param positions - Planet positions array
 * @param raasi - Base rasi to calculate kendras from (defaults to Lagna rasi)
 * @param includeLagna - Whether to include Lagna in the result
 * @returns Array of planet indices ordered from kendras
 */
// @parity: py=order_planets_from_kendras_of_raasi
export const orderPlanetsFromKendrasOfRaasi = (
  positionsLike: PlanetPositionsLike,
  raasi?: number,
  includeLagna: boolean = false
): number[] => {
  const positions = asPlanetPositions(positionsLike);
  const baseHouse = raasi ?? (positions.find(p => p.planet === -1)?.rasi ?? 0);

  // Get kendra offsets (1st, 4th, 7th, 10th) plus 2nd, 5th, 8th, 11th, 3rd, 6th, 9th, 12th
  // kendras() returns arrays for each house; use first 3 groups (kendra, panapara, apoklima)
  const ks = kendras().slice(0, 3).flat();

  // Build house->planets map
  const hToP: Record<number, PlanetPosition[]> = {};
  for (const pos of positions) {
    if (!includeLagna && pos.planet === -1) continue;
    const h = pos.rasi;
    if (!hToP[h]) hToP[h] = [];
    hToP[h].push(pos);
  }

  const result: number[] = [];
  for (const offset of ks) {
    const house = (baseHouse + offset - 1) % 12;
    const planetsInHouse = hToP[house];
    if (!planetsInHouse || planetsInHouse.length === 0) continue;

    // Sort by longitude descending (most advanced first)
    const sorted = [...planetsInHouse].sort((a, b) => b.longitude - a.longitude);
    for (const p of sorted) {
      result.push(p.planet);
    }
  }
  return result;
};

/**
 * Assign planets to bhava (house) divisions based on their longitudes within house cusps.
 *
 * Python: _assign_planets_to_houses(planet_positions, bhava_houses, bhava_madhya_method)
 *
 * @param positions - Planet positions
 * @param bhavaHouses - Array of 12 bhava cusp triples [start, mid, end] in degrees (0-360)
 * @param bhavaMadhyaMethod - Bhava rasi assignment method:
 *   1 or 5: Rasi based on bhava cusp mid-point (or equal rasi)
 *   2: Rasi based on bhava start
 *   3 or 4+: Sripati/KP/Western (rasi based on bhava start, degrees modded)
 * @returns Array of 12 bhava objects: { rasi, cusps: [start, mid, end], planets: number[] }
 */
export const assignPlanetsToHouses = (
  positions: PlanetPosition[],
  bhavaHouses: [number, number, number][],
  bhavaMadhyaMethod: number = 1
): Array<{ rasi: number; cusps: [number, number, number]; planets: number[] }> => {
  const result: Array<{ rasi: number; cusps: [number, number, number]; planets: number[] }> = [];

  for (const [bhavaStart, bhavaMid, bhavaEnd] of bhavaHouses) {
    const planetsInHouse: number[] = [];
    let effectiveEnd = bhavaEnd;
    if (effectiveEnd < bhavaStart) effectiveEnd += 360;

    for (const pos of positions) {
      const pLong = pos.rasi * 30 + pos.longitude;
      if ((pLong >= bhavaStart && pLong < effectiveEnd) ||
          (pLong + 360 >= bhavaStart && pLong + 360 < effectiveEnd)) {
        planetsInHouse.push(pos.planet);
      }
    }

    let rasi: number;
    if (bhavaMadhyaMethod === 1 || bhavaMadhyaMethod === 5) {
      rasi = Math.floor(bhavaMid / 30);
    } else if (bhavaMadhyaMethod === 2) {
      rasi = Math.floor(bhavaStart / 30);
    } else {
      // Sripati / KP / Western
      rasi = Math.floor(bhavaStart / 30);
    }

    const cusps: [number, number, number] =
      bhavaMadhyaMethod >= 3
        ? [bhavaStart % 360, bhavaMid % 360, bhavaEnd % 360]
        : [bhavaStart, bhavaMid, bhavaEnd];

    result.push({ rasi, cusps, planets: planetsInHouse });
  }

  return result;
};

// ============================================================================
// KP (KRISHNAMURTI PADDHATI) LORDS
// ============================================================================

/**
 * Get KP details for a planet longitude from the 249 sub-lord table.
 * Python: utils.get_KP_details_from_planet_longitude
 *
 * @param planetLongitude - Absolute longitude (0-360)
 * @returns Map of { kpNo: [rasi, nakshatra, startDeg, endDeg, signLord, starLord, subLord] }
 */
const getKPDetailsFromPlanetLongitude = (
  planetLongitude: number
): Record<number, [number, number, number, number, number, number, number]> => {
  const result: Record<number, [number, number, number, number, number, number, number]> = {};
  for (const [kpNoStr, details] of Object.entries(PRASNA_KP_249_DICT)) {
    const [r, n, sd, ed, rl, sl, ssl] = details;
    if (planetLongitude >= r * 30 + sd && planetLongitude <= r * 30 + ed) {
      result[Number(kpNoStr)] = [r, n, sd, ed, rl, sl, ssl];
    }
  }
  return result;
};

/**
 * Get KP lords for a single planet from its rasi and longitude.
 * Returns [kpNo, starLord, subLord, subSubLord1..4].
 * Python: charts._get_KP_lords_from_planet_longitude
 */
const getKPLordsFromPlanetLongitude = (
  planet: number,
  rasi: number,
  rasiLongitude: number
): Record<number, number[]> => {
  const lords = VIMSOTTARI_ADHIPATI_LIST;
  const lordFractions = [7 / 120, 20 / 120, 6 / 120, 10 / 120, 7 / 120, 18 / 120, 16 / 120, 19 / 120, 17 / 120];
  const nextLord = (lord: number, dirn: number = 1): number =>
    lords[(lords.indexOf(lord) + dirn + lords.length) % lords.length];

  const pLong = rasi * 30 + rasiLongitude;
  const kpDetails = getKPDetailsFromPlanetLongitude(pLong);
  const entries = Object.entries(kpDetails);
  if (entries.length === 0) return {};

  const [kpNoStr, details] = entries[0];
  const kpNo = Number(kpNoStr);
  let [, , sd, ed, , starLord, starSubLord] = details;

  const kpInfo: Record<number, number[]> = {};
  kpInfo[planet] = [kpNo, starLord, starSubLord];

  let subLord = starSubLord;
  for (let i = 0; i < 4; i++) {
    let subSubLord = subLord;
    let count = 1;
    const durn = ed - sd;
    while (true) {
      ed = sd + lordFractions[subSubLord] * durn;
      if ((rasiLongitude > sd && rasiLongitude < ed) || count > 9) break;
      subSubLord = nextLord(subSubLord);
      count++;
      sd = ed;
    }
    kpInfo[planet].push(subSubLord);
    subLord = subSubLord;
  }

  return kpInfo;
};

/**
 * Get KP lords for all planets from their positions.
 * Python: charts.get_KP_lords_from_planet_positions
 *
 * @param positions - Planet positions array
 * @returns Map of planet -> [kpNo, starLord, subLord, subSub1, subSub2, subSub3, subSub4]
 */
// @parity: py=get_KP_lords_from_planet_positions
export const getKPLordsFromPlanetPositions = (
  positionsLike: PlanetPositionsLike
): Record<number, number[]> => {
  const positions = asPlanetPositions(positionsLike);
  // Lagna is keyed 'L' to match Python's dict keys.
  const kpInfo: Record<number | string, number[]> = {};
  for (const pos of positions) {
    const planetKP = getKPLordsFromPlanetLongitude(pos.planet, pos.rasi, pos.longitude);
    const lords = planetKP[pos.planet];
    if (lords !== undefined) {
      kpInfo[pos.planet === -1 ? 'L' : pos.planet] = lords;
    }
  }
  return kpInfo as Record<number, number[]>;
};

// ============================================================================
// PACHAKADI SAMBHANDHA
// ============================================================================

/**
 * Get pachakadi sambhandha (pachaka/bodhaka/karaka/vedhaka) relationships.
 * Python: charts.get_pachakadi_sambhandha
 *
 * @param positions - Planet positions array (must include Lagna at planet=-1)
 * @returns Map of planet -> [relationIndex, [relatedPlanet, houseOffset, relationType]]
 */
// @parity: py=get_pachakadi_sambhandha
export const getPachakadiSambhandha = (
  positionsLike: PlanetPositionsLike
): Record<number, [number, [number, number, string]]> => {
  const positions = asPlanetPositions(positionsLike);
  const posMap = new Map<number, number>();
  for (const pos of positions) {
    posMap.set(pos.planet, pos.rasi);
  }

  const result: Record<number, [number, [number, number, string]]> = {};

  for (const [planetStr, relations] of Object.entries(PAACHAKAADI_SAMBHANDHA)) {
    const planet = Number(planetStr);
    const planetRasi = posMap.get(planet);
    if (planetRasi === undefined) continue;

    for (let idx = 0; idx < relations.length; idx++) {
      const [relPlanet, houseOffset, relType] = relations[idx];
      const relPlanetRasi = posMap.get(relPlanet);
      if (relPlanetRasi === undefined) continue;

      if (relPlanetRasi === (planetRasi + houseOffset - 1) % 12) {
        result[planet] = [idx, [relPlanet, houseOffset, relType]];
      }
    }
  }

  return result;
};

// ============================================================================
// LATTA STARS
// ============================================================================

/**
 * Get latta (malefic) star for each planet based on its position.
 * Python: charts.lattha_stars_planets
 *
 * @param positions - Planet positions array (including Lagna at index 0)
 * @param includeAbhijit - Whether to use 28-star system (with Abhijit) or 27
 * @returns Array of [planetStar, lattaStar] tuples for each planet (Sun through Ketu)
 */
// @parity: py=lattha_stars_planets
export const latthaStarsPlanets = (
  positionsLike: PlanetPositionsLike,
  includeAbhijit: boolean = true
): [number, number][] => {
  const positions = asPlanetPositions(positionsLike);
  const starCount = includeAbhijit ? 28 : 27;
  const result: [number, number][] = [];

  // Process planets Sun(0) through Ketu(8), skipping Lagna(-1)
  for (let p = 0; p <= 8; p++) {
    const pos = positions.find(pp => pp.planet === p);
    if (!pos) continue;

    const pLong = pos.rasi * 30 + pos.longitude;
    const pStar = nakshatraPada(pLong)[0];
    const [count, direction] = LATTA_STARS_OF_PLANETS[p];
    const lattaStar = cyclicCountOfStarsWithAbhijit(pStar, count, direction, starCount);
    result.push([pStar, lattaStar]);
  }

  return result;
};

// ============================================================================
// SOLAR UPAGRAHA LONGITUDES
// ============================================================================

/**
 * Solar upagraha longitude calculation lambdas.
 * Python: drik.py lines 1595-1599
 */
const dhumaLongitude = (sunLong: number): number => (sunLong + 133 + 20.0 / 60) % 360;
const vyatipaataLongitude = (sunLong: number): number => (360.0 - dhumaLongitude(sunLong)) % 360;
const pariveshaLongitude = (sunLong: number): number => (vyatipaataLongitude(sunLong) + 180.0) % 360;
const indrachaapaLongitude = (sunLong: number): number => (360.0 - pariveshaLongitude(sunLong)) % 360;
const upaketuLongitude = (sunLong: number): number => (sunLong - 30.0 + 360) % 360;

const SOLAR_UPAGRAHA_LIST = ['dhuma', 'vyatipaata', 'parivesha', 'indrachaapa', 'upaketu'] as const;
type SolarUpagraha = typeof SOLAR_UPAGRAHA_LIST[number];

const SOLAR_UPAGRAHA_FUNCTIONS: Record<SolarUpagraha, (sunLong: number) => number> = {
  dhuma: dhumaLongitude,
  vyatipaata: vyatipaataLongitude,
  parivesha: pariveshaLongitude,
  indrachaapa: indrachaapaLongitude,
  upaketu: upaketuLongitude,
};

/**
 * Get longitudes of solar-based upagrahas from a solar longitude.
 * Python: drik.solar_upagraha_longitudes
 *
 * @param solarLongitude - Absolute longitude of the Sun (0-360)
 * @param upagraha - One of 'dhuma', 'vyatipaata', 'parivesha', 'indrachaapa', 'upaketu'
 * @param divisionalChartFactor - Division factor (1=D1, 9=Navamsa, etc.)
 * @returns { rasi, longitude } or null if invalid upagraha
 */
export const solarUpagrahaLongitudesFromSunLong = (
  solarLongitude: number,
  upagraha: string,
  divisionalChartFactor: number = 1
): { rasi: number; longitude: number } | null => {
  const name = upagraha.toLowerCase() as SolarUpagraha;
  const fn = SOLAR_UPAGRAHA_FUNCTIONS[name];
  if (!fn) return null;
  const long = fn(solarLongitude);
  return dasavargaFromLong(long, divisionalChartFactor);
};

/**
 * Get longitudes of solar-based upagrahas from planet positions.
 * Python: charts.solar_upagraha_longitudes
 *
 * @param positions - Planet positions (first element is Lagna, second is Sun)
 * @param upagraha - One of 'dhuma', 'vyatipaata', 'parivesha', 'indrachaapa', 'upaketu'
 * @param divisionalChartFactor - Division factor (1=D1, 9=Navamsa, etc.)
 * @returns { rasi, longitude } or null if invalid
 */
// @parity: py=solar_upagraha_longitudes
export const solarUpagrahaLongitudes = (
  positions: PlanetPosition[],
  upagraha: string,
  divisionalChartFactor: number = 1
): { rasi: number; longitude: number } | null => {
  const sunPos = positions.find(p => p.planet === SUN);
  if (!sunPos) return null;
  const solarLongitude = sunPos.rasi * 30 + sunPos.longitude;
  return solarUpagrahaLongitudesFromSunLong(solarLongitude, upagraha, divisionalChartFactor);
};

// ============================================================================
// SPECIAL PLANET LONGITUDES (Upagrahas + Solar Upagrahas)
// ============================================================================

/**
 * Special planet abbreviation list matching Python's sub_planet_list_1 and sub_planet_list_2.
 * Order: Kaala, Mrityu, Artha Praharaka, Yama Ghantaka, Gulika, Maandi,
 *        Dhuma, Vyatipaata, Parivesha, Indrachaapa, Upaketu
 */
const SPECIAL_PLANET_ABBREVS = ['Kl', 'Mr', 'Ap', 'Yg', 'Gk', 'Md', 'Dm', 'Vp', 'Pv', 'Ic', 'Uk'] as const;

/** Return type matching Python: [[abbreviation, [rasi, longitude]], ...] */
export type SpecialPlanetPosition = [string, [number, number]];

/**
 * Compute longitudes for special planets (upagrahas + solar upagrahas).
 * Python: charts.special_planet_longitudes(dob, tob, place, ...)
 *
 * Returns 11 special planet positions:
 *   sub_planet_list_1: Kl (Kaala), Mr (Mrityu), Ap (Artha Praharaka),
 *                      Yg (Yama Ghantaka), Gk (Gulika), Md (Maandi)
 *   sub_planet_list_2: Dm (Dhuma), Vp (Vyatipaata), Pv (Parivesha),
 *                      Ic (Indrachaapa), Uk (Upaketu)
 *
 * @param dob - Date of birth
 * @param tob - Time of birth
 * @param place - Place of birth
 * @param divisionalChartFactor - Division factor (1=D1, default)
 * @param chartMethod - Chart method (undefined or 0 for default)
 * @param baseRasi - Base rasi for custom divisional charts
 * @param countFromEndOfSign - Count from end of sign for custom charts
 * @returns Array of [abbreviation, [rasi, longitude]] tuples
 */
// @parity: py=special_planet_longitudes
export async function specialPlanetLongitudesAsync(
  dob: JhoraDate, tob: JhoraTime, place: Place,
  divisionalChartFactor: number = 1,
  chartMethod?: number,
  baseRasi?: number,
  countFromEndOfSign?: boolean
): Promise<SpecialPlanetPosition[]> {
  const jd = julianDayNumber(dob, tob);
  const tobTime = asJhoraTime(tob);
  const tobHours = tobTime.hour + tobTime.minute / 60 + tobTime.second / 3600;

  // sub_planet_list_1: time-based upagrahas (from drik async functions)
  const [kl, mr, ap, yg, gk, md] = await Promise.all([
    kaalaLongitudeAsync(jd, place, tobHours),
    mrityuLongitudeAsync(jd, place, tobHours),
    arthaPraharakaLongitudeAsync(jd, place, tobHours),
    yamaGhantakaLongitudeAsync(jd, place, tobHours),
    gulikaLongitudeAsync(jd, place, tobHours),
    maandiLongitudeAsync(jd, place, tobHours),
  ]);

  // sub_planet_list_2: solar upagrahas (from sun longitude in rasi chart)
  const d1Positions = buildD1PositionsFromJd(jd, place);
  const sunPos = d1Positions.find(p => p.planet === SUN);
  const sunLong = sunPos ? sunPos.rasi * 30 + sunPos.longitude : 0;

  const solarUpagrahaNames = ['dhuma', 'vyatipaata', 'parivesha', 'indrachaapa', 'upaketu'] as const;
  const solarResults: [number, number][] = solarUpagrahaNames.map(name => {
    const result = drikSolarUpagrahaLongitudes(sunLong, name);
    return result ? [result[0], result[1]] : [0, 0];
  });

  // Build the result list in Python order
  const splRasiPositions: SpecialPlanetPosition[] = [
    ['Kl', [kl[0], kl[1]]],
    ['Mr', [mr[0], mr[1]]],
    ['Ap', [ap[0], ap[1]]],
    ['Yg', [yg[0], yg[1]]],
    ['Gk', [gk[0], gk[1]]],
    ['Md', [md[0], md[1]]],
    ['Dm', solarResults[0]!],
    ['Vp', solarResults[1]!],
    ['Pv', solarResults[2]!],
    ['Ic', solarResults[3]!],
    ['Uk', solarResults[4]!],
  ];

  // If D1 chart, return as-is
  if (divisionalChartFactor === 1) return splRasiPositions;

  // Apply divisional chart transformation
  // Convert to PlanetPosition[] for getDivisionalChart, then convert back
  const asPlanetPositions: PlanetPosition[] = splRasiPositions.map((sp, idx) => ({
    planet: 100 + idx, // Use dummy planet IDs 100-110 for special planets
    rasi: sp[1][0],
    longitude: sp[1][1],
  }));

  let transformed: PlanetPosition[];
  if (baseRasi !== undefined && baseRasi !== null) {
    // Custom divisional chart with baseRasi
    transformed = customDivisionalChart(
      asPlanetPositions, divisionalChartFactor,
      chartMethod ?? 0, baseRasi, countFromEndOfSign ?? false
    );
  } else if (chartMethod !== undefined && chartMethod !== null && chartMethod > 0) {
    // Standard divisional chart with chart method
    transformed = getDivisionalChart(asPlanetPositions, divisionalChartFactor, chartMethod);
  } else {
    // Custom divisional chart (default cyclic)
    transformed = customDivisionalChart(
      asPlanetPositions, divisionalChartFactor,
      chartMethod ?? 0, baseRasi, countFromEndOfSign ?? false
    );
  }

  // Convert back to SpecialPlanetPosition format
  return transformed.map((pos, idx) => {
    const abbrev = SPECIAL_PLANET_ABBREVS[idx]!;
    return [abbrev, [pos.rasi, pos.longitude]] as SpecialPlanetPosition;
  });
}

/**
 * Compute special planet longitudes for a mixed (composite) divisional chart.
 * Python: charts.special_planet_longitudes_mixed_chart(dob, tob, place, ...)
 *
 * First computes D1 special planet positions, then applies two sequential
 * varga transformations.
 *
 * @param dob - Date of birth
 * @param tob - Time of birth
 * @param place - Place of birth
 * @param vargaFactor1 - First divisional factor
 * @param chartMethod1 - First chart method
 * @param vargaFactor2 - Second divisional factor
 * @param chartMethod2 - Second chart method
 * @returns Array of [abbreviation, [rasi, longitude]] tuples
 */
// @parity: py=special_planet_longitudes_mixed_chart
export async function specialPlanetLongitudesMixedChartAsync(
  dob: JhoraDate, tob: JhoraTime, place: Place,
  vargaFactor1: number = 1, chartMethod1: number = 1,
  vargaFactor2: number = 1, chartMethod2: number = 1
): Promise<SpecialPlanetPosition[]> {
  // Get D1 special planet positions first
  const splD1 = await specialPlanetLongitudesAsync(dob, tob, place);

  if (vargaFactor1 === 1 && vargaFactor2 === 1) return splD1;

  // Convert to PlanetPosition[] for divisional chart processing
  const asPlanetPositions: PlanetPosition[] = splD1.map((sp, idx) => ({
    planet: 100 + idx,
    rasi: sp[1][0],
    longitude: sp[1][1],
  }));

  // Apply first varga (if not D1)
  const pp1 = vargaFactor1 === 1
    ? asPlanetPositions
    : getDivisionalChart(asPlanetPositions, vargaFactor1, chartMethod1);

  // Apply second varga (if not D2... wait, Python uses varga_factor_2==2 check, which seems like a bug)
  // Python: pp2 = pp1 if varga_factor_2==2 else eval(...)
  // This is likely a typo in Python (should be ==1), but we match the Python behavior
  const pp2 = vargaFactor2 === 2
    ? pp1
    : getDivisionalChart(pp1, vargaFactor2, chartMethod2);

  // Convert back to SpecialPlanetPosition format
  return pp2.map((pos, idx) => {
    const abbrev = SPECIAL_PLANET_ABBREVS[idx]!;
    return [abbrev, [pos.rasi, pos.longitude]] as SpecialPlanetPosition;
  });
}

// ============================================================================
// SPECIAL LAGNA LONGITUDES (stub — matches Python stub)
// ============================================================================

/**
 * Compute special lagna longitudes.
 * Python: charts.special_lagna_longitudes(dob, tob, place, ...)
 *
 * NOTE: This function is a stub in Python (the body is commented out).
 * The comment says "For now let us comment this here as there is no longitude
 * for arudha lagna". We port it as a stub for API completeness.
 *
 * @param _dob - Date of birth (unused in stub)
 * @param _tob - Time of birth (unused in stub)
 * @param _place - Place of birth (unused in stub)
 * @param _divisionalChartFactor - Division factor (unused in stub)
 * @param _chartMethod - Chart method (unused in stub)
 * @param _baseRasi - Base rasi (unused in stub)
 * @param _countFromEndOfSign - Count from end of sign (unused in stub)
 * @returns undefined (stub implementation matching Python)
 */
// @parity: py=special_lagna_longitudes
export function specialLagnaLongitudes(
  _dob: JhoraDate, _tob: JhoraTime, _place: Place,
  _divisionalChartFactor: number = 1,
  _chartMethod: number = 1,
  _baseRasi?: number,
  _countFromEndOfSign?: boolean
): undefined {
  // Python stub: function body is entirely commented out
  // "For now let us comment this here as there is no longitude for arudha lagna"
  return undefined;
}

// ============================================================================
// MIXED CHART FROM RASI POSITIONS
// ============================================================================

/**
 * Calculate a mixed (composite) divisional chart by chaining two varga calculations.
 * Python: charts.mixed_chart_from_rasi_positions
 *
 * @param d1Positions - Planet positions in D1 (Rasi chart)
 * @param vargaFactor1 - First divisional factor (e.g. 9 for Navamsa)
 * @param vargaFactor2 - Second divisional factor (e.g. 12 for Dwadasamsa)
 * @returns Planet positions in the mixed chart
 */
// no @parity pair: mixed_chart_from_rasi_positions pairs with getMixedDivisionalChart
// (which also accepts chart methods); this is a convenience variant without methods.
export const mixedChartFromRasiPositions = (
  d1Positions: PlanetPosition[],
  vargaFactor1: number,
  vargaFactor2: number
): PlanetPosition[] => {
  const pp1 = getDivisionalChart(d1Positions, vargaFactor1);
  return getDivisionalChart(pp1, vargaFactor2);
};

// ============================================================================
// VARNADA LAGNA — 4 methods + mixed chart variants
// ============================================================================

/**
 * Varnada Lagna — BV Raman method (mixed chart variant).
 * Lagna decides last step direction; count based on lagnas.
 *
 * Python: _varnada_lagna_bv_raman_mixed_chart()
 */
function varnadaLagnaBvRamanMixedChart(
  dob: JhoraDate, tob: JhoraTime, place: Place,
  houseIndex: number = 1,
  vargaFactor1: number = 1, chartMethod1: number = 1,
  vargaFactor2: number = 1, chartMethod2: number = 1
): [number, number] {
  const jd = julianDayNumber(dob, tob);
  const planetPositions = getMixedDivisionalChart(
    buildD1PositionsFromJd(jd, place), vargaFactor1, chartMethod1, vargaFactor2, chartMethod2
  );
  const ascSign = planetPositions[0]!.rasi;
  const ascLong = planetPositions[0]!.longitude;
  const lagna = (ascSign + houseIndex - 1) % 12;
  const lagnaIsOdd = ODD_SIGNS.includes(lagna);
  const count1 = lagnaIsOdd ? countRasis(0, lagna, 1) : countRasis(11, lagna, -1);

  const [horaSign] = horaLagnaMixedChart(jd, place, vargaFactor1, chartMethod1, vargaFactor2, chartMethod2);
  const horaLagna = (horaSign + houseIndex - 1) % 12;
  const horaLagnaIsOdd = ODD_SIGNS.includes(horaLagna);
  const count2 = horaLagnaIsOdd ? countRasis(0, horaLagna, 1) : countRasis(11, horaLagna, -1);

  const count = (horaLagnaIsOdd === lagnaIsOdd)
    ? (count1 + count2) % 12
    : (Math.max(count1, count2) - Math.min(count1, count2)) % 12;

  let vl = lagnaIsOdd ? countRasis(1, count, 1) : countRasis(12, count, -1);
  vl -= 1; // Keep in 0..11 range
  return [vl, ascLong];
}

/**
 * Varnada Lagna — BV Raman method (async, divisional chart).
 * Lagna decides last step direction; count based on lagnas.
 *
 * Python: _varnada_lagna_bv_raman()
 */
async function varnadaLagnaBvRaman(
  dob: JhoraDate, tob: JhoraTime, place: Place,
  houseIndex: number = 1,
  divisionalChartFactor: number = 1, chartMethod: number = 1,
  baseRasi?: number, countFromEndOfSign?: number
): Promise<[number, number]> {
  const jd = julianDayNumber(dob, tob);
  const d1Pos = buildD1PositionsFromJd(jd, place);
  const planetPositions = getDivisionalChart(d1Pos, divisionalChartFactor, chartMethod);
  const ascSign = planetPositions[0]!.rasi;
  const ascLong = planetPositions[0]!.longitude;
  const lagna = (ascSign + houseIndex - 1) % 12;
  const lagnaIsOdd = ODD_SIGNS.includes(lagna);
  const count1 = lagnaIsOdd ? countRasis(0, lagna, 1) : countRasis(11, lagna, -1);

  const [horaSign] = await horaLagnaAsync(jd, place, divisionalChartFactor, chartMethod);
  const horaLagna = (horaSign + houseIndex - 1) % 12;
  const horaLagnaIsOdd = ODD_SIGNS.includes(horaLagna);
  const count2 = horaLagnaIsOdd ? countRasis(0, horaLagna, 1) : countRasis(11, horaLagna, -1);

  const count = (horaLagnaIsOdd === lagnaIsOdd)
    ? (count1 + count2) % 12
    : (Math.max(count1, count2) - Math.min(count1, count2)) % 12;

  let vl = lagnaIsOdd ? countRasis(1, count, 1) : countRasis(12, count, -1);
  vl -= 1; // Keep in 0..11 range
  return [vl, ascLong];
}

/**
 * Varnada Lagna — Sharma/Santhanam method (mixed chart variant).
 * Count decides last step direction; count based on lagnas.
 *
 * Python: _varnada_lagna_sharma_mixed_chart()
 */
function varnadaLagnaSharmaMixedChart(
  dob: JhoraDate, tob: JhoraTime, place: Place,
  houseIndex: number = 1,
  vargaFactor1: number = 1, chartMethod1: number = 1,
  vargaFactor2: number = 1, chartMethod2: number = 1
): [number, number] {
  const jd = julianDayNumber(dob, tob);
  const planetPositions = getMixedDivisionalChart(
    buildD1PositionsFromJd(jd, place), vargaFactor1, chartMethod1, vargaFactor2, chartMethod2
  );
  const ascSign = planetPositions[0]!.rasi;
  const ascLong = planetPositions[0]!.longitude;
  const lagna = (ascSign + houseIndex - 1) % 12;
  const lagnaIsOdd = ODD_SIGNS.includes(lagna);
  const count1 = lagnaIsOdd ? countRasis(0, lagna, 1) : countRasis(11, lagna, -1);

  const [horaSign] = horaLagnaMixedChart(jd, place, vargaFactor1, chartMethod1, vargaFactor2, chartMethod2);
  const horaLagna = (horaSign + houseIndex - 1) % 12;
  const horaLagnaIsOdd = ODD_SIGNS.includes(horaLagna);
  const count2 = horaLagnaIsOdd ? countRasis(0, horaLagna, 1) : countRasis(11, horaLagna, -1);

  const count = (count1 % 2 === count2 % 2)
    ? (count1 + count2) % 12
    : (Math.max(count1, count2) - Math.min(count1, count2)) % 12;
  const countIsOdd = count % 2 !== 0;

  let vl = countIsOdd ? countRasis(1, count, 1) : countRasis(12, count, -1);
  vl -= 1; // Keep in 0..11 range
  return [vl, ascLong];
}

/**
 * Varnada Lagna — Sharma/Santhanam method (async, divisional chart).
 * Count decides last step direction; count based on lagnas.
 *
 * Python: _varnada_lagna_sharma()
 */
async function varnadaLagnaSharma(
  dob: JhoraDate, tob: JhoraTime, place: Place,
  houseIndex: number = 1,
  divisionalChartFactor: number = 1, chartMethod: number = 1,
  baseRasi?: number, countFromEndOfSign?: number
): Promise<[number, number]> {
  const jd = julianDayNumber(dob, tob);
  const d1Pos = buildD1PositionsFromJd(jd, place);
  const planetPositions = getDivisionalChart(d1Pos, divisionalChartFactor, chartMethod);
  const ascSign = planetPositions[0]!.rasi;
  const ascLong = planetPositions[0]!.longitude;
  const lagna = (ascSign + houseIndex - 1) % 12;
  const lagnaIsOdd = ODD_SIGNS.includes(lagna);
  const count1 = lagnaIsOdd ? countRasis(0, lagna, 1) : countRasis(11, lagna, -1);

  const [horaSign] = await horaLagnaAsync(jd, place, divisionalChartFactor, chartMethod);
  const horaLagna = (horaSign + houseIndex - 1) % 12;
  const horaLagnaIsOdd = ODD_SIGNS.includes(horaLagna);
  const count2 = horaLagnaIsOdd ? countRasis(0, horaLagna, 1) : countRasis(11, horaLagna, -1);

  const count = (count1 % 2 === count2 % 2)
    ? (count1 + count2) % 12
    : (Math.max(count1, count2) - Math.min(count1, count2)) % 12;
  const countIsOdd = count % 2 !== 0;

  let vl = countIsOdd ? countRasis(1, count, 1) : countRasis(12, count, -1);
  vl -= 1; // Keep in 0..11 range
  return [vl, ascLong];
}

/**
 * Varnada Lagna — Sanjay Rath method (mixed chart variant).
 * Lagna decides last step direction; count based on longitudes of lagnas.
 *
 * Python: _varnada_lagna_sanjay_rath_mixed_chart()
 */
function varnadaLagnaSanjayRathMixedChart(
  dob: JhoraDate, tob: JhoraTime, place: Place,
  houseIndex: number = 1,
  vargaFactor1: number = 1, chartMethod1: number = 1,
  vargaFactor2: number = 1, chartMethod2: number = 1
): [number, number] {
  const jd = julianDayNumber(dob, tob);
  const planetPositions = getMixedDivisionalChart(
    buildD1PositionsFromJd(jd, place), vargaFactor1, chartMethod1, vargaFactor2, chartMethod2
  );
  let ascSign = planetPositions[0]!.rasi;
  const ascLongInSign = planetPositions[0]!.longitude;
  ascSign = (ascSign + houseIndex - 1) % 12;
  let ascLong = ascSign * 30 + ascLongInSign;

  const [horaSignRaw, horaLongInSign] = horaLagnaMixedChart(jd, place, vargaFactor1, chartMethod1, vargaFactor2, chartMethod2);
  const horaSign = (horaSignRaw + houseIndex - 1) % 12;
  let horaLong = horaSign * 30 + horaLongInSign;

  const ascIsOdd = ODD_SIGNS.includes(ascSign);
  if (!ascIsOdd) ascLong = 360.0 - ascLong;

  const horaIsOdd = ODD_SIGNS.includes(horaSign);
  if (!horaIsOdd) horaLong = 360.0 - horaLong;

  let vl: number;
  if (horaIsOdd === ascIsOdd) {
    vl = (ascLong + horaLong) % 360;
  } else {
    vl = (Math.max(ascLong, horaLong) - Math.min(ascLong, horaLong)) % 360;
  }

  if (!ascIsOdd) vl = 360 - vl;

  return drikDasavargaFromLong(vl, 1);
}

/**
 * Varnada Lagna — Sanjay Rath method (async, divisional chart).
 * Lagna decides last step direction; count based on longitudes of lagnas.
 *
 * Python: _varnada_lagna_sanjay_rath()
 */
async function varnadaLagnaSanjayRath(
  dob: JhoraDate, tob: JhoraTime, place: Place,
  houseIndex: number = 1,
  divisionalChartFactor: number = 1, chartMethod: number = 1,
  baseRasi?: number, countFromEndOfSign?: number
): Promise<[number, number]> {
  const jd = julianDayNumber(dob, tob);
  const d1Pos = buildD1PositionsFromJd(jd, place);
  const planetPositions = getDivisionalChart(d1Pos, divisionalChartFactor, chartMethod);
  let ascSign = planetPositions[0]!.rasi;
  const ascLongInSign = planetPositions[0]!.longitude;
  ascSign = (ascSign + houseIndex - 1) % 12;
  let ascLong = ascSign * 30 + ascLongInSign;

  const [horaSignRaw, horaLongInSign] = await horaLagnaAsync(jd, place, divisionalChartFactor, chartMethod);
  const horaSign = (horaSignRaw + houseIndex - 1) % 12;
  let horaLong = horaSign * 30 + horaLongInSign;

  const ascIsOdd = ODD_SIGNS.includes(ascSign);
  if (!ascIsOdd) ascLong = 360.0 - ascLong;

  const horaIsOdd = ODD_SIGNS.includes(horaSign);
  if (!horaIsOdd) horaLong = 360.0 - horaLong;

  let vl: number;
  if (horaIsOdd === ascIsOdd) {
    vl = (ascLong + horaLong) % 360;
  } else {
    vl = (Math.max(ascLong, horaLong) - Math.min(ascLong, horaLong)) % 360;
  }

  if (!ascIsOdd) vl = 360 - vl;

  return drikDasavargaFromLong(vl, 1);
}

/**
 * Varnada Lagna — Jha/Pandey method (mixed chart variant).
 * Last count decides last step direction; count based on longitudes.
 *
 * Python: _varnada_lagna_jha_pandey_mixed_chart()
 */
function varnadaLagnaJhaPandeyMixedChart(
  dob: JhoraDate, tob: JhoraTime, place: Place,
  houseIndex: number = 1,
  vargaFactor1: number = 1, chartMethod1: number = 1,
  vargaFactor2: number = 1, chartMethod2: number = 1
): [number, number] {
  const jd = julianDayNumber(dob, tob);
  const planetPositions = getMixedDivisionalChart(
    buildD1PositionsFromJd(jd, place), vargaFactor1, chartMethod1, vargaFactor2, chartMethod2
  );
  const ascSign = planetPositions[0]!.rasi;
  const ascLongInSign = planetPositions[0]!.longitude;
  const lagna = (ascSign + houseIndex - 1) % 12;
  let ascLong = lagna * 30 + ascLongInSign;
  const lagnaIsOdd = ODD_SIGNS.includes(lagna);
  if (!lagnaIsOdd) ascLong = 360.0 - ascLong;
  const count1 = lagnaIsOdd ? countRasis(0, lagna, 1) : countRasis(11, lagna, -1);

  const [horaSignRaw, horaLongInSign] = horaLagnaMixedChart(jd, place, vargaFactor1, chartMethod1, vargaFactor2, chartMethod2);
  const horaLagna = (horaSignRaw + houseIndex - 1) % 12;
  let horaLong = horaLagna * 30 + horaLongInSign;
  const horaLagnaIsOdd = ODD_SIGNS.includes(horaLagna);
  if (!lagnaIsOdd) horaLong = 360.0 - horaLong; // Note: Python uses lagna_is_odd, not hora_lagna_is_odd
  const count2 = horaLagnaIsOdd ? countRasis(0, horaLagna, 1) : countRasis(11, horaLagna, -1);

  const count = (count1 % 2 === count2 % 2)
    ? (count1 + count2) % 12
    : (Math.max(count1, count2) - Math.min(count1, count2)) % 12;
  const countIsOdd = count % 2 !== 0;

  const vl = countIsOdd
    ? (ascLong + horaLong) % 360
    : (Math.max(ascLong, horaLong) - Math.min(ascLong, horaLong)) % 360;

  return drikDasavargaFromLong(vl, 1);
}

/**
 * Varnada Lagna — Jha/Pandey method (async, divisional chart).
 * Last count decides last step direction; count based on longitudes.
 *
 * Python: _varnada_lagna_jha_pandey()
 */
async function varnadaLagnaJhaPandey(
  dob: JhoraDate, tob: JhoraTime, place: Place,
  houseIndex: number = 1,
  divisionalChartFactor: number = 1, chartMethod: number = 1,
  baseRasi?: number, countFromEndOfSign?: number
): Promise<[number, number]> {
  const jd = julianDayNumber(dob, tob);
  const d1Pos = buildD1PositionsFromJd(jd, place);
  const planetPositions = getDivisionalChart(d1Pos, divisionalChartFactor, chartMethod);
  const ascSign = planetPositions[0]!.rasi;
  const ascLongInSign = planetPositions[0]!.longitude;
  const lagna = (ascSign + houseIndex - 1) % 12;
  let ascLong = lagna * 30 + ascLongInSign;
  const lagnaIsOdd = ODD_SIGNS.includes(lagna);
  if (!lagnaIsOdd) ascLong = 360.0 - ascLong;
  const count1 = lagnaIsOdd ? countRasis(0, lagna, 1) : countRasis(11, lagna, -1);

  const [horaSignRaw, horaLongInSign] = await horaLagnaAsync(jd, place, divisionalChartFactor, chartMethod);
  const horaLagna = (horaSignRaw + houseIndex - 1) % 12;
  let horaLong = horaLagna * 30 + horaLongInSign;
  const horaLagnaIsOdd = ODD_SIGNS.includes(horaLagna);
  if (!lagnaIsOdd) horaLong = 360.0 - horaLong; // Note: Python uses lagna_is_odd, not hora_lagna_is_odd
  const count2 = horaLagnaIsOdd ? countRasis(0, horaLagna, 1) : countRasis(11, horaLagna, -1);

  const count = (count1 % 2 === count2 % 2)
    ? (count1 + count2) % 12
    : (Math.max(count1, count2) - Math.min(count1, count2)) % 12;
  const countIsOdd = count % 2 !== 0;

  const vl = countIsOdd
    ? (ascLong + horaLong) % 360
    : (Math.max(ascLong, horaLong) - Math.min(ascLong, horaLong)) % 360;

  return drikDasavargaFromLong(vl, 1);
}

// ============================================================================
// VAISESHIKAMSA (STRENGTH BY DIGNITY IN MULTIPLE VARGAS)
// ============================================================================

/**
 * Result of vaiseshikamsa/vimsopaka analysis for a single planet.
 * - count: number of vargas where planet is in favorable dignity
 * - charts: string listing which D-charts contributed (e.g. "D1/D9/D30")
 * - score: weighted score (for vaiseshikamsa = count, for vimsopaka = weighted sum)
 */
export interface VargaBalaResult {
  count: number;
  charts: string;
  score: number;
}

/**
 * Core vaiseshikamsa bala calculation.
 * For each planet, checks across multiple vargas whether the planet is in its
 * moolatrikona sign, own sign, exalted sign, or a sign stronger than friend.
 *
 * Python: _vaiseshikamsa_bala_of_planets
 *
 * @param jd - Julian day number
 * @param place - Birth place
 * @param amsaVaiseshikamsa - Dict of {dcf: weight} for each varga to check
 * @returns Record mapping planet index (0-8) to VargaBalaResult
 */
// no @parity pair: returns {count, charts, score} objects; Python returns tuples (shape-only divergence)
export const vaiseshikamsaBalaOfPlanets = (
  jd: number,
  place: Place,
  amsaVaiseshikamsa: Record<number, number>
): Record<number, VargaBalaResult> => {
  const pCount = Array(9).fill(0);
  const pScore = Array(9).fill(0);
  const pCharts: string[] = Array(9).fill('');

  const d1Positions = buildD1PositionsFromJd(jd, place);

  for (const dcfStr of Object.keys(amsaVaiseshikamsa)) {
    const dcf = Number(dcfStr);
    const positions = getDivisionalChart(d1Positions, dcf).slice(0, PP_COUNT_UPTO_KETU);

    for (const pos of positions) {
      const p = pos.planet;
      if (p === -1) continue; // Skip ascendant (planet=-1 is 'L')

      const h = pos.rasi;
      if (
        h === MOOLA_TRIKONA_OF_PLANETS[p] ||
        HOUSE_STRENGTHS_OF_PLANETS[p][h] > STRENGTH_FRIEND
      ) {
        pCount[p] += 1;
        pCharts[p] += 'D' + dcf + '/';
        pScore[p] += amsaVaiseshikamsa[dcf];
      }
    }
  }

  const result: Record<number, VargaBalaResult> = {};
  for (let p = 0; p < 9; p++) {
    // Remove trailing '/'
    const charts = pCharts[p].endsWith('/') ? pCharts[p].slice(0, -1) : pCharts[p];
    result[p] = { count: pCount[p], charts, score: pScore[p] };
  }
  return result;
};

/**
 * Vaiseshikamsa Dhasavarga — 10 vargas: D1,2,3,7,9,10,12,16,30,60
 * Classification names (count >= 2):
 *   2=Paarijaataamsa, 3=Uttamaamsa, 4=Gopuraamsa, 5=Simhaasanaamsa,
 *   6=Paaraavataamsa, 7=Devalokaamsa, 8=Brahmalokamsa, 9=Airaavataamsa,
 *   10=Sreedhaamaamsa
 *
 * Python: vaiseshikamsa_dhasavarga_of_planets
 */
// no @parity pair: returns {count, charts, score} objects; Python returns tuples (shape-only divergence)
export const vaiseshikamsaDhasavargaOfPlanets = (
  jd: number, place: Place
): Record<number, VargaBalaResult> => {
  return vaiseshikamsaBalaOfPlanets(jd, place, DHASAVARGA_AMSA_VAISESHIKAMSA);
};

/**
 * Vaiseshikamsa Shadvarga — 6 vargas: D1,2,3,9,12,30
 * Classification names (count >= 2):
 *   2=Kimsukaamsa, 3=Vyanjanaamsa, 4=Chaamaraamsa, 5=Chatraamsa, 6=Kundalaamsa
 *
 * Python: vaiseshikamsa_shadvarga_of_planets
 */
// no @parity pair: returns {count, charts, score} objects; Python returns tuples (shape-only divergence)
export const vaiseshikamsaShadvargaOfPlanets = (
  jd: number, place: Place
): Record<number, VargaBalaResult> => {
  return vaiseshikamsaBalaOfPlanets(jd, place, SHADVARGA_AMSA_VAISESHIKAMSA);
};

/**
 * Vaiseshikamsa Sapthavarga — 7 vargas: D1,2,3,7,9,12,30
 * Classification names (count >= 2):
 *   2=Kimsukaamsa, 3=Vyanjanaamsa, 4=Chaamaraamsa, 5=Chatraamsa,
 *   6=Kundalaamsa, 7=Mukutaamsa
 *
 * Python: vaiseshikamsa_sapthavarga_of_planets
 */
// no @parity pair: returns {count, charts, score} objects; Python returns tuples (shape-only divergence)
export const vaiseshikamsaSapthavargaOfPlanets = (
  jd: number, place: Place
): Record<number, VargaBalaResult> => {
  return vaiseshikamsaBalaOfPlanets(jd, place, SAPTHAVARGA_AMSA_VAISESHIKAMSA);
};

/**
 * Vaiseshikamsa Shodhasavarga — 16 vargas: D1,2,3,4,7,9,10,12,16,20,24,27,30,40,45,60
 * Classification names (count >= 2):
 *   2=Bhedakaamsa, 3=Kusumaamsa, 4=Nagapurushaamsa, 5=Kandukaamsa,
 *   6=Keralaamsa, 7=Kalpavrikshaamsa, 8=Chandanavanaamsa, 9=Poornachandraamsa,
 *   10=Uchchaisravaamsa, 11=Dhanvantaryamsa, 12=Sooryakaantaamsa,
 *   13=Vidrumaamsa, 14=Indraasanaamsa, 15=Golokaamsa, 16=Sree Vallabhaamsa
 *
 * Python: vaiseshikamsa_shodhasavarga_of_planets
 */
// no @parity pair: returns {count, charts, score} objects; Python returns tuples (shape-only divergence)
export const vaiseshikamsaShodhasavargaOfPlanets = (
  jd: number, place: Place
): Record<number, VargaBalaResult> => {
  return vaiseshikamsaBalaOfPlanets(jd, place, SHODHASA_VARGA_AMSA_VAISESHIKAMSA);
};

// ============================================================================
// VIMSOPAKA (WEIGHTED STRENGTH BY DIGNITY + COMPOUND RELATIONSHIPS)
// ============================================================================

/**
 * Core vimsopaka bala calculation.
 * Similar to vaiseshikamsa, but uses weighted scores based on compound
 * planetary relationships from the D1 chart.
 *
 * Python: _vimsopaka_bala_of_planets
 *
 * Scoring: For each varga, if planet is in own sign => vv=20,
 * else vv = scores[compound_relationship(planet, sign_owner)] where
 * scores = [5, 7, 10, 15, 18] (indexed by compound relationship 0-4).
 * Final score += weight[dcf] * vv / 20.
 *
 * @param jd - Julian day number
 * @param place - Birth place
 * @param amsaVimsopaka - Dict of {dcf: weight} for each varga
 * @returns Record mapping planet index (0-8) to VargaBalaResult
 */
// no @parity pair: returns {count, charts, score} objects; Python returns tuples (shape-only divergence)
export const vimsopakaBalaOfPlanets = (
  jd: number,
  place: Place,
  amsaVimsopaka: Record<number, number>
): Record<number, VargaBalaResult> => {
  const pCount = Array(9).fill(0);
  const pScore: number[] = Array(9).fill(0);
  const pCharts: string[] = Array(9).fill('');

  const scores = [5, 7, 10, 15, 18];

  const d1Positions = buildD1PositionsFromJd(jd, place);

  // Get compound relationships from D1 chart
  const d1Chart = getHousePlanetListFromPositions(d1Positions);
  const cr = getCompoundRelationshipsOfPlanets(d1Chart);

  for (const dcfStr of Object.keys(amsaVimsopaka)) {
    const dcf = Number(dcfStr);
    const positions = getDivisionalChart(d1Positions, dcf).slice(0, PP_COUNT_UPTO_KETU);

    for (const pos of positions) {
      const p = pos.planet;
      if (p === -1) continue; // Skip ascendant

      const h = pos.rasi;

      // Check if favorable (moolatrikona, own, or better than friend) — count only
      if (
        h === MOOLA_TRIKONA_OF_PLANETS[p] ||
        HOUSE_STRENGTHS_OF_PLANETS[p][h] > STRENGTH_FRIEND
      ) {
        pCount[p] += 1;
        pCharts[p] += 'D' + dcf + '/';
      }

      // Calculate vimsopaka score — applies to ALL planets, not just favorable ones
      let vv: number;
      if (HOUSE_STRENGTHS_OF_PLANETS[p][h] === STRENGTH_OWN_SIGN) {
        vv = 20;
      } else {
        const d = HOUSE_OWNERS[h]; // owner of this rasi
        vv = scores[cr[p][d]] ?? 5;
      }
      pScore[p] += amsaVimsopaka[dcf] * vv / 20;
    }
  }

  const result: Record<number, VargaBalaResult> = {};
  for (let p = 0; p < 9; p++) {
    const charts = pCharts[p].endsWith('/') ? pCharts[p].slice(0, -1) : pCharts[p];
    result[p] = { count: pCount[p], charts, score: pScore[p] };
  }
  return result;
};

/**
 * Vimsopaka Dhasavarga — 10 vargas with weights
 * Python: vimsopaka_dhasavarga_of_planets
 */
// no @parity pair: returns {count, charts, score} objects; Python returns tuples (shape-only divergence)
export const vimsopakaDhasavargaOfPlanets = (
  jd: number, place: Place
): Record<number, VargaBalaResult> => {
  return vimsopakaBalaOfPlanets(jd, place, DHASAVARGA_AMSA_VIMSOPAKA);
};

/**
 * Vimsopaka Shadvarga — 6 vargas with weights
 * Python: vimsopaka_shadvarga_of_planets
 */
// no @parity pair: returns {count, charts, score} objects; Python returns tuples (shape-only divergence)
export const vimsopakaShadvargaOfPlanets = (
  jd: number, place: Place
): Record<number, VargaBalaResult> => {
  return vimsopakaBalaOfPlanets(jd, place, SHADVARGA_AMSA_VIMSOPAKA);
};

/**
 * Vimsopaka Sapthavarga — 7 vargas with weights
 * Python: vimsopaka_sapthavarga_of_planets
 */
// no @parity pair: returns {count, charts, score} objects; Python returns tuples (shape-only divergence)
export const vimsopakaSapthavargaOfPlanets = (
  jd: number, place: Place
): Record<number, VargaBalaResult> => {
  return vimsopakaBalaOfPlanets(jd, place, SAPTHAVARGA_AMSA_VIMSOPAKA);
};

/**
 * Vimsopaka Shodhasavarga — 16 vargas with weights
 * Python: vimsopaka_shodhasavarga_of_planets
 */
// no @parity pair: returns {count, charts, score} objects; Python returns tuples (shape-only divergence)
export const vimsopakaShodhasavargaOfPlanets = (
  jd: number, place: Place
): Record<number, VargaBalaResult> => {
  return vimsopakaBalaOfPlanets(jd, place, SHODHASA_VARGA_AMSA_VIMSOPAKA);
};

// ============================================================================
// VIMSAMSAVARGA (20-VARGA ANALYSIS)
// ============================================================================

/**
 * Count how many of the 20+ standard vargas each planet occupies a favorable position in.
 * Favorable = moolatrikona, own sign, or better than friend.
 *
 * Python: vimsamsavarga_of_planets
 *
 * @param jd - Julian day number
 * @param place - Birth place
 * @returns Array of 9 numbers (index = planet 0-8), each = count of favorable vargas
 */
// @parity: py=vimsamsavarga_of_planets
export const vimsamsavargaOfPlanets = (
  jd: number, place: Place
): number[] => {
  const planetVimsamsa = Array(9).fill(0);

  const d1Positions = buildD1PositionsFromJd(jd, place);

  for (const dcf of VIMSAMSA_VARGA_AMSA_FACTORS) {
    const positions = getDivisionalChart(d1Positions, dcf);

    for (const pos of positions) {
      const p = pos.planet;
      if (p === -1) continue; // Skip ascendant

      const h = pos.rasi;
      if (
        h === MOOLA_TRIKONA_OF_PLANETS[p] ||
        HOUSE_STRENGTHS_OF_PLANETS[p][h] > STRENGTH_FRIEND
      ) {
        planetVimsamsa[p] += 1;
      }
    }
  }

  return planetVimsamsa;
};

// ============================================================================
// CUSTOM DIVISIONAL CHART
// ============================================================================

/**
 * Generate a parivritti cyclic lookup table.
 * Each entry: result[sign][part] = target varga sign
 *
 * Python: utils.parivritti_cyclic(dcf, dirn=1)
 */
const generateParivrittiCyclic = (dcf: number, dirn: number = 1): number[][] => {
  const pc: number[][] = [];
  let hs = 0;
  for (let i = 0; i < 12; i++) {
    const t: number[] = [];
    for (let j = 0; j < dcf; j++) {
      t.push(((hs % 12) + 12) % 12);
      hs = ((hs + dirn) % 12 + 12) % 12;
    }
    pc.push(t);
  }
  return pc;
};

/**
 * Generate a non-cyclic varga lookup table.
 * For each of the 12 signs, produces dcf entries giving the target varga sign.
 *
 * Python: utils.__varga_non_cyclic(dcf, base_rasi, start_sign_variation, count_from_end_of_sign)
 *
 * @param dcf - divisional chart factor
 * @param baseRasi - 0=Aries as base, 1=sign itself as base
 * @param startSignVariation - 0-9, see below
 * @param countFromEndOfSign - if true, even signs count from end
 * @returns 12-element array, each element is a dcf-length array of target signs
 */
const generateVargaNonCyclic = (
  dcf: number,
  baseRasi: number = 0,
  startSignVariation: number = 1,
  countFromEndOfSign: boolean = false
): number[][] => {
  const pc: number[][] = [];

  for (let sign = 0; sign < 12; sign++) {
    let seed = baseRasi === 0 ? 0 : sign;
    let dirn = 1;

    if (countFromEndOfSign && EVEN_SIGNS.includes(sign)) {
      seed = ((12 + sign - dcf + 1) % 12 + 12) % 12;
      dirn = -1;
    }

    let startSign = seed;

    if (startSignVariation === 1 && EVEN_SIGNS.includes(sign)) {
      startSign = (seed + 6) % 12;
    } else if (startSignVariation === 2 && EVEN_SIGNS.includes(sign)) {
      startSign = (seed + 8) % 12;
    } else if (startSignVariation === 3 && EVEN_SIGNS.includes(sign)) {
      startSign = (seed + 4) % 12;
    } else if (startSignVariation === 4 && EVEN_SIGNS.includes(sign)) {
      startSign = (seed + 10) % 12;
    } else if (startSignVariation === 5 && EVEN_SIGNS.includes(sign)) {
      startSign = (seed + 2) % 12;
    } else if (startSignVariation === 6) {
      if (FIXED_SIGNS.includes(sign)) {
        startSign = (seed + 4) % 12;
      } else if (DUAL_SIGNS.includes(sign)) {
        startSign = (seed + 8) % 12;
      }
    } else if (startSignVariation === 7) {
      if (FIXED_SIGNS.includes(sign)) {
        startSign = (seed + 8) % 12;
      } else if (DUAL_SIGNS.includes(sign)) {
        startSign = (seed + 4) % 12;
      }
    } else if (startSignVariation === 8) {
      if (EARTH_SIGNS.includes(sign)) {
        startSign = (seed + 3) % 12;
      } else if (AIR_SIGNS.includes(sign)) {
        startSign = (seed + 6) % 12;
      } else if (WATER_SIGNS.includes(sign)) {
        startSign = (seed + 9) % 12;
      }
    } else if (startSignVariation === 9) {
      if (EARTH_SIGNS.includes(sign)) {
        startSign = (seed + 9) % 12;
      } else if (AIR_SIGNS.includes(sign)) {
        startSign = (seed + 6) % 12;
      } else if (WATER_SIGNS.includes(sign)) {
        startSign = (seed + 3) % 12;
      }
    }

    const t: number[] = [];
    for (let h = 0; h < dcf; h++) {
      t.push(((startSign + dirn * h) % 12 + 12) % 12);
    }
    pc.push(t);
  }

  return pc;
};

/**
 * Custom divisional chart (cyclic or non-cyclic).
 *
 * Python: custom_divisional_chart(planet_positions_in_rasi, divisional_chart_factor,
 *           chart_method=0, base_rasi=None, count_from_end_of_sign=False)
 *
 * @param d1Positions - Planet positions in Rasi chart (D1)
 * @param divisionalChartFactor - D-chart factor (1..300)
 * @param chartMethod - Chart method (0-9), see Python docs
 * @param baseRasi - undefined/null for cyclic, 0=Aries base, 1=sign base for non-cyclic
 * @param countFromEndOfSign - If true, count from end for even signs (experimental)
 * @returns Array of PlanetPosition for the custom divisional chart
 */
// @parity: py=custom_divisional_chart
export function customDivisionalChart(
  d1Positions: PlanetPosition[], divisionalChartFactor: number,
  chartMethod?: number, baseRasi?: number, countFromEndOfSign?: boolean
): PlanetPosition[];
export function customDivisionalChart(
  d1Positions: PyPlanetPositionTuple[], divisionalChartFactor: number,
  chartMethod?: number, baseRasi?: number, countFromEndOfSign?: boolean
): PyPlanetPositionTuple[];
export function customDivisionalChart(
  d1PositionsLike: PlanetPositionsLike,
  divisionalChartFactor: number,
  chartMethod: number = 0,
  baseRasi?: number,
  countFromEndOfSign: boolean = false
): PlanetPosition[] | PyPlanetPositionTuple[] {
  // Round-trip Python tuple shape for parity with Python APIs.
  if (isPyPositionTuples(d1PositionsLike)) {
    return toPyPositionTuples(customDivisionalChart(
      asPlanetPositions(d1PositionsLike), divisionalChartFactor, chartMethod, baseRasi, countFromEndOfSign
    ));
  }
  const d1Positions = d1PositionsLike;
  const dvf = divisionalChartFactor;
  const f1 = 30.0 / dvf;

  // Cyclic variation when baseRasi is not specified
  if (baseRasi === undefined || baseRasi === null) {
    const horaList = generateParivrittiCyclic(dvf, 1);
    return d1Positions.map(pos => {
      const dLong = (pos.longitude * dvf) % 30;
      const hora = Math.floor(pos.longitude / f1);
      const horaSign = horaList[pos.rasi][hora];
      return { planet: pos.planet, rasi: horaSign, longitude: dLong };
    });
  }

  // Non-cyclic variation
  const horaList = generateVargaNonCyclic(dvf, baseRasi, chartMethod, countFromEndOfSign);
  return d1Positions.map(pos => {
    const dLong = (pos.longitude * dvf) % 30;
    const hora = Math.floor(pos.longitude / f1);
    const horaSign = horaList[pos.rasi][hora];
    return { planet: pos.planet, rasi: horaSign, longitude: dLong };
  });
}

/**
 * Build D1 (Rasi) positions from JD and place (sync helper).
 * Mirrors drik.ts internal buildD1Positions — uses sync ascendant + planetaryPositions.
 */
function buildD1PositionsFromJd(jd: number, place: Place): PlanetPosition[] {
  const asc = drikAscendant(jd, place);
  const pp = drikPlanetaryPositions(jd, place);
  const positions: PlanetPosition[] = [
    { planet: -1, rasi: asc[0], longitude: asc[1] }, // Ascendant as planet -1
  ];
  for (const [pid, long, rasi] of pp) {
    positions.push({ planet: pid, rasi, longitude: long });
  }
  return positions;
}

/**
 * Varnada Lagna (mixed chart) — dispatcher for all 4 methods.
 *
 * Python: varnada_lagna_mixed_chart()
 *
 * @param dob - Date of birth
 * @param tob - Time of birth
 * @param place - Place of birth
 * @param houseIndex - 1..12 (1=Lagna, 2=2nd house, etc.)
 * @param vargaFactor1 - First varga factor
 * @param chartMethod1 - First chart method
 * @param vargaFactor2 - Second varga factor
 * @param chartMethod2 - Second chart method
 * @param varnadaMethod - 1=BV Raman, 2=Sharma/Santhanam, 3=Sanjay Rath, 4=Jha/Pandey
 * @returns [varnada_lagna_rasi (0-11), varnada_lagna_longitude]
 */
// @parity: py=varnada_lagna_mixed_chart
export function varnadaLagnaMixedChart(
  dob: JhoraDate, tob: JhoraTime, place: Place,
  houseIndex: number = 1,
  vargaFactor1: number = 1, chartMethod1: number = 1,
  vargaFactor2: number = 1, chartMethod2: number = 1,
  varnadaMethod: number = 1
): [number, number] {
  // Note: Python passes chart_method_1=chart_method_2 (not chart_method_1) in all branches.
  // This appears to be a Python bug but we replicate it for parity.
  switch (varnadaMethod) {
    case 1:
      return varnadaLagnaBvRamanMixedChart(dob, tob, place, houseIndex,
        vargaFactor1, chartMethod2, vargaFactor2, chartMethod2);
    case 2:
      return varnadaLagnaSharmaMixedChart(dob, tob, place, houseIndex,
        vargaFactor1, chartMethod2, vargaFactor2, chartMethod2);
    case 3:
      return varnadaLagnaSanjayRathMixedChart(dob, tob, place, houseIndex,
        vargaFactor1, chartMethod2, vargaFactor2, chartMethod2);
    case 4:
      return varnadaLagnaJhaPandeyMixedChart(dob, tob, place, houseIndex,
        vargaFactor1, chartMethod2, vargaFactor2, chartMethod2);
    default:
      return varnadaLagnaBvRamanMixedChart(dob, tob, place, houseIndex,
        vargaFactor1, chartMethod2, vargaFactor2, chartMethod2);
  }
}

/**
 * Varnada Lagna — async dispatcher for all 4 methods.
 *
 * Python: varnada_lagna()
 *
 * Ref: https://saptarishisshop.com/a-look-at-the-calculation-of-varnada-lagna-by-abhishekha/
 *
 * Methods are based on combination of two factors:
 *   (1) last direction decided by odd/even of Lagna/hora or odd/even of count values
 *   (2) count is decided by count between lagna & hora lagna or sum/diff of longitudes
 *
 * @param dob - Date of birth
 * @param tob - Time of birth
 * @param place - Place of birth
 * @param divisionalChartFactor - D-Chart index (1=D1, 9=D9, etc.)
 * @param chartMethod - Chart method
 * @param houseIndex - 1..12 (1=Lagna, 2=2nd house, etc.)
 * @param varnadaMethod - 1=BV Raman, 2=Sharma/Santhanam, 3=Sanjay Rath, 4=Jha/Pandey
 * @param baseRasi - Optional base rasi
 * @param countFromEndOfSign - Optional count direction
 * @returns [varnada_lagna_rasi (0-11), varnada_lagna_longitude]
 */
// @parity: py=varnada_lagna
export async function varnadaLagnaAsync(
  dob: JhoraDate, tob: JhoraTime, place: Place,
  divisionalChartFactor: number = 1,
  chartMethod: number = 1,
  houseIndex: number = 1,
  varnadaMethod: number = 1,
  baseRasi?: number,
  countFromEndOfSign?: number
): Promise<[number, number]> {
  switch (varnadaMethod) {
    case 1:
      return varnadaLagnaBvRaman(dob, tob, place, houseIndex,
        divisionalChartFactor, chartMethod, baseRasi, countFromEndOfSign);
    case 2:
      return varnadaLagnaSharma(dob, tob, place, houseIndex,
        divisionalChartFactor, chartMethod, baseRasi, countFromEndOfSign);
    case 3:
      return varnadaLagnaSanjayRath(dob, tob, place, houseIndex,
        divisionalChartFactor, chartMethod, baseRasi, countFromEndOfSign);
    case 4:
      return varnadaLagnaJhaPandey(dob, tob, place, houseIndex,
        divisionalChartFactor, chartMethod, baseRasi, countFromEndOfSign);
    default:
      return varnadaLagnaBvRaman(dob, tob, place, houseIndex,
        divisionalChartFactor, chartMethod, baseRasi, countFromEndOfSign);
  }
}

// ============================================================================
// NAMED DIVISIONAL CHART WRAPPERS & ASYNC CHART APIs (1:1 Python charts.py parity)
// ============================================================================

/** Load amsa rulers resource dictionary (English). Python: get_amsa_resources */
// @parity: py=get_amsa_resources
export function getAmsaResources(_language = 'en'): Record<string, Record<string, string[]>> {
  return amsaRulersEn as unknown as Record<string, Record<string, string[]>>;
}

/**
 * Compute D1 Rasi chart in Python tuple format [['L', [r, l]], [0, [r, l]], ...]
 * using real Swiss Ephemeris WASM ascendant.
 * Python: rasi_chart(jd_at_dob, place_as_tuple, ayanamsa_mode=...)
 */
// @parity: py=rasi_chart
export async function rasiChartAsync(
  jdAtDob: number,
  place: Place,
  ayanamsaMode?: string
): Promise<PyPlanetPositionTuple[]> {
  if (ayanamsaMode) setAyanamsaMode(ayanamsaMode);
  const ascLong = await ascendantAsync(jdAtDob, place);
  const res: PyPlanetPositionTuple[] = [
    [ASCENDANT_SYMBOL, [Math.floor(ascLong / 30), ascLong % 30]],
  ];
  for (let p = 0; p <= 8; p++) {
    const lon = drikGetPlanetLongitude(jdAtDob, place, p);
    res.push([p, [Math.floor(lon / 30), lon % 30]]);
  }
  return res;
}

/**
 * Compute any divisional chart from (jd, place) in Python tuple format.
 * Python: divisional_chart(jd_at_dob, place_as_tuple, ayanamsa_mode=..., divisional_chart_factor=1, ...)
 */
// @parity: py=divisional_chart
export async function divisionalChartAsync(
  jdAtDob: number,
  place: Place,
  ayanamsaMode?: string,
  divisionalChartFactor = 1,
  chartMethod = 1,
  _years = 1,
  _months = 1,
  _sixtyHours = 1,
  _calculationType = 'drik',
  _praveshaType = 0,
  baseRasi?: number | null,
  countFromEndOfSign?: number | null
): Promise<PyPlanetPositionTuple[]> {
  const rasi = await rasiChartAsync(jdAtDob, place, ayanamsaMode);
  if (divisionalChartFactor === 1) return rasi;
  return getDivisionalChart(
    rasi,
    divisionalChartFactor,
    chartMethod,
    baseRasi ?? undefined,
    countFromEndOfSign ?? undefined
  );
}

/** Compute mixed varga chart from (jd, place). Python: mixed_chart */
// @parity: py=mixed_chart
export async function mixedChartAsync(
  jd: number,
  place: Place,
  vargaFactor1 = 1,
  chartMethod1 = 1,
  vargaFactor2 = 1,
  chartMethod2 = 1
): Promise<PyPlanetPositionTuple[]> {
  const rasi = await rasiChartAsync(jd, place);
  if (vargaFactor1 === 1 && vargaFactor2 === 1) return rasi;
  const pp1 = vargaFactor1 === 1 ? rasi : getDivisionalChart(rasi, vargaFactor1, chartMethod1);
  return vargaFactor2 === 1 ? pp1 : getDivisionalChart(pp1, vargaFactor2, chartMethod2);
}

function namedVarga(
  positions: PlanetPositionsLike,
  factor: number,
  chartMethod: number
): PyPlanetPositionTuple[] {
  const isTuple = Array.isArray(positions[0]);
  if (isTuple) {
    return getDivisionalChart(positions as PyPlanetPositionTuple[], factor, chartMethod);
  }
  const objs = getDivisionalChart(positions as PlanetPosition[], factor, chartMethod);
  return objs.map((p) => [p.planet === -1 ? ASCENDANT_SYMBOL : p.planet, [p.rasi, p.longitude]]);
}

// @parity: py=hora_chart
export const horaChart = (pp: PlanetPositionsLike, chartMethod = 2) => namedVarga(pp, 2, chartMethod);
// @parity: py=drekkana_chart
export const drekkanaChart = (pp: PlanetPositionsLike, chartMethod = 1) => namedVarga(pp, 3, chartMethod);
// @parity: py=chaturthamsa_chart
export const chaturthamsaChart = (pp: PlanetPositionsLike, chartMethod = 1) => namedVarga(pp, 4, chartMethod);
// @parity: py=panchamsa_chart
export const panchamsaChart = (pp: PlanetPositionsLike, chartMethod = 1) => namedVarga(pp, 5, chartMethod);
// @parity: py=shashthamsa_chart
export const shashthamsaChart = (pp: PlanetPositionsLike, chartMethod = 1) => namedVarga(pp, 6, chartMethod);
// @parity: py=saptamsa_chart
export const saptamsaChart = (pp: PlanetPositionsLike, chartMethod = 1) => namedVarga(pp, 7, chartMethod);
// @parity: py=ashtamsa_chart
export const ashtamsaChart = (pp: PlanetPositionsLike, chartMethod = 1) => namedVarga(pp, 8, chartMethod);
// @parity: py=navamsa_chart
export const navamsaChart = (pp: PlanetPositionsLike, chartMethod = 1) => namedVarga(pp, 9, chartMethod);
// @parity: py=dasamsa_chart
export const dasamsaChart = (pp: PlanetPositionsLike, chartMethod = 1) => namedVarga(pp, 10, chartMethod);
// @parity: py=rudramsa_chart
export const rudramsaChart = (pp: PlanetPositionsLike, chartMethod = 11) => namedVarga(pp, 11, chartMethod);
// @parity: py=dwadasamsa_chart
export const dwadasamsaChart = (pp: PlanetPositionsLike, chartMethod = 1) => namedVarga(pp, 12, chartMethod);
// @parity: py=shodasamsa_chart
export const shodasamsaChart = (pp: PlanetPositionsLike, chartMethod = 1) => namedVarga(pp, 16, chartMethod);
// @parity: py=kalamsa_chart
export const kalamsaChart = (pp: PlanetPositionsLike, chartMethod = 1) => shodasamsaChart(pp, chartMethod);
// @parity: py=vimsamsa_chart
export const vimsamsaChart = (pp: PlanetPositionsLike, chartMethod = 1) => namedVarga(pp, 20, chartMethod);
// @parity: py=chaturvimsamsa_chart
export const chaturvimsamsaChart = (pp: PlanetPositionsLike, chartMethod = 3) => namedVarga(pp, 24, chartMethod);
// @parity: py=siddhamsa_chart
export const siddhamsaChart = (pp: PlanetPositionsLike, chartMethod = 1) => chaturvimsamsaChart(pp, chartMethod);
// @parity: py=nakshatramsa_chart
export const nakshatramsaChart = (pp: PlanetPositionsLike, chartMethod = 1) => namedVarga(pp, 27, chartMethod);
// @parity: py=trimsamsa_chart
export const trimsamsaChart = (pp: PlanetPositionsLike, chartMethod = 1) => namedVarga(pp, 30, chartMethod);
// @parity: py=khavedamsa_chart
export const khavedamsaChart = (pp: PlanetPositionsLike, chartMethod = 1) => namedVarga(pp, 40, chartMethod);
// @parity: py=akshavedamsa_chart
export const akshavedamsaChart = (pp: PlanetPositionsLike, chartMethod = 1) => namedVarga(pp, 45, chartMethod);
// @parity: py=shashtyamsa_chart
export const shashtyamsaChart = (pp: PlanetPositionsLike, chartMethod = 1) => namedVarga(pp, 60, chartMethod);
// @parity: py=nava_navamsa_chart
export const navaNavamsaChart = (pp: PlanetPositionsLike, chartMethod = 1) => namedVarga(pp, 81, chartMethod);
// @parity: py=ashtotharamsa_chart
export const ashtotharamsaChart = (pp: PlanetPositionsLike, chartMethod = 1) => namedVarga(pp, 108, chartMethod);
// @parity: py=dwadas_dwadasamsa_chart
export const dwadasDwadasamsaChart = (pp: PlanetPositionsLike, chartMethod = 1) => namedVarga(pp, 144, chartMethod);
// @parity: py=nadiamsa_chart
export const nadiamsaChart = (pp: PlanetPositionsLike, chartMethod = 1) => namedVarga(pp, 150, chartMethod);

/** Bhava chart (cusps + planets per house). Python: bhava_chart */
// @parity: py=bhava_chart
export async function bhavaChartAsync(
  jd: number,
  place: Place,
  ayanamsaMode?: string,
  bhavaMadhyaMethod = 1
) {
  if (ayanamsaMode) setAyanamsaMode(ayanamsaMode);
  return drikBhaavaMadhyaNew(jd, place, bhavaMadhyaMethod);
}

/** Bhava chart houses dict { 'L': [r, l], 0: [r, l], ... }. Python: bhava_chart_houses */
// @parity: py=bhava_chart_houses
export async function bhavaChartHousesAsync(
  jdAtDob: number,
  place: Place,
  ayanamsaMode?: string,
  _years = 1,
  _months = 1,
  _sixtyHours = 1,
  _calculationType = 'drik',
  bhavaStartsWithAscendant = false
): Promise<Record<string | number, [number, number]>> {
  const planetPositions = await rasiChartAsync(jdAtDob, place, ayanamsaMode);
  const ascHouse = planetPositions[0]![1][0];
  const ascLong = planetPositions[0]![1][1];
  const ascStart = bhavaStartsWithAscendant ? ascLong : ascLong - 15.0;
  const ascEnd = bhavaStartsWithAscendant ? ascLong + 30.0 : ascLong + 15.0;
  const ppBhava: Record<string | number, [number, number]> = {};
  if (ascStart < 0) {
    ppBhava[ASCENDANT_SYMBOL] = [ascHouse - 1, ascLong];
    for (const [p, [h, pLong]] of planetPositions.slice(1)) {
      ppBhava[p] = pLong > ascEnd ? [(h + 1) % 12, pLong] : [h, pLong];
    }
  } else {
    ppBhava[ASCENDANT_SYMBOL] = [ascHouse, ascLong];
    for (const [p, [h, pLong]] of planetPositions.slice(1)) {
      ppBhava[p] = pLong < ascStart ? [(h - 1 + 12) % 12, pLong] : [h, pLong];
    }
  }
  return ppBhava;
}

/** Relative bhava house numbers (1..12) per planet. Python: bhava_houses */
// @parity: py=bhava_houses
export async function bhavaHousesAsync(
  jd: number,
  place: Place,
  ayanamsaMode?: string,
  bhavaStartsWithAscendant = false
): Promise<Record<string | number, number>> {
  const bp = await bhavaChartHousesAsync(
    jd,
    place,
    ayanamsaMode,
    1,
    1,
    1,
    'drik',
    bhavaStartsWithAscendant
  );
  const ascRasi = bp[ASCENDANT_SYMBOL]![0];
  const out: Record<string | number, number> = {};
  for (const [p, [h]] of Object.entries(bp)) {
    out[p] = getRelativeHouseOfPlanet(ascRasi, h);
  }
  return out;
}

// Parity-shaped Vaiseshikamsa & Vimsopaka adapters ({[planet]: [count, charts, score]})
function toVargaTupleMap(
  rec: Record<number, VargaBalaResult>
): Record<number, [number, string, number]> {
  const out: Record<number, [number, string, number]> = {};
  for (let p = 0; p < 9; p++) {
    const v = rec[p]!;
    out[p] = [v.count, v.charts, v.score];
  }
  return out;
}

// @parity: py=vaiseshikamsa_dhasavarga_of_planets
export const vaiseshikamsaDhasavargaOfPlanetsTuple = (
  jd: number,
  place: Place,
  ayanamsaMode?: string
): Record<number, [number, string, number]> => {
  if (ayanamsaMode) setAyanamsaMode(ayanamsaMode);
  return toVargaTupleMap(vaiseshikamsaDhasavargaOfPlanets(jd, place));
};

// @parity: py=vaiseshikamsa_shadvarga_of_planets
export const vaiseshikamsaShadvargaOfPlanetsTuple = (
  jd: number,
  place: Place,
  ayanamsaMode?: string
): Record<number, [number, string, number]> => {
  if (ayanamsaMode) setAyanamsaMode(ayanamsaMode);
  return toVargaTupleMap(vaiseshikamsaShadvargaOfPlanets(jd, place));
};

// @parity: py=vaiseshikamsa_sapthavarga_of_planets
export const vaiseshikamsaSapthavargaOfPlanetsTuple = (
  jd: number,
  place: Place,
  ayanamsaMode?: string
): Record<number, [number, string, number]> => {
  if (ayanamsaMode) setAyanamsaMode(ayanamsaMode);
  return toVargaTupleMap(vaiseshikamsaSapthavargaOfPlanets(jd, place));
};

// @parity: py=vaiseshikamsa_shodhasavarga_of_planets
export const vaiseshikamsaShodhasavargaOfPlanetsTuple = (
  jd: number,
  place: Place,
  ayanamsaMode?: string
): Record<number, [number, string, number]> => {
  if (ayanamsaMode) setAyanamsaMode(ayanamsaMode);
  return toVargaTupleMap(vaiseshikamsaShodhasavargaOfPlanets(jd, place));
};

// @parity: py=vimsopaka_dhasavarga_of_planets
export const vimsopakaDhasavargaOfPlanetsTuple = (
  jd: number,
  place: Place,
  ayanamsaMode?: string
): Record<number, [number, string, number]> => {
  if (ayanamsaMode) setAyanamsaMode(ayanamsaMode);
  return toVargaTupleMap(vimsopakaDhasavargaOfPlanets(jd, place));
};

// @parity: py=vimsopaka_shadvarga_of_planets
export const vimsopakaShadvargaOfPlanetsTuple = (
  jd: number,
  place: Place,
  ayanamsaMode?: string
): Record<number, [number, string, number]> => {
  if (ayanamsaMode) setAyanamsaMode(ayanamsaMode);
  return toVargaTupleMap(vimsopakaShadvargaOfPlanets(jd, place));
};

// @parity: py=vimsopaka_sapthavarga_of_planets
export const vimsopakaSapthavargaOfPlanetsTuple = (
  jd: number,
  place: Place,
  ayanamsaMode?: string
): Record<number, [number, string, number]> => {
  if (ayanamsaMode) setAyanamsaMode(ayanamsaMode);
  return toVargaTupleMap(vimsopakaSapthavargaOfPlanets(jd, place));
};

// @parity: py=vimsopaka_shodhasavarga_of_planets
export const vimsopakaShodhasavargaOfPlanetsTuple = (
  jd: number,
  place: Place,
  ayanamsaMode?: string
): Record<number, [number, string, number]> => {
  if (ayanamsaMode) setAyanamsaMode(ayanamsaMode);
  return toVargaTupleMap(vimsopakaShodhasavargaOfPlanets(jd, place));
};

const MRITYU_BHAGA_TOLERANCES: Record<string | number, number> = {
  0: 1 / 3, 1: 2 / 3, 2: 0.25, 3: 2 / 3, 4: 0.25, 5: 0.25, 6: 0.25, 7: 0.25, 8: 0.25,
  Md: 0.25, L: 2 / 3,
};

const MRITYU_BHAGA_BASE_LONGITUDES: number[][] = [
  [20, 26, 19, 15, 19, 28, 10, 14, 8, 23, 1],
  [9, 12, 28, 14, 29, 15, 4, 13, 18, 24, 9],
  [12, 13, 25, 13, 12, 11, 7, 12, 20, 11, 22],
  [6, 25, 23, 12, 27, 17, 9, 11, 10, 12, 22],
  [8, 24, 29, 8, 6, 10, 12, 24, 21, 13, 25],
  [24, 11, 28, 18, 4, 13, 16, 23, 22, 14, 2],
  [16, 26, 14, 20, 13, 4, 3, 22, 23, 8, 4],
  [17, 14, 21, 10, 10, 6, 18, 21, 24, 18, 23],
  [22, 13, 2, 21, 17, 27, 28, 10, 11, 20, 18],
  [2, 25, 15, 22, 11, 12, 14, 20, 12, 10, 20],
  [3, 5, 11, 7, 15, 29, 13, 18, 13, 21, 24],
  [23, 12, 6, 5, 28, 19, 15, 8, 14, 22, 10],
];

/**
 * Find planets (including Mandi and Lagna) in Mrityu Bhaga.
 * Python: planets_in_mrityu_bhaga(dob, tob, place, planet_positions)
 */
// @parity: py=planets_in_mrityu_bhaga
export async function planetsInMrityuBhagaAsync(
  dob: DateLike,
  tob: TimeLike,
  place: Place,
  planetPositions: PlanetPositionsLike
): Promise<Array<[number | string, number, number]>> {
  const dobObj: JhoraDate = Array.isArray(dob)
    ? { year: dob[0], month: dob[1], day: dob[2] }
    : dob;
  const tobObj = asJhoraTime(tob);
  const jdForMandi = julianDayNumber(dobObj, { hour: 0, minute: 0, second: 0 });
  const tobHours = tobObj.hour + tobObj.minute / 60 + tobObj.second / 3600;
  const mandi = await maandiLongitudeAsync(jdForMandi, place, tobHours);
  const tuples: PyPlanetPositionTuple[] = Array.isArray(planetPositions[0])
    ? (planetPositions as PyPlanetPositionTuple[]).slice(0, PP_COUNT_UPTO_KETU)
    : (planetPositions as PlanetPosition[])
        .slice(0, PP_COUNT_UPTO_KETU)
        .map((p) => [p.planet === -1 ? ASCENDANT_SYMBOL : p.planet, [p.rasi, p.longitude]]);
  const allPos: Array<[number | string, [number, number]]> = [...tuples, ['Md', mandi]];

  const planetNames: Array<number | string> = [0, 1, 2, 3, 4, 5, 6, 7, 8, 'Md', 'L'];
  const planetIndices = new Map<number | string, number>(
    planetNames.map((name, idx) => [name, idx])
  );

  const result: Array<[number | string, number, number]> = [];
  for (const [planet, [rasi, longitude]] of allPos) {
    const planetIndex = planetIndices.has(planet) ? planetIndices.get(planet)! : Number(planet);
    const tolerance =
      planet === 'Md' || planet === 'L'
        ? MRITYU_BHAGA_TOLERANCES[planet]!
        : MRITYU_BHAGA_TOLERANCES[planetIndex]!;
    const baseLongitude = MRITYU_BHAGA_BASE_LONGITUDES[rasi]![planetIndex]!;
    const longDiff = Math.abs(longitude - baseLongitude);
    if (longDiff <= tolerance) {
      result.push([planetNames[planetIndex]!, rasi, longDiff]);
    }
  }
  return result;
}

/**
 * Find next (or previous) date when a planet or ascendant enters a sign in a divisional chart.
 * Python: next_planet_entry_date_divisional_chart
 */
// @parity: py=next_planet_entry_date_divisional_chart
export async function nextPlanetEntryDateDivisionalChartAsync(
  jd: number,
  place: Place,
  planet: number | string,
  divisionalChartFactor = 1,
  direction = 1,
  chartMethod = 1,
  baseRasi?: number | null,
  countFromEndOfSign?: number | null,
  _incrementDays = 1,
  precision = 0.1,
  raasi?: number | null
): Promise<[number, number]> {
  if (planet === 8) {
    const rahuRaasi = raasi != null ? (((raasi - 1 + 6) % 12) + 1) : null;
    const ret = await nextPlanetEntryDateDivisionalChartAsync(
      jd,
      place,
      7,
      divisionalChartFactor,
      direction,
      chartMethod,
      baseRasi,
      countFromEndOfSign,
      _incrementDays,
      precision,
      rahuRaasi
    );
    return [ret[0], (ret[1] + 180) % 360];
  }
  const incDays =
    planet === 'L' || planet === 1
      ? 1.0 / 24.0 / 60.0 / divisionalChartFactor
      : 0.1 / divisionalChartFactor;
  const planetIndex = planet === 'L' ? 0 : Number(planet) + 1;
  const getSl = async (t: number) => {
    const chart = await divisionalChartAsync(
      t,
      place,
      undefined,
      divisionalChartFactor,
      chartMethod,
      1,
      1,
      1,
      'drik',
      0,
      baseRasi,
      countFromEndOfSign
    );
    const [r, l] = chart[planetIndex]![1];
    return r * 30 + l;
  };
  let curJd = jd;
  let sl = await getSl(curJd);
  let multiple: number;
  if (raasi == null) {
    multiple = ((Math.floor(sl / 30) + 1) % 12) * 30;
    if (direction === -1) multiple = (Math.floor(sl / 30) % 12) * 30;
    if (planet === 7) {
      multiple = ((Math.floor(sl / 30) % 12) * 30) % 360;
      if (direction === -1) multiple = (((Math.floor(sl / 30) + 1) % 12) * 30) % 360;
    }
  } else {
    multiple = (raasi - 1) * 30;
  }
  for (let iter = 0; iter < 500000; iter++) {
    if (sl < multiple + precision && sl > multiple - precision) break;
    curJd += incDays * direction;
    sl = await getSl(curJd);
  }
  const offsets: number[] = [];
  for (let t = -5; t < 5; t++) {
    offsets.push(planet !== 'L' ? t * 0.25 : t * incDays);
  }
  const planetLongs: number[] = [];
  for (const t of offsets) {
    planetLongs.push(await getSl(curJd + t));
  }
  const planetHour = inverseLagrange(offsets, planetLongs, multiple);
  curJd += planetHour;
  const finalLong = await getSl(curJd);
  return [curJd, finalLong];
}

// @parity: py=previous_planet_entry_date_divisional_chart
export async function previousPlanetEntryDateDivisionalChartAsync(
  jd: number,
  place: Place,
  planet: number | string,
  divisionalChartFactor = 1,
  chartMethod = 1,
  baseRasi?: number | null,
  countFromEndOfSign?: number | null,
  incrementDays = 1,
  precision = 0.1,
  raasi?: number | null
): Promise<[number, number]> {
  return nextPlanetEntryDateDivisionalChartAsync(
    jd,
    place,
    planet,
    divisionalChartFactor,
    -1,
    chartMethod,
    baseRasi,
    countFromEndOfSign,
    incrementDays,
    precision,
    raasi
  );
}

/**
 * Find next (or previous) planet sign entry in a mixed divisional chart.
 * Python: next_planet_entry_date_mixed_chart
 */
// @parity: py=next_planet_entry_date_mixed_chart
export async function nextPlanetEntryDateMixedChartAsync(
  jd: number,
  place: Place,
  planet: number | string,
  vargaFactor1 = 1,
  chartMethod1 = 1,
  vargaFactor2 = 1,
  chartMethod2 = 1,
  direction = 1,
  precision = 0.1,
  raasi?: number | null
): Promise<[number, number]> {
  const incDays = planet === 'L' ? 1.0 / 24.0 / 60.0 : 0.1;
  const planetIndex = planet === 'L' ? 0 : Number(planet) + 1;
  const getSl = async (t: number) => {
    const chart = await mixedChartAsync(t, place, vargaFactor1, chartMethod1, vargaFactor2, chartMethod2);
    const [r, l] = chart[planetIndex]![1];
    return r * 30 + l;
  };
  let curJd = jd;
  let sl = await getSl(curJd);
  let multiple: number;
  if (raasi == null) {
    multiple = ((Math.floor(sl / 30) + 1) % 12) * 30;
    if (direction === -1) multiple = (Math.floor(sl / 30) % 12) * 30;
  } else {
    multiple = (raasi - 1) * 30;
  }
  for (let iter = 0; iter < 500000; iter++) {
    if (sl < multiple + precision && sl > multiple - precision) break;
    curJd += incDays * direction;
    sl = await getSl(curJd);
  }
  const offsets: number[] = [];
  for (let t = -5; t < 5; t++) {
    offsets.push(planet !== 'L' ? t * 0.25 : t * incDays);
  }
  const planetLongs: number[] = [];
  for (const t of offsets) {
    planetLongs.push(await getSl(curJd + t));
  }
  const planetHour = inverseLagrange(offsets, planetLongs, multiple);
  curJd += planetHour;
  const finalLong = await getSl(curJd);
  return [curJd, finalLong];
}

// @parity: py=previous_planet_entry_date_mixed_chart
export async function previousPlanetEntryDateMixedChartAsync(
  jd: number,
  place: Place,
  planet: number | string,
  vargaFactor1 = 1,
  chartMethod1 = 1,
  vargaFactor2 = 1,
  chartMethod2 = 1,
  direction = -1,
  precision = 0.1,
  raasi?: number | null
): Promise<[number, number]> {
  return nextPlanetEntryDateMixedChartAsync(
    jd,
    place,
    planet,
    vargaFactor1,
    chartMethod1,
    vargaFactor2,
    chartMethod2,
    direction,
    precision,
    raasi
  );
}

/**
 * Find next conjunction of two planets in a divisional chart.
 * Python: next_conjunction_of_planet_pair_divisional_chart
 */
// @parity: py=next_conjunction_of_planet_pair_divisional_chart
export async function nextConjunctionOfPlanetPairDivisionalChartAsync(
  jd: number,
  place: Place,
  p1: number | string,
  p2: number | string,
  divisionalChartFactor = 1,
  chartMethod = 1,
  baseRasi?: number | null,
  countFromEndOfSign?: number | null,
  direction = 1,
  separationAngle = 0,
  incrementSpeedFactor = 0.25
): Promise<[number, number, number] | null> {
  if ((p1 === 7 && p2 === 8) || (p1 === 8 && p2 === 7)) return null;
  const speedMap = drikPlanetsSpeedInfo(jd, place);
  const planetSpeeds = [361, ...Object.values(speedMap).map((psi) => Math.abs(psi[3]!))];
  const p1Speed = p1 === 'L' ? planetSpeeds[0]! : planetSpeeds[Number(p1) + 1]!;
  const p2Speed = p2 === 'L' ? planetSpeeds[0]! : planetSpeeds[Number(p2) + 1]!;
  const incDays = incrementSpeedFactor / Math.max(p1Speed, p2Speed);
  const pi1 = p1 === 'L' ? 0 : Number(p1) + 1;
  const pi2 = p2 === 'L' ? 0 : Number(p2) + 1;
  const longDiffCheck = 0.5;
  const getPair = async (t: number): Promise<[number, number]> => {
    const c = await divisionalChartAsync(
      t,
      place,
      undefined,
      divisionalChartFactor,
      chartMethod,
      1,
      1,
      1,
      'drik',
      0,
      baseRasi,
      countFromEndOfSign
    );
    const [r1, l1] = c[pi1]![1];
    const [r2, l2] = c[pi2]![1];
    return [r1 * 30 + l1, r2 * 30 + l2];
  };
  let curJd = jd;
  for (let searchCounter = 1; searchCounter < 1000000; searchCounter++) {
    curJd += incDays * (direction < 0 ? -1 : 1);
    const [p1Long, p2Long] = await getPair(curJd);
    const longDiff = ((360 + p1Long - p2Long - separationAngle) % 360 + 360) % 360;
    if (longDiff < longDiffCheck) {
      const jdList: number[] = [];
      const diffList: number[] = [];
      for (let t = -10; t < 10; t++) {
        const jdt = curJd + t * incDays;
        jdList.push(jdt);
        const [a, b] = await getPair(jdt);
        diffList.push(((360 + a - b - separationAngle) % 360 + 360) % 360);
      }
      const conjJd = inverseLagrange(jdList, diffList, 0.0);
      if (Number.isFinite(conjJd)) {
        const [fp1, fp2] = await getPair(conjJd);
        return [conjJd, fp1, fp2];
      }
      return [curJd, p1Long, p2Long];
    }
  }
  return null;
}
