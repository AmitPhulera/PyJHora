/**
 * Tajaka (Annual/Monthly/Sixty-hour) transit calculations
 * Port of Python jhora/horoscope/transit/tajaka.py
 *
 * Calculates Tajaka aspects (trinal, sextile, square, opposition, conjunction),
 * muntha house, and deeptamsa/approaching checks for ithasala yogas.
 */

import { SIDEREAL_YEAR } from '../constants';
import type { Place, PlanetPosition } from '../types';
import { julianDayNumber, julianDayToGregorian, type DateLike, type TimeLike } from '../utils/julian';
import { ascendantAsync } from '../ephemeris/swe-adapter';
import {
    getPlanetLongitude,
    nextSolarDateAsync,
    nextAnnualSolarDateApproximate,
    sunriseAsync,
    sunsetAsync,
} from '../panchanga/drik';
import { getDivisionalChart } from './charts';
import { getHouseOwnerFromPlanetPositions } from './house';
import { panchaVargeeyaBalaFromJd } from './strength';

/** Tri-rasi daytime lords per rasi (0..11) — Python const.tri_rasi_daytime_lords */
export const TRI_RASI_DAYTIME_LORDS = [0, 5, 6, 5, 4, 1, 3, 2, 6, 2, 4, 1];
/** Tri-rasi nighttime lords per rasi (0..11) — Python const.tri_rasi_nighttime_lords */
export const TRI_RASI_NIGHTTIME_LORDS = [4, 1, 3, 2, 0, 5, 6, 5, 6, 2, 4, 1];
/** Threshold for Pancha Vargeeya Bala lord selection — Python const.pancha_vargeeya_bala_strength_threshold */
export const PANCHA_VARGEEYA_BALA_STRENGTH_THRESHOLD = 10;

// ============================================================================
// CONSTANTS
// ============================================================================

/** Year value used for Tajaka calculations */
export const YEAR_VALUE = SIDEREAL_YEAR;

/** Order of planets by speed: Saturn slowest, Moon fastest */
export const ORDER_OF_PLANETS_BY_SPEED = [6, 7, 8, 4, 2, 0, 5, 3, 1];

/** Deeptamsa of planets: Sun, Moon, Mars, Mercury, Jupiter, Venus, Saturn */
export const DEEPTAMSA_OF_PLANETS = [15, 12, 8, 7, 9, 7, 9];

// ============================================================================
// TYPES
// ============================================================================

/**
 * House-planet chart: array of 12 strings where each string contains
 * planet IDs separated by '/', e.g. ['0', '1/5', '', 'L/3', ...]
 * Index 0 = Aries, Index 11 = Pisces.
 */
export type HousePlanetDict = string[];

/**
 * Planet position entry for tajaka calculations.
 * Index 0 is Lagna ('L'), index 1+ are planets (planet index + 1).
 * Each entry: [identifier, [rasi, longitude_within_rasi]]
 */
export type TajakaPlanetPosition = [string | number, [number, number]];

/** Result of aspect calculations: [aspected houses, aspected planets] */
export type AspectResult = [number[], string[]];

// ============================================================================
// HELPERS
// ============================================================================

/**
 * Convert house-planet chart to planet-to-house dictionary.
 * Python: utils.get_planet_to_house_dict_from_chart
 */
export const getPlanetToHouseDictFromChart = (
    chart: HousePlanetDict
): Record<string, number> => {
    const result: Record<string, number> = {};
    for (let h = 0; h < 12; h++) {
        if (chart[h] === '') continue;
        const planets = chart[h].split('/');
        for (const p of planets) {
            if (p.trim() !== '') {
                result[p.trim()] = h;
            }
        }
    }
    return result;
};

/**
 * Extract aspected planets from houses in the chart.
 */
const getAspectedPlanetsFromHouses = (
    housePlanetDict: HousePlanetDict,
    aspectedHouses: number[]
): string[] => {
    const aspectedPlanets: string[] = [];
    for (const h of aspectedHouses) {
        if (housePlanetDict[h] != null && housePlanetDict[h] !== '') {
            const parts = housePlanetDict[h].split('/');
            for (const p of parts) {
                if (p.trim() !== '') {
                    aspectedPlanets.push(p.trim());
                }
            }
        }
    }
    return aspectedPlanets;
};

/**
 * Get the deeptamsa range for a planet at a given longitude within rasi.
 * Python: utils.deeptaamsa_range_of_planet
 */
export const deeptamsaRangeOfPlanet = (
    planet: number,
    planetLongitudeWithinRasi: number
): [number, number] => {
    const d = DEEPTAMSA_OF_PLANETS[planet] ?? 0;
    return [
        planetLongitudeWithinRasi - d,
        planetLongitudeWithinRasi + d,
    ];
};

// ============================================================================
// KENDRA / PANAPARA / APOKLIMA
// ============================================================================

/** Kendras (1st, 4th, 7th, 10th from ascendant house) */
export const kendras = (ascHouse: number): number[] =>
    [1, 4, 7, 10].map(h => (ascHouse + h - 1) % 12);

/** Panaparas (2nd, 5th, 8th, 11th from ascendant house) */
export const panaparas = (ascHouse: number): number[] =>
    [2, 5, 8, 11].map(h => (ascHouse + h - 1) % 12);

/** Apoklimas (3rd, 6th, 9th, 12th from ascendant house) */
export const apoklimas = (ascHouse: number): number[] =>
    [3, 6, 9, 12].map(h => (ascHouse + h - 1) % 12);

// ============================================================================
// MUNTHA HOUSE
// ============================================================================

/**
 * Muntha house at x years after birth is xth house from Lagna.
 * For example at 51st year, 50th house (i.e. 4x12+2 = 2nd house) from lagna.
 */
export const munthaHouse = (ascendantHouse: number, years: number): number =>
    (ascendantHouse + years) % 12;

// ============================================================================
// TAJAKA ASPECTS OF RAASI
// ============================================================================

/**
 * Trinal aspects of the raasi (5th and 9th houses from raasi).
 * Strong benefic aspect.
 */
// @parity: py=trinal_aspects_of_the_raasi
export const trinalAspectsOfTheRaasi = (
    housePlanetDict: HousePlanetDict,
    raasi: number
): AspectResult => {
    const aspectedHouses = [(raasi + 5 - 1) % 12, (raasi + 9 - 1) % 12];
    const aspectedPlanets = getAspectedPlanetsFromHouses(housePlanetDict, aspectedHouses);
    return [aspectedHouses, aspectedPlanets];
};

/**
 * Trinal aspects of the planet (strong benefic aspect).
 */
// @parity: py=trinal_aspects_of_the_planet
export const trinalAspectsOfThePlanet = (
    housePlanetDict: HousePlanetDict,
    planet: string | number
): AspectResult => {
    const pToH = getPlanetToHouseDictFromChart(housePlanetDict);
    const planetHouse = pToH[String(planet)];
    if (planetHouse == null) return [[], []];
    return trinalAspectsOfTheRaasi(housePlanetDict, planetHouse);
};

/**
 * Sextile aspects of the raasi (3rd and 11th houses from raasi).
 * Weak benefic aspect.
 */
// @parity: py=sextile_aspects_of_the_raasi
export const sextileAspectsOfTheRaasi = (
    housePlanetDict: HousePlanetDict,
    raasi: number
): AspectResult => {
    const aspectedHouses = [(raasi + 3 - 1) % 12, (raasi + 11 - 1) % 12];
    const aspectedPlanets = getAspectedPlanetsFromHouses(housePlanetDict, aspectedHouses);
    return [aspectedHouses, aspectedPlanets];
};

/**
 * Sextile aspects of the planet (weak benefic aspect).
 */
// @parity: py=sextile_aspects_of_the_planet
export const sextileAspectsOfThePlanet = (
    housePlanetDict: HousePlanetDict,
    planet: string | number
): AspectResult => {
    const pToH = getPlanetToHouseDictFromChart(housePlanetDict);
    const planetHouse = pToH[String(planet)];
    if (planetHouse == null) return [[], []];
    return sextileAspectsOfTheRaasi(housePlanetDict, planetHouse);
};

/**
 * Square aspects of the raasi (4th and 10th houses from raasi).
 * Weak malefic aspect.
 */
// @parity: py=square_aspects_of_the_raasi
export const squareAspectsOfTheRaasi = (
    housePlanetDict: HousePlanetDict,
    raasi: number
): AspectResult => {
    const aspectedHouses = [(raasi + 4 - 1) % 12, (raasi + 10 - 1) % 12];
    const aspectedPlanets = getAspectedPlanetsFromHouses(housePlanetDict, aspectedHouses);
    return [aspectedHouses, aspectedPlanets];
};

/**
 * Square aspects of the planet (weak malefic aspect).
 */
// @parity: py=square_aspects_of_the_planet
export const squareAspectsOfThePlanet = (
    housePlanetDict: HousePlanetDict,
    planet: string | number
): AspectResult => {
    const pToH = getPlanetToHouseDictFromChart(housePlanetDict);
    const planetHouse = pToH[String(planet)];
    if (planetHouse == null) return [[], []];
    return squareAspectsOfTheRaasi(housePlanetDict, planetHouse);
};

// ============================================================================
// BENEFIC ASPECTS
// ============================================================================

/**
 * Benefic aspects of the raasi = trinal + sextile aspects.
 */
// @parity: py=benefic_aspects_of_the_raasi
export const beneficAspectsOfTheRaasi = (
    housePlanetDict: HousePlanetDict,
    raasi: number
): AspectResult => {
    const [trH, trP] = trinalAspectsOfTheRaasi(housePlanetDict, raasi);
    const [sxH, sxP] = sextileAspectsOfTheRaasi(housePlanetDict, raasi);
    return [trH.concat(sxH), trP.concat(sxP)];
};

/**
 * Benefic aspects of the planet = trinal + sextile aspects.
 */
// @parity: py=benefic_aspects_of_the_planet
export const beneficAspectsOfThePlanet = (
    housePlanetDict: HousePlanetDict,
    planet: string | number
): AspectResult => {
    const [trH, trP] = trinalAspectsOfThePlanet(housePlanetDict, planet);
    const [sxH, sxP] = sextileAspectsOfThePlanet(housePlanetDict, planet);
    return [trH.concat(sxH), trP.concat(sxP)];
};

/**
 * Return true if planet has benefic aspect on the given house.
 */
// @parity: py=planet_has_benefic_aspect_on_house
export const planetHasBeneficAspectOnHouse = (
    housePlanetDict: HousePlanetDict,
    planet: string | number,
    house: number
): boolean => {
    const [bh] = beneficAspectsOfThePlanet(housePlanetDict, planet);
    return bh.includes(house);
};

// ============================================================================
// SEMI-SEXTILE / NEUTRAL ASPECTS
// ============================================================================

/**
 * Semi-sextile aspects of the raasi (2nd and 12th houses from raasi).
 */
// @parity: py=semi_sextile_aspects_of_the_raasi
export const semiSextileAspectsOfTheRaasi = (
    housePlanetDict: HousePlanetDict,
    raasi: number
): AspectResult => {
    const aspectedHouses = [(raasi + 2 - 1) % 12, (raasi + 12 - 1) % 12];
    const aspectedPlanets = getAspectedPlanetsFromHouses(housePlanetDict, aspectedHouses);
    return [aspectedHouses, aspectedPlanets];
};

/**
 * Semi-sextile aspects of the planet (neutral aspect).
 */
// @parity: py=semi_sextile_aspects_of_the_planet
export const semiSextileAspectsOfThePlanet = (
    housePlanetDict: HousePlanetDict,
    planet: string | number
): AspectResult => {
    const pToH = getPlanetToHouseDictFromChart(housePlanetDict);
    const planetHouse = pToH[String(planet)];
    if (planetHouse == null) return [[], []];
    return semiSextileAspectsOfTheRaasi(housePlanetDict, planetHouse);
};

/**
 * Neutral aspects of the raasi (same as semi-sextile).
 */
// @parity: py=neutral_aspects_of_the_raasi
export const neutralAspectsOfTheRaasi = semiSextileAspectsOfTheRaasi;

/**
 * Neutral aspects of the planet (same as semi-sextile).
 */
// @parity: py=neutral_aspects_of_the_planet
export const neutralAspectsOfThePlanet = semiSextileAspectsOfThePlanet;

// ============================================================================
// OPPOSITION ASPECTS
// ============================================================================

/**
 * Opposition aspects of the raasi (7th house from raasi).
 * Strong malefic aspect.
 */
// @parity: py=opposition_aspects_of_the_raasi
export const oppositionAspectsOfTheRaasi = (
    housePlanetDict: HousePlanetDict,
    raasi: number
): AspectResult => {
    const aspectedHouses = [(raasi + 7 - 1) % 12];
    const aspectedPlanets = getAspectedPlanetsFromHouses(housePlanetDict, aspectedHouses);
    return [aspectedHouses, aspectedPlanets];
};

/**
 * Opposition aspects of the planet (strong malefic aspect).
 */
// @parity: py=opposition_aspects_of_the_planet
export const oppositionAspectsOfThePlanet = (
    housePlanetDict: HousePlanetDict,
    planet: string | number
): AspectResult => {
    const pToH = getPlanetToHouseDictFromChart(housePlanetDict);
    const planetHouse = pToH[String(planet)];
    if (planetHouse == null) return [[], []];
    return oppositionAspectsOfTheRaasi(housePlanetDict, planetHouse);
};

// ============================================================================
// CONJUNCTION ASPECTS
// ============================================================================

/**
 * Conjunction aspects of the raasi (same house, excluding the planet itself).
 */
// @parity: py=conjunction_aspects_of_the_raasi
export const conjunctionAspectsOfTheRaasi = (
    housePlanetDict: HousePlanetDict,
    raasi: number
): AspectResult => {
    const pToH = getPlanetToHouseDictFromChart(housePlanetDict);
    // Find the first planet in this raasi
    const planet = Object.keys(pToH).find(k => pToH[k] === raasi) ?? '';
    const aspectedHouses = [raasi];
    const aspectedPlanets: string[] = [];
    if (housePlanetDict[raasi] !== '') {
        const parts = housePlanetDict[raasi].replace(String(planet), '').split('/');
        for (const p of parts) {
            if (p.trim() !== '') {
                aspectedPlanets.push(p.trim());
            }
        }
    }
    return [aspectedHouses, aspectedPlanets];
};

/**
 * Conjunction aspects of the planet (same house, strong malefic aspect).
 */
// @parity: py=conjunction_aspects_of_the_planet
export const conjunctionAspectsOfThePlanet = (
    housePlanetDict: HousePlanetDict,
    planet: string | number
): AspectResult => {
    const pToH = getPlanetToHouseDictFromChart(housePlanetDict);
    const planetHouse = pToH[String(planet)];
    if (planetHouse == null) return [[], []];
    // Python delegates to conjunction_aspects_of_the_raasi, which excludes the
    // FIRST planet found in the house (not necessarily the queried planet).
    // We replicate that quirk for parity.
    return conjunctionAspectsOfTheRaasi(housePlanetDict, planetHouse);
};

// ============================================================================
// MALEFIC ASPECTS
// ============================================================================

/**
 * Malefic aspects of the raasi = square + conjunction + opposition.
 */
// @parity: py=malefic_aspects_of_the_raasi
export const maleficAspectsOfTheRaasi = (
    housePlanetDict: HousePlanetDict,
    raasi: number
): AspectResult => {
    const [sqH, sqP] = squareAspectsOfTheRaasi(housePlanetDict, raasi);
    const [coH, coP] = conjunctionAspectsOfTheRaasi(housePlanetDict, raasi);
    const [opH, opP] = oppositionAspectsOfTheRaasi(housePlanetDict, raasi);
    return [
        sqH.concat(coH, opH),
        sqP.concat(coP, opP),
    ];
};

/**
 * Malefic aspects of the planet = square + conjunction + opposition.
 */
// @parity: py=malefic_aspects_of_the_planet
export const maleficAspectsOfThePlanet = (
    housePlanetDict: HousePlanetDict,
    planet: string | number
): AspectResult => {
    const [sqH, sqP] = squareAspectsOfThePlanet(housePlanetDict, planet);
    const [coH, coP] = conjunctionAspectsOfThePlanet(housePlanetDict, planet);
    const [opH, opP] = oppositionAspectsOfThePlanet(housePlanetDict, planet);
    return [
        sqH.concat(coH, opH),
        sqP.concat(coP, opP),
    ];
};

/**
 * Return true if planet has malefic aspect on the given house.
 */
// @parity: py=planet_has_malefic_aspect_on_house
export const planetHasMaleficAspectOnHouse = (
    housePlanetDict: HousePlanetDict,
    planet: string | number,
    house: number
): boolean => {
    const [bh] = maleficAspectsOfThePlanet(housePlanetDict, planet);
    return bh.includes(house);
};

// ============================================================================
// COMBINED ASPECT CHECKS
// ============================================================================

/**
 * Return true if planet1 and planet2 have benefic aspects on each other.
 */
// @parity: py=planets_have_benefic_aspects
export const planetsHaveBeneficAspects = (
    housePlanetDict: HousePlanetDict,
    planet1: number,
    planet2: number
): boolean => {
    return beneficAspectsOfThePlanet(housePlanetDict, planet1)[1]
        .includes(String(planet2));
};

/**
 * Return true if planet1 and planet2 have malefic aspects on each other.
 */
// @parity: py=planets_have_malefic_aspects
export const planetsHaveMaleficAspects = (
    housePlanetDict: HousePlanetDict,
    planet1: number,
    planet2: number
): boolean => {
    return maleficAspectsOfThePlanet(housePlanetDict, planet1)[1]
        .includes(String(planet2));
};

/**
 * Return true if planet1 and planet2 have neutral aspects on each other.
 */
// @parity: py=planets_have_neutral_aspects
export const planetsHaveNeutralAspects = (
    housePlanetDict: HousePlanetDict,
    planet1: number,
    planet2: number
): boolean => {
    return neutralAspectsOfThePlanet(housePlanetDict, planet1)[1]
        .includes(String(planet2));
};

/**
 * Return true if planet1 and planet2 have ANY aspect on each other.
 */
// @parity: py=planets_have_aspects
export const planetsHaveAspects = (
    housePlanetDict: HousePlanetDict,
    planet1: number,
    planet2: number
): boolean => {
    const chk1 = planetsHaveBeneficAspects(housePlanetDict, planet1, planet2);
    const chk2 = planetsHaveMaleficAspects(housePlanetDict, planet1, planet2);
    const chk3 = planetsHaveNeutralAspects(housePlanetDict, planet1, planet2);
    return chk1 || chk2 || chk3;
};

/**
 * Get all aspect pairs from a chart. Returns map of planet -> list of aspected planets.
 */
// @parity: py=planet_aspects_from_chart
export const planetAspectsFromChart = (
    chart: HousePlanetDict
): Record<number, number[]> => {
    const planetAspects: Record<number, number[]> = {};
    for (let k = 0; k < 9; k++) {
        planetAspects[k] = [];
    }
    for (let planet1 = 0; planet1 < 9; planet1++) {
        for (let planet2 = 0; planet2 < 9; planet2++) {
            if (planetsHaveAspects(chart, planet1, planet2)) {
                planetAspects[planet1].push(planet2);
            }
        }
    }
    return planetAspects;
};

// ============================================================================
// ALL ASPECTS
// ============================================================================

/**
 * Return all (benefic, malefic, neutral) aspected houses and planets of the raasi.
 */
// @parity: py=aspects_of_the_raasi
export const aspectsOfTheRaasi = (
    housePlanetDict: HousePlanetDict,
    raasi: number
): AspectResult => {
    const [baH, baP] = beneficAspectsOfTheRaasi(housePlanetDict, raasi);
    const [maH, maP] = maleficAspectsOfTheRaasi(housePlanetDict, raasi);
    const [naH, naP] = neutralAspectsOfTheRaasi(housePlanetDict, raasi);
    return [
        baH.concat(maH, naH),
        baP.concat(maP, naP),
    ];
};

/**
 * Return all (benefic, malefic, neutral) aspected houses and planets of the planet.
 */
// @parity: py=aspects_of_the_planet
export const aspectsOfThePlanet = (
    housePlanetDict: HousePlanetDict,
    planet: string | number
): AspectResult => {
    const [baH, baP] = beneficAspectsOfThePlanet(housePlanetDict, planet);
    const [maH, maP] = maleficAspectsOfThePlanet(housePlanetDict, planet);
    const [naH, naP] = neutralAspectsOfThePlanet(housePlanetDict, planet);
    return [
        baH.concat(maH, naH),
        baP.concat(maP, naP),
    ];
};

// ============================================================================
// DEEPTAMSA & APPROACHING CHECKS
// ============================================================================

/**
 * Check if two planets are within their deeptamsa.
 * @returns [isWithin, ithasalaType] where ithasalaType:
 *   1 = Varthamaana ithasala
 *   2 = Poorna ithasala
 *   3 = Bhavishya ithasala
 */
// @parity: py=both_planets_within_their_deeptamsa
export const bothPlanetsWithinTheirDeeptamsa = (
    planetPositions: TajakaPlanetPosition[],
    planet1: number,
    planet2: number
): [boolean, number | null] => {
    const planet1Long = planetPositions[planet1 + 1][1][1];
    const planet2Long = planetPositions[planet2 + 1][1][1];
    let ithasalaType: number | null = null;

    const [p1Start, p1End] = deeptamsaRangeOfPlanet(planet1, planet1Long);
    const [p2Start, p2End] = deeptamsaRangeOfPlanet(planet2, planet2Long);

    // Check if planet1 is within planet2's deeptamsa range
    const chk1 = planet1Long >= p2Start && planet1Long <= p2End;
    let chk1_1 = false;
    if (!chk1) {
        // Check for bhavishya ithasala
        chk1_1 = Math.abs(planet1Long - p2Start) <= 1.0 ||
                 Math.abs(planet1Long - p2End) <= 1.0;
    }

    // Check if planet2 is within planet1's deeptamsa range
    const chk2 = planet2Long >= p1Start && planet2Long <= p1End;
    let chk2_1 = false;
    if (!chk2) {
        // Check for bhavishya ithasala
        chk2_1 = Math.abs(planet2Long - p1Start) <= 1.0 ||
                 Math.abs(planet2Long - p1End) <= 1.0;
    }

    let ithasala = chk1 && chk2;
    if (ithasala) {
        ithasalaType = 1; // Varthamaana
    } else if ((chk1 && chk2_1) || (chk2 && chk1_1)) {
        ithasalaType = 3; // Bhavishya
        ithasala = true;
    }

    if (Math.abs(planet1Long - planet2Long) <= 1.0) {
        ithasalaType = 2; // Poorna ithasala
    }

    return [ithasala, ithasalaType];
};

/**
 * Check if two planets are approaching each other.
 * The faster planet should be less advanced (lower longitude in rasi).
 */
// @parity: py=both_planets_approaching
export const bothPlanetsApproaching = (
    planetPositions: TajakaPlanetPosition[],
    planet1: number,
    planet2: number
): boolean => {
    const planet1Long = planetPositions[planet1 + 1][1][1];
    const planet2Long = planetPositions[planet2 + 1][1][1];

    // Determine which planet is faster by speed order
    let fasterPlanet = planet1;
    if (ORDER_OF_PLANETS_BY_SPEED.indexOf(planet1) <
        ORDER_OF_PLANETS_BY_SPEED.indexOf(planet2)) {
        fasterPlanet = planet2;
    }

    // Determine which planet is more advanced (higher longitude within rasi)
    let advancedPlanet = planet1;
    if (planet1Long < planet2Long) {
        advancedPlanet = planet2;
    }

    // Approaching if: faster planet is less advanced than the other
    const chk3_1 = (advancedPlanet === planet2) && (fasterPlanet === planet1);
    const chk3_2 = (advancedPlanet === planet1) && (fasterPlanet === planet2);
    return chk3_1 || chk3_2;
};

// ============================================================================
// TAJAKA CHART CASTING (Annual / Monthly / Sixty-Hour / Lord of Year & Month)
// ============================================================================

/** Format fractional hours as HH:MM:SS (24h, matching Python utils.to_dms default) */
function formatHoursToDms24(hours: number): string {
    let d = Math.trunc(hours);
    const mins = (hours - d) * 60;
    let m = Math.trunc(mins);
    const ss = (mins - m) * 60;
    let s = Math.round(ss);
    let nextDay = '';
    if (d > 23) {
        const q = Math.floor(d / 24);
        d = d % 24;
        if (q > 0) nextDay = ` (+${q})`;
    } else if (d < 0) {
        const q = Math.floor(Math.abs(d) / 24) + 1;
        d = Math.abs(d) % 24;
        m = Math.abs(m);
        s = Math.abs(s);
        if (q > 0) nextDay = ` (-${q})`;
    }
    if (s === 60) {
        m += 1;
        s = 0;
    }
    if (m === 60) {
        d += 1;
        m = 0;
    }
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(d)}:${pad(m)}:${pad(s)}${nextDay}`;
}

/** Convert JD to [year, month, day, fractionalHours] matching Python jd_to_gregorian */
function jdToYmdHours(jd: number): [number, number, number, number] {
    const { date, time } = julianDayToGregorian(jd);
    const fh = time.hour + time.minute / 60 + time.second / 3600;
    return [date.year, date.month, date.day, fh];
}

/** Compute divisional chart planet positions in Python tuple shape [['L',[r,l]], [0,[r,l]], ...] */
async function getTajakaChartAsync(
    jd: number,
    place: Place,
    divisionalChartFactor: number = 1
): Promise<{ tuples: TajakaPlanetPosition[]; objects: PlanetPosition[] }> {
    const ascLong = await ascendantAsync(jd, place);
    const d1: PlanetPosition[] = [
        { planet: -1, rasi: Math.floor(ascLong / 30), longitude: ascLong % 30 },
    ];
    for (let planet = 0; planet <= 8; planet++) {
        const lon = getPlanetLongitude(jd, place, planet);
        d1.push({ planet, rasi: Math.floor(lon / 30), longitude: lon % 30 });
    }
    const objects = divisionalChartFactor > 1 ? getDivisionalChart(d1, divisionalChartFactor) : d1;
    const tuples: TajakaPlanetPosition[] = objects.map((p) => [
        p.planet === -1 ? 'L' : p.planet,
        [p.rasi, p.longitude],
    ]);
    return { tuples, objects };
}

/**
 * Create Tajaka Annual Chart (Varsha Pravesha) at `years` after birth.
 * Python: annual_chart(jd_at_dob, place, divisional_chart_factor=1, years=1)
 */
// @parity: py=annual_chart
export async function annualChartAsync(
    jdAtDob: number,
    place: Place,
    divisionalChartFactor: number = 1,
    years: number = 1
): Promise<[TajakaPlanetPosition[], [[number, number, number], string]]> {
    const jdYears = await nextSolarDateAsync(jdAtDob, place, years);
    const [y, m, d, fh] = jdToYmdHours(jdYears);
    const { tuples } = await getTajakaChartAsync(jdYears, place, divisionalChartFactor);
    return [tuples, [[y, m, d], formatHoursToDms24(fh)]];
}

/**
 * Alias for annualChartAsync.
 * Python: varsha_pravesh(jd_at_dob, place, divisional_chart_factor=1, years=1)
 */
// @parity: py=varsha_pravesh
export async function varshaPraveshAsync(
    jdAtDob: number,
    place: Place,
    divisionalChartFactor: number = 1,
    years: number = 1
): Promise<[TajakaPlanetPosition[], [[number, number, number], string]]> {
    return annualChartAsync(jdAtDob, place, divisionalChartFactor, years);
}

/**
 * Create approximate Tajaka Annual Chart using book Table 71 + solar correction.
 * Python: annual_chart_approximate(dob, tob, place, divisional_chart_factor=1, years=1)
 */
// @parity: py=annual_chart_approximate
export async function annualChartApproximateAsync(
    dob: DateLike,
    tob: TimeLike,
    place: Place,
    divisionalChartFactor: number = 1,
    years: number = 1
): Promise<[TajakaPlanetPosition[], [[number, number, number], string]]> {
    const jdAtDob = julianDayNumber(dob, tob);
    const { tuples: natalChart } = await getTajakaChartAsync(jdAtDob, place, divisionalChartFactor);
    const natalSolarLong = natalChart[1][1][0] * 30 + natalChart[1][1][1];
    const tobTuple: [number, number, number] = Array.isArray(tob)
        ? tob
        : [tob.hour, tob.minute, tob.second];
    const jdYears = nextAnnualSolarDateApproximate(dob, tobTuple, years);
    const { tuples: cht } = await getTajakaChartAsync(jdYears, place, divisionalChartFactor);
    const yearsSolarLong = cht[1][1][0] * 30 + cht[1][1][1];
    const solarLongDiff = natalSolarLong - yearsSolarLong;
    const solarLongCorrection = (solarLongDiff * YEAR_VALUE) / 360.0;
    const jdYearsCorrected = jdYears + solarLongCorrection;
    const [yc, mc, dc, fhc] = jdToYmdHours(jdYearsCorrected);
    const { tuples: correctedChart } = await getTajakaChartAsync(
        jdYearsCorrected,
        place,
        divisionalChartFactor
    );
    return [correctedChart, [[yc, mc, dc], formatHoursToDms24(fhc)]];
}

/**
 * Create Tajaka Monthly Chart (Maasa Pravesha).
 * Python: monthly_chart(jd_at_dob, place, divisional_chart_factor=1, years=1, months=1)
 */
// @parity: py=monthly_chart
export async function monthlyChartAsync(
    jdAtDob: number,
    place: Place,
    divisionalChartFactor: number = 1,
    years: number = 1,
    months: number = 1
): Promise<[TajakaPlanetPosition[], [[number, number, number], string]]> {
    const mVal = months < 1 || months > 12 ? 1 : months;
    const jdYears = await nextSolarDateAsync(jdAtDob, place, years, mVal);
    const [y, m, d, fh] = jdToYmdHours(jdYears);
    const { tuples } = await getTajakaChartAsync(jdYears, place, divisionalChartFactor);
    return [tuples, [[y, m, d], formatHoursToDms24(fh)]];
}

/**
 * Alias for monthlyChartAsync.
 * Python: maasa_pravesh(jd_at_dob, place, divisional_chart_factor=1, years=1, months=1)
 */
// @parity: py=maasa_pravesh
export async function maasaPraveshAsync(
    jdAtDob: number,
    place: Place,
    divisionalChartFactor: number = 1,
    years: number = 1,
    months: number = 1
): Promise<[TajakaPlanetPosition[], [[number, number, number], string]]> {
    return monthlyChartAsync(jdAtDob, place, divisionalChartFactor, years, months);
}

/**
 * Create Tajaka Sixty-Hour Chart (Sashti Hora Pravesha).
 * Python: sixty_hour_chart(jd_at_dob, place, divisional_chart_factor=1, years=1, months=1, sixty_hour_count=1)
 */
// @parity: py=sixty_hour_chart
export async function sixtyHourChartAsync(
    jdAtDob: number,
    place: Place,
    divisionalChartFactor: number = 1,
    years: number = 1,
    months: number = 1,
    sixtyHourCount: number = 1
): Promise<[TajakaPlanetPosition[], [[number, number, number], string]]> {
    const jdYears = await nextSolarDateAsync(jdAtDob, place, years, months, sixtyHourCount);
    const [y, m, d, fh] = jdToYmdHours(jdYears);
    const { tuples } = await getTajakaChartAsync(jdYears, place, divisionalChartFactor);
    return [tuples, [[y, m, d], formatHoursToDms24(fh)]];
}

function getHousePlanetListFromTajakaObjects(objects: PlanetPosition[]): HousePlanetDict {
    const houses: HousePlanetDict = Array.from({ length: 12 }, () => '');
    for (const p of objects) {
        const label = p.planet === -1 ? 'L' : String(p.planet);
        houses[p.rasi] = houses[p.rasi] ? `${houses[p.rasi]}/${label}` : label;
    }
    return houses;
}

function getLordCandidates(
    objects: PlanetPosition[],
    yearsFromDob: number,
    natalLagnaHouse: number,
    nightTimeBirth: boolean
): number[] {
    const pToH: Record<number | string, number> = {};
    for (const p of objects) {
        pToH[p.planet === -1 ? 'L' : p.planet] = p.rasi;
    }
    const candidates: number[] = [];
    if (nightTimeBirth) {
        candidates.push(getHouseOwnerFromPlanetPositions(objects, pToH[1]!));
    } else {
        candidates.push(getHouseOwnerFromPlanetPositions(objects, pToH[0]!));
    }
    candidates.push(getHouseOwnerFromPlanetPositions(objects, natalLagnaHouse));
    const ascHouse = pToH['L']!;
    const mHouse = munthaHouse(ascHouse, yearsFromDob);
    candidates.push(getHouseOwnerFromPlanetPositions(objects, mHouse));
    candidates.push(getHouseOwnerFromPlanetPositions(objects, ascHouse));
    candidates.push(
        nightTimeBirth ? TRI_RASI_NIGHTTIME_LORDS[ascHouse]! : TRI_RASI_DAYTIME_LORDS[ascHouse]!
    );
    // Remove duplicates preserving first-seen order
    return Array.from(new Set(candidates));
}

async function getTheLordOfTajakaChartAsync(
    jd: number,
    place: Place,
    candidates: number[]
): Promise<number> {
    const { objects } = await getTajakaChartAsync(jd, place, 1);
    const hToP = getHousePlanetListFromTajakaObjects(objects);
    const ascHouse = objects[0]!.rasi;

    let shortlisted = candidates.filter((c) => planetHasBeneficAspectOnHouse(hToP, c, ascHouse));
    if (shortlisted.length === 1) return shortlisted[0]!;

    if (shortlisted.length === 0) {
        shortlisted = candidates.filter((c) => planetHasMaleficAspectOnHouse(hToP, c, ascHouse));
    }
    if (shortlisted.length === 1) return shortlisted[0]!;

    const pvb = await panchaVargeeyaBalaFromJd(jd, place);
    const pvbc = candidates.map((c) => pvb[c] ?? 0);
    const pvbMax = Math.max(...pvbc);
    if (pvbMax > PANCHA_VARGEEYA_BALA_STRENGTH_THRESHOLD) {
        // Match Python's exact index selection: pvbc.index(pvb_max)
        return pvbc.indexOf(pvbMax);
    }
    return candidates[0]!;
}

/**
 * Get the Lord of the Year (Varshesha) for the Tajaka annual chart.
 * Python: lord_of_the_year(jd_at_dob, place, years_from_dob)
 */
// @parity: py=lord_of_the_year
export async function lordOfTheYearAsync(
    jdAtDob: number,
    place: Place,
    yearsFromDob: number
): Promise<number> {
    const { objects: natalObjects } = await getTajakaChartAsync(jdAtDob, place, 1);
    const natalLagnaHouse = natalObjects[0]!.rasi;
    const jdAtYears = jdAtDob + yearsFromDob * YEAR_VALUE;
    const [, , , tobHrs] = jdToYmdHours(jdAtYears);
    const sr = await sunriseAsync(jdAtYears, place);
    const ss = await sunsetAsync(jdAtYears, place);
    const nightTimeBirth = tobHrs > ss.localTime || tobHrs < sr.localTime;
    const { objects: annualObjects } = await getTajakaChartAsync(jdAtYears, place, 1);
    const candidates = getLordCandidates(annualObjects, yearsFromDob, natalLagnaHouse, nightTimeBirth);
    return getTheLordOfTajakaChartAsync(jdAtYears, place, candidates);
}

/**
 * Get the Lord of the Month (Masesha) for the Tajaka monthly chart.
 * Python: lord_of_the_month(jd_at_dob, place, years_from_dob, months_from_dob)
 */
// @parity: py=lord_of_the_month
export async function lordOfTheMonthAsync(
    jdAtDob: number,
    place: Place,
    yearsFromDob: number,
    monthsFromDob: number
): Promise<number> {
    const { objects: natalObjects } = await getTajakaChartAsync(jdAtDob, place, 1);
    const natalLagnaHouse = natalObjects[0]!.rasi;
    const lordOfYear = await lordOfTheYearAsync(jdAtDob, place, yearsFromDob);
    const jdAtYears = jdAtDob + (yearsFromDob + monthsFromDob / 12.0) * YEAR_VALUE;
    const [, , , tobHrs] = jdToYmdHours(jdAtYears);
    const sr = await sunriseAsync(jdAtYears, place);
    const ss = await sunsetAsync(jdAtYears, place);
    const nightTimeBirth = tobHrs > ss.localTime || tobHrs < sr.localTime;
    const { objects: monthlyObjects } = await getTajakaChartAsync(jdAtYears, place, 1);
    const candidates = getLordCandidates(
        monthlyObjects,
        yearsFromDob,
        natalLagnaHouse,
        nightTimeBirth
    );
    candidates.push(lordOfYear);
    return getTheLordOfTajakaChartAsync(jdAtYears, place, candidates);
}
