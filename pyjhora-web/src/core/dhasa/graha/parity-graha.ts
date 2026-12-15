/**
 * 1:1 Python parity adapters for Graha Dhasa modules.
 *
 * Keeps existing TypeScript UI/structured APIs intact while exposing exact
 * Python-signature/output functions for cross-language parity verification.
 */

import {
  ASCENDANT_SYMBOL,
  SIDEREAL_YEAR,
} from '../../constants';
const HUMAN_LIFE_SPAN_NARAYANA = 120;
import {
  getDivisionalChart,
  getHousePlanetListFromPositions,
  orderPlanetsFromKendrasOfRaasi,
  beneficsAndMalefics,
  type PlanetPosition,
} from '../../horoscope/charts';
import {
  getCharaKarakas,
  getHouseOwnerFromPlanetPositions,
  getPlanetToHouseDict,
  getStrongerPlanetFromPositions,
} from '../../horoscope/house';
import {
  karana as drikKarana,
  nextSolarDate,
  sunrise,
  sunset,
  tithiUsingPlanetSpeed,
} from '../../panchanga/drik';
import type { Place } from '../../types';
import { type DateLike, type TimeLike } from '../../utils/julian';
import {
  dobTobToJd,
  getDivisionalPositionsWithAsc,
  pyFormatJd,
  pyRound,
} from '../parity-helpers';
import { resolveStartingPlanetLongitudeSync } from './special-planet-helper';
import { applicabilityCheckPy as ashtottariApplicabilityCheckPy } from './ashtottari';
import {
  amsayu,
  lagnaLongevity,
  nisargayu,
  pindayu,
  strongerOfLagnaSunMoon,
  chakrapataHarana,
  chakrapataHaranaSanthanam,
  astangataHarana,
  shatruKshetraHarana,
  krurodayaHarana,
} from './aayu';
import {
  bhavaHousesAsync,
  planetsInRetrograde,
} from '../../horoscope/charts';
import {
  HOUSE_STRENGTHS_OF_PLANETS,
  STRENGTH_EXALTED,
  STRENGTH_OWN_SIGN,
} from '../../constants';

type DhasaRow =
  | [number | string, number | string, string, number]
  | [number | string, string, number];

function pyMod(a: number, m: number): number {
  return ((a % m) + m) % m;
}

function getFractionPy(startTimeHrs: number, endTimeHrs: number, birthTimeHrs: number): number {
  let tl = endTimeHrs - startTimeHrs;
  if (startTimeHrs < 0) {
    tl = Math.trunc(Math.abs(startTimeHrs) / 24 + 1) * 24 + endTimeHrs - Math.abs(startTimeHrs);
  }
  return Math.min((endTimeHrs - birthTimeHrs) / tl, 1.0);
}

/** Normalize PlanetPosition[] whether passed as raw Python tuples or native TS objects. */
function normalizePositions(positions: unknown[]): PlanetPosition[] {
  return positions.map((item) => {
    if (Array.isArray(item)) {
      const [p, [rasi, longitude]] = item as [number | string, [number, number]];
      return {
        planet: p === ASCENDANT_SYMBOL || p === 'L' ? -1 : Number(p),
        rasi: Number(rasi),
        longitude: Number(longitude),
      };
    }
    return item as PlanetPosition;
  });
}

// ============================================================================
// SHARED NAKSHATRA CONDITIONAL DHASA ENGINE
// ============================================================================

interface NakshatraDhasaConfig {
  lords: Array<[number, number]>; // ordered [lord, years]
  seedLord: number;
  countDirection: 1 | -1;
  defaultCycles: number;
  defaultSeedStar: number;
  starGroups?: Array<[number, number]>; // shastihayani: [lord, starCount]
  applyTribhagiToDuration?: boolean; // false for yogini (Python quirk)
  roundDuration?: boolean; // false for yogini
}

function nextAdhipatiFromOrder(order: number[], lord: number, dirn = 1): number {
  const idx = order.indexOf(lord);
  return order[pyMod(idx + dirn, order.length)]!;
}

function buildDhasaDict(cfg: NakshatraDhasaConfig, seedStar: number): Map<number, number[]> {
  const map = new Map<number, number[]>();
  const order = cfg.lords.map(([l]) => l);
  for (const l of order) map.set(l, []);

  if (cfg.starGroups) {
    let nak = seedStar;
    for (const [lord, count] of cfg.starGroups) {
      for (let i = 0; i < count; i++) {
        map.get(lord)!.push(nak);
        nak = (nak + 1) % 28;
      }
    }
    return map;
  }

  let nak = seedStar - 1;
  let lordIdx = order.indexOf(cfg.seedLord);
  for (let i = 0; i < 27; i++) {
    const lord = order[lordIdx]!;
    map.get(lord)!.push(nak + 1);
    nak = pyMod(nak + cfg.countDirection, 27);
    lordIdx = pyMod(lordIdx + 1, order.length);
  }
  return map;
}

function antardhasaOrder(order: number[], dhasaLord: number, antardhasaOption = 1): number[] {
  let lord = dhasaLord;
  if (antardhasaOption === 3 || antardhasaOption === 4) {
    lord = nextAdhipatiFromOrder(order, dhasaLord, 1);
  } else if (antardhasaOption === 5 || antardhasaOption === 6) {
    lord = nextAdhipatiFromOrder(order, dhasaLord, -1);
  }
  const dirn = antardhasaOption === 1 || antardhasaOption === 3 || antardhasaOption === 5 ? 1 : -1;
  const result: number[] = [];
  for (let i = 0; i < order.length; i++) {
    result.push(lord);
    lord = nextAdhipatiFromOrder(order, lord, dirn);
  }
  return result;
}

function runNakshatraDhasaPy(
  cfg: NakshatraDhasaConfig,
  dob: DateLike,
  tob: TimeLike,
  place: Place,
  options: {
    divisionalChartFactor: number;
    chartMethod: number;
    includeAntardhasa: boolean;
    starPositionFromMoon: number;
    useTribhagiVariation: boolean;
    seedStar: number;
    dhasaStartingPlanet: number | string;
    antardhasaOption: number;
  },
): DhasaRow[] {
  const {
    divisionalChartFactor,
    chartMethod,
    includeAntardhasa,
    starPositionFromMoon,
    useTribhagiVariation,
    seedStar,
    dhasaStartingPlanet,
    antardhasaOption,
  } = options;

  const applyTribhagi = cfg.applyTribhagiToDuration ?? true;
  const roundDur = cfg.roundDuration ?? true;
  const tribhagiFactor = useTribhagiVariation ? 1 / 3 : 1;
  const dhasaCycles = useTribhagiVariation
    ? Math.trunc(cfg.defaultCycles / tribhagiFactor)
    : cfg.defaultCycles;

  const jd = dobTobToJd(dob, tob);
  const oneStar = 360 / 27;

  const planetLong = resolveStartingPlanetLongitudeSync(
    dhasaStartingPlanet,
    jd,
    place,
    divisionalChartFactor,
    chartMethod,
    starPositionFromMoon,
  );

  const nak = Math.trunc(planetLong / oneStar);
  const rem = planetLong - nak * oneStar;
  const dict = buildDhasaDict(cfg, seedStar);
  const yearsMap = new Map<number, number>(cfg.lords);
  const order = cfg.lords.map(([l]) => l);

  let dhasaLord = order[0]!;
  let period = yearsMap.get(dhasaLord)!;
  for (const [l, stars] of dict.entries()) {
    if (stars.includes(nak + 1)) {
      dhasaLord = l;
      period = yearsMap.get(l)!;
      break;
    }
  }

  let startJd = jd - (rem / oneStar) * period * SIDEREAL_YEAR;
  const retval: DhasaRow[] = [];

  for (let c = 0; c < dhasaCycles; c++) {
    for (let i = 0; i < order.length; i++) {
      const baseYears = yearsMap.get(dhasaLord)!;
      const scaled = applyTribhagi ? baseYears * tribhagiFactor : baseYears;
      let dhasaDuration = roundDur ? pyRound(scaled, 2) : scaled;

      if (includeAntardhasa) {
        const bhukthis = antardhasaOrder(order, dhasaLord, antardhasaOption);
        dhasaDuration /= bhukthis.length;
        for (const bhukthiLord of bhukthis) {
          retval.push([dhasaLord, bhukthiLord, pyFormatJd(startJd, true), dhasaDuration]);
          startJd += dhasaDuration * SIDEREAL_YEAR;
        }
      } else {
        retval.push([dhasaLord, pyFormatJd(startJd, true), dhasaDuration]);
        const lordDuration = roundDur ? pyRound(scaled, 2) : scaled;
        startJd += lordDuration * SIDEREAL_YEAR;
      }
      dhasaLord = nextAdhipatiFromOrder(order, dhasaLord, 1);
    }
  }

  return retval;
}

// ============================================================================
// 1. CHATHURAASEETHI SAMA
// ============================================================================

const CHATHURAASEETHI_CFG: NakshatraDhasaConfig = {
  lords: [
    [0, 12], [1, 12], [2, 12], [3, 12], [4, 12], [5, 12], [6, 12],
  ],
  seedLord: 0,
  countDirection: 1,
  defaultCycles: 1,
  defaultSeedStar: 15,
};

// @parity: py=applicability_check
export function chathuraaseethiApplicabilityCheckPy(planetPositions: PlanetPosition[]): boolean {
  const pos = normalizePositions(planetPositions);
  const ascHouse = pos[0]!.rasi;
  const tenthHouse = (ascHouse + 9) % 12;
  const tenthLord = getHouseOwnerFromPlanetPositions(pos, tenthHouse);
  const pToH = getPlanetToHouseDict(pos);
  return pToH[tenthLord] === tenthHouse;
}

// @parity: py=get_dhasa_bhukthi
export function chathuraaseethiGetDhasaBhukthiPy(
  dob: DateLike,
  tob: TimeLike,
  place: Place,
  divisionalChartFactor = 1,
  chartMethod = 1,
  includeAntardhasa = true,
  starPositionFromMoon = 1,
  useTribhagiVariation = false,
  seedStar = 15,
  dhasaStartingPlanet: number | string = 1,
  antardhasaOption = 1,
): DhasaRow[] {
  return runNakshatraDhasaPy(CHATHURAASEETHI_CFG, dob, tob, place, {
    divisionalChartFactor: divisionalChartFactor ?? 1,
    chartMethod: chartMethod ?? 1,
    includeAntardhasa: includeAntardhasa ?? true,
    starPositionFromMoon: starPositionFromMoon ?? 1,
    useTribhagiVariation: useTribhagiVariation ?? false,
    seedStar: seedStar ?? 15,
    dhasaStartingPlanet: dhasaStartingPlanet ?? 1,
    antardhasaOption: antardhasaOption ?? 1,
  });
}

// ============================================================================
// 2. DWADASOTTARI
// ============================================================================

const DWADASOTTARI_CFG: NakshatraDhasaConfig = {
  lords: [
    [0, 7], [4, 9], [8, 11], [3, 13], [7, 15], [2, 17], [6, 19], [1, 21],
  ],
  seedLord: 0,
  countDirection: -1,
  defaultCycles: 1,
  defaultSeedStar: 27,
};

// @parity: py=applicability_check
export function dwadasottariApplicabilityCheckPy(navamsaPlanetPositions: unknown[]): boolean {
  const pos = normalizePositions(navamsaPlanetPositions);
  const navamsaLagna = pos[0]!.rasi;
  return navamsaLagna === 1 || navamsaLagna === 6;
}

// @parity: py=get_dhasa_bhukthi
export function dwadasottariGetDhasaBhukthiPy(
  dob: DateLike,
  tob: TimeLike,
  place: Place,
  includeAntardhasa = true,
  starPositionFromMoon = 1,
  useTribhagiVariation = false,
  divisionalChartFactor = 1,
  chartMethod = 1,
  seedStar = 27,
  dhasaStartingPlanet: number | string = 1,
  antardhasaOption = 1,
): DhasaRow[] {
  return runNakshatraDhasaPy(DWADASOTTARI_CFG, dob, tob, place, {
    divisionalChartFactor: divisionalChartFactor ?? 1,
    chartMethod: chartMethod ?? 1,
    includeAntardhasa: includeAntardhasa ?? true,
    starPositionFromMoon: starPositionFromMoon ?? 1,
    useTribhagiVariation: useTribhagiVariation ?? false,
    seedStar: seedStar ?? 27,
    dhasaStartingPlanet: dhasaStartingPlanet ?? 1,
    antardhasaOption: antardhasaOption ?? 1,
  });
}

// ============================================================================
// 3. DWISATPATHI
// ============================================================================

const DWISATPATHI_CFG: NakshatraDhasaConfig = {
  lords: [
    [0, 9], [1, 9], [2, 9], [3, 9], [4, 9], [5, 9], [6, 9], [7, 9],
  ],
  seedLord: 0,
  countDirection: 1,
  defaultCycles: 2,
  defaultSeedStar: 19,
};

// @parity: py=applicability_check
export function dwisatpathiApplicabilityCheckPy(planetPositions: PlanetPosition[]): boolean {
  const pos = normalizePositions(planetPositions);
  const lagna = pos[0]!.rasi;
  const lagnaLord = getHouseOwnerFromPlanetPositions(pos, lagna);
  const seventhHouse = (lagna + 6) % 12;
  const seventhLord = getHouseOwnerFromPlanetPositions(pos, seventhHouse);
  return pos[seventhLord + 1]!.rasi === lagna || pos[lagnaLord + 1]!.rasi === seventhHouse;
}

// @parity: py=get_dhasa_bhukthi
export function dwisatpathiGetDhasaBhukthiPy(
  dob: DateLike,
  tob: TimeLike,
  place: Place,
  includeAntardhasa = true,
  starPositionFromMoon = 1,
  useTribhagiVariation = false,
  divisionalChartFactor = 1,
  chartMethod = 1,
  seedStar = 19,
  dhasaStartingPlanet: number | string = 1,
  antardhasaOption = 1,
): DhasaRow[] {
  return runNakshatraDhasaPy(DWISATPATHI_CFG, dob, tob, place, {
    divisionalChartFactor: divisionalChartFactor ?? 1,
    chartMethod: chartMethod ?? 1,
    includeAntardhasa: includeAntardhasa ?? true,
    starPositionFromMoon: starPositionFromMoon ?? 1,
    useTribhagiVariation: useTribhagiVariation ?? false,
    seedStar: seedStar ?? 19,
    dhasaStartingPlanet: dhasaStartingPlanet ?? 1,
    antardhasaOption: antardhasaOption ?? 1,
  });
}

// ============================================================================
// 4. PANCHOTTARI
// ============================================================================

const PANCHOTTARI_CFG: NakshatraDhasaConfig = {
  lords: [
    [0, 12], [3, 13], [6, 14], [2, 15], [5, 16], [1, 17], [4, 18],
  ],
  seedLord: 0,
  countDirection: 1,
  defaultCycles: 1,
  defaultSeedStar: 17,
};

// @parity: py=applicability_check
export function panchottariApplicabilityCheckPy(dwadasamsaPlanetPositions: unknown[]): boolean {
  const pos = normalizePositions(dwadasamsaPlanetPositions);
  return pos[0]!.rasi === 3;
}

// @parity: py=get_dhasa_bhukthi
export function panchottariGetDhasaBhukthiPy(
  dob: DateLike,
  tob: TimeLike,
  place: Place,
  includeAntardhasa = true,
  starPositionFromMoon = 1,
  useTribhagiVariation = false,
  divisionalChartFactor = 1,
  chartMethod = 1,
  seedStar = 17,
  dhasaStartingPlanet: number | string = 1,
  antardhasaOption = 1,
): DhasaRow[] {
  return runNakshatraDhasaPy(PANCHOTTARI_CFG, dob, tob, place, {
    divisionalChartFactor: divisionalChartFactor ?? 1,
    chartMethod: chartMethod ?? 1,
    includeAntardhasa: includeAntardhasa ?? true,
    starPositionFromMoon: starPositionFromMoon ?? 1,
    useTribhagiVariation: useTribhagiVariation ?? false,
    seedStar: seedStar ?? 17,
    dhasaStartingPlanet: dhasaStartingPlanet ?? 1,
    antardhasaOption: antardhasaOption ?? 1,
  });
}

// ============================================================================
// 5. SATAATBIKA
// ============================================================================

const SATAATBIKA_CFG: NakshatraDhasaConfig = {
  lords: [
    [0, 5], [1, 5], [5, 10], [3, 10], [4, 20], [2, 20], [6, 30],
  ],
  seedLord: 0,
  countDirection: 1,
  defaultCycles: 1,
  defaultSeedStar: 27,
};

// @parity: py=applicability_check
export function sataatbikaApplicabilityCheckPy(
  dob: DateLike,
  tob: TimeLike,
  place: Place,
): boolean {
  const jd = dobTobToJd(dob, tob);
  const d1 = getDivisionalPositionsWithAsc(jd, place, 1);
  const d9 = getDivisionalPositionsWithAsc(jd, place, 9);
  return d1[0]!.rasi === d9[0]!.rasi;
}

// @parity: py=get_dhasa_bhukthi
export function sataatbikaGetDhasaBhukthiPy(
  dob: DateLike,
  tob: TimeLike,
  place: Place,
  includeAntardhasa = true,
  starPositionFromMoon = 1,
  useTribhagiVariation = false,
  divisionalChartFactor = 1,
  chartMethod = 1,
  seedStar = 27,
  dhasaStartingPlanet: number | string = 1,
  antardhasaOption = 1,
): DhasaRow[] {
  return runNakshatraDhasaPy(SATAATBIKA_CFG, dob, tob, place, {
    divisionalChartFactor: divisionalChartFactor ?? 1,
    chartMethod: chartMethod ?? 1,
    includeAntardhasa: includeAntardhasa ?? true,
    starPositionFromMoon: starPositionFromMoon ?? 1,
    useTribhagiVariation: useTribhagiVariation ?? false,
    seedStar: seedStar ?? 27,
    dhasaStartingPlanet: dhasaStartingPlanet ?? 1,
    antardhasaOption: antardhasaOption ?? 1,
  });
}

// ============================================================================
// 6. SHASTIHAYANI
// ============================================================================

const SHASTIHAYANI_CFG: NakshatraDhasaConfig = {
  lords: [
    [4, 10], [0, 10], [2, 10], [1, 6], [3, 6], [5, 6], [6, 6], [7, 6],
  ],
  starGroups: [
    [4, 3], [0, 4], [2, 3], [1, 4], [3, 3], [5, 4], [6, 3], [7, 4],
  ],
  seedLord: 4,
  countDirection: 1,
  defaultCycles: 1,
  defaultSeedStar: 1,
};

// @parity: py=applicability_check
export function shastihayaniApplicabilityCheckPy(planetPositions: unknown[]): boolean {
  const pos = normalizePositions(planetPositions);
  return pos[0]!.rasi === pos[1]!.rasi;
}

// @parity: py=get_dhasa_bhukthi
export function shastihayaniGetDhasaBhukthiPy(
  dob: DateLike,
  tob: TimeLike,
  place: Place,
  includeAntardhasa = true,
  starPositionFromMoon = 1,
  useTribhagiVariation = false,
  divisionalChartFactor = 1,
  chartMethod = 1,
  seedStar = 1,
  dhasaStartingPlanet: number | string = 1,
  antardhasaOption = 1,
): DhasaRow[] {
  return runNakshatraDhasaPy(SHASTIHAYANI_CFG, dob, tob, place, {
    divisionalChartFactor: divisionalChartFactor ?? 1,
    chartMethod: chartMethod ?? 1,
    includeAntardhasa: includeAntardhasa ?? true,
    starPositionFromMoon: starPositionFromMoon ?? 1,
    useTribhagiVariation: useTribhagiVariation ?? false,
    seedStar: seedStar ?? 1,
    dhasaStartingPlanet: dhasaStartingPlanet ?? 1,
    antardhasaOption: antardhasaOption ?? 1,
  });
}

// ============================================================================
// 7. SHATTRIMSA SAMA
// ============================================================================

const SHATTRIMSA_CFG: NakshatraDhasaConfig = {
  lords: [
    [1, 1], [0, 2], [4, 3], [2, 4], [3, 5], [6, 6], [5, 7], [7, 8],
  ],
  seedLord: 1,
  countDirection: 1,
  defaultCycles: 3,
  defaultSeedStar: 22,
};

// @parity: py=get_dhasa_bhukthi
export function shattrimsaGetDhasaBhukthiPy(
  dob: DateLike,
  tob: TimeLike,
  place: Place,
  includeAntardhasa = true,
  starPositionFromMoon = 1,
  useTribhagiVariation = false,
  divisionalChartFactor = 1,
  chartMethod = 1,
  seedStar = 22,
  dhasaStartingPlanet: number | string = 1,
  antardhasaOption = 1,
): DhasaRow[] {
  return runNakshatraDhasaPy(SHATTRIMSA_CFG, dob, tob, place, {
    divisionalChartFactor: divisionalChartFactor ?? 1,
    chartMethod: chartMethod ?? 1,
    includeAntardhasa: includeAntardhasa ?? true,
    starPositionFromMoon: starPositionFromMoon ?? 1,
    useTribhagiVariation: useTribhagiVariation ?? false,
    seedStar: seedStar ?? 22,
    dhasaStartingPlanet: dhasaStartingPlanet ?? 1,
    antardhasaOption: antardhasaOption ?? 1,
  });
}

// ============================================================================
// 8. SHODASOTTARI
// ============================================================================

const SHODASOTTARI_CFG: NakshatraDhasaConfig = {
  lords: [
    [0, 11], [2, 12], [4, 13], [6, 14], [8, 15], [1, 16], [3, 17], [5, 18],
  ],
  seedLord: 0,
  countDirection: 1,
  defaultCycles: 1,
  defaultSeedStar: 8,
};

// @parity: py=get_dhasa_bhukthi
export function shodasottariGetDhasaBhukthiPy(
  dob: DateLike,
  tob: TimeLike,
  place: Place,
  includeAntardhasa = true,
  starPositionFromMoon = 1,
  useTribhagiVariation = false,
  divisionalChartFactor = 1,
  chartMethod = 1,
  seedStar = 8,
  dhasaStartingPlanet: number | string = 1,
): DhasaRow[] {
  return runNakshatraDhasaPy(SHODASOTTARI_CFG, dob, tob, place, {
    divisionalChartFactor: divisionalChartFactor ?? 1,
    chartMethod: chartMethod ?? 1,
    includeAntardhasa: includeAntardhasa ?? true,
    starPositionFromMoon: starPositionFromMoon ?? 1,
    useTribhagiVariation: useTribhagiVariation ?? false,
    seedStar: seedStar ?? 8,
    dhasaStartingPlanet: dhasaStartingPlanet ?? 1,
    antardhasaOption: 1,
  });
}

// ============================================================================
// 9. YOGINI
// ============================================================================

const YOGINI_CFG: NakshatraDhasaConfig = {
  lords: [
    [1, 1], [0, 2], [4, 3], [2, 4], [3, 5], [6, 6], [5, 7], [7, 8],
  ],
  seedLord: 0,
  countDirection: 1,
  defaultCycles: 3,
  defaultSeedStar: 7,
  applyTribhagiToDuration: false,
  roundDuration: false,
};

// @parity: py=get_dhasa_bhukthi
export function yoginiGetDhasaBhukthiPy(
  dob: DateLike,
  tob: TimeLike,
  place: Place,
  includeAntardhasa = true,
  useTribhagiVariation = false,
  starPositionFromMoon = 1,
  divisionalChartFactor = 1,
  seedStar = 7,
  dhasaStartingPlanet: number | string = 1,
  antardhasaOption = 1,
): DhasaRow[] {
  return runNakshatraDhasaPy(YOGINI_CFG, dob, tob, place, {
    divisionalChartFactor: divisionalChartFactor ?? 1,
    chartMethod: 1,
    includeAntardhasa: includeAntardhasa ?? true,
    starPositionFromMoon: starPositionFromMoon ?? 1,
    useTribhagiVariation: useTribhagiVariation ?? false,
    seedStar: seedStar ?? 7,
    dhasaStartingPlanet: dhasaStartingPlanet ?? 1,
    antardhasaOption: antardhasaOption ?? 1,
  });
}

// ============================================================================
// 10. TITHI YOGINI
// ============================================================================

const TITHI_YOGINI_ORDER = [1, 0, 4, 2, 3, 6, 5, 7];
const TITHI_YOGINI_YEARS: Record<number, number> = {
  1: 1, 0: 2, 4: 3, 2: 4, 3: 5, 6: 6, 5: 7, 7: 8,
};
const TITHI_YOGINI_DICT: Array<[number, number[], number]> = [
  [0, [1, 9, 16, 24], 2],
  [1, [2, 10, 17, 25], 1],
  [2, [3, 11, 18, 26], 4],
  [3, [4, 12, 19, 27], 5],
  [6, [7, 15, 22], 6],
  [4, [5, 13, 20, 28], 3],
  [7, [8, 23, 30], 8],
  [5, [6, 14, 21, 29], 7],
];

// @parity: py=yogini_adhipathi
export function tithiYoginiAdhipathiPy(tithiIndex: number): [number, number] | null {
  for (const [key, list, durn] of TITHI_YOGINI_DICT) {
    if (list.includes(tithiIndex)) return [key, durn];
  }
  return null;
}

// @parity: py=get_dhasa_bhukthi
export async function tithiYoginiGetDhasaBhukthiPy(
  dob: DateLike,
  tob: TimeLike,
  place: Place,
  includeAntardhasa = true,
  useTribhagiVariation = false,
  tithiIndex = 1,
  antardhasaOption = 1,
): Promise<DhasaRow[]> {
  const incAntar = includeAntardhasa ?? true;
  const useTribhagi = useTribhagiVariation ?? false;
  const tIdx = tithiIndex ?? 1;
  const antOpt = antardhasaOption ?? 1;

  const tribhagiFactor = useTribhagi ? 1 / 3 : 1;
  const dhasaCycles = useTribhagi ? Math.trunc(3 / tribhagiFactor) : 3;

  const jd = dobTobToJd(dob, tob);
  const birthTimeHrs = ((jd + 0.5) - Math.floor(jd + 0.5)) * 24;
  const tit = tithiUsingPlanetSpeed(jd, place, tIdx);
  const tStart = tit[1] ?? 0;
  const tEnd = tit[2] ?? 24;
  const tFrac = getFractionPy(tStart, tEnd, birthTimeHrs);
  const adhip = tithiYoginiAdhipathiPy(tit[0]!)!;
  let dhasaLord = adhip[0];
  const res = adhip[1];
  let startJd = jd - (1 - tFrac) * res * SIDEREAL_YEAR;

  const retval: DhasaRow[] = [];
  for (let c = 0; c < dhasaCycles; c++) {
    for (let i = 0; i < TITHI_YOGINI_ORDER.length; i++) {
      let dhasaDuration = TITHI_YOGINI_YEARS[dhasaLord]!;
      if (incAntar) {
        const bhukthis = antardhasaOrder(TITHI_YOGINI_ORDER, dhasaLord, antOpt);
        dhasaDuration /= bhukthis.length;
        for (const bhukthiLord of bhukthis) {
          retval.push([dhasaLord, bhukthiLord, pyFormatJd(startJd, true), dhasaDuration]);
          startJd += dhasaDuration * SIDEREAL_YEAR;
        }
      } else {
        retval.push([dhasaLord, pyFormatJd(startJd, true), dhasaDuration]);
        startJd += TITHI_YOGINI_YEARS[dhasaLord]! * SIDEREAL_YEAR;
      }
      dhasaLord = nextAdhipatiFromOrder(TITHI_YOGINI_ORDER, dhasaLord, 1);
    }
  }
  return retval;
}

// ============================================================================
// 11. KARANA CHATHURAASEETHI SAMA
// ============================================================================

const KARANA_ADHIPATHI_DICT: Array<[number, number[], number]> = [
  [0, [2, 9, 16, 23, 30, 37, 44, 51, 58], 12],
  [1, [3, 10, 17, 24, 31, 38, 45, 52, 59], 12],
  [2, [4, 11, 18, 25, 32, 39, 46, 53, 60], 12],
  [3, [5, 12, 19, 26, 33, 40, 47, 54, 1], 12],
  [4, [6, 13, 20, 27, 34, 41, 48, 55], 12],
  [5, [7, 14, 21, 28, 35, 42, 49, 56], 12],
  [6, [8, 15, 22, 29, 36, 43, 50, 57], 12],
];
const KARANA_LORDS_ORDER = [0, 1, 2, 3, 4, 5, 6];

// @parity: py=get_dhasa_bhukthi
export function karanaChathuraaseethiGetDhasaBhukthiPy(
  dob: DateLike,
  tob: TimeLike,
  place: Place,
  includeAntardhasa = true,
  useTribhagiVariation = false,
  _divisionalChartFactor = 1,
  _chartMethod = 1,
  antardhasaOption = 1,
): DhasaRow[] {
  const incAntar = includeAntardhasa ?? true;
  const useTribhagi = useTribhagiVariation ?? false;
  const antOpt = antardhasaOption ?? 1;

  const tribhagiFactor = useTribhagi ? 1 / 3 : 1;
  const dhasaCycles = useTribhagi ? Math.trunc(1 / tribhagiFactor) : 1;

  const jd = dobTobToJd(dob, tob);
  const birthTimeHrs = ((jd + 0.5) - Math.floor(jd + 0.5)) * 24;
  const kar = drikKarana(jd, place);
  const kFrac = getFractionPy(kar[1], kar[2], birthTimeHrs);
  let dhasaLord = 0;
  let res = 12;
  for (const [key, list, durn] of KARANA_ADHIPATHI_DICT) {
    if (list.includes(kar[0])) {
      dhasaLord = key;
      res = durn;
      break;
    }
  }
  let startJd = jd - (1 - kFrac) * res * SIDEREAL_YEAR;
  const retval: DhasaRow[] = [];

  for (let c = 0; c < dhasaCycles; c++) {
    for (let i = 0; i < KARANA_LORDS_ORDER.length; i++) {
      let dhasaDuration = pyRound(12 * tribhagiFactor, 2);
      if (incAntar) {
        const bhukthis = antardhasaOrder(KARANA_LORDS_ORDER, dhasaLord, antOpt);
        dhasaDuration /= bhukthis.length;
        for (const bhukthiLord of bhukthis) {
          retval.push([dhasaLord, bhukthiLord, pyFormatJd(startJd, true), pyRound(dhasaDuration, 2)]);
          startJd += dhasaDuration * SIDEREAL_YEAR;
        }
      } else {
        retval.push([dhasaLord, pyFormatJd(startJd, true), dhasaDuration]);
        startJd += pyRound(12 * tribhagiFactor, 2) * SIDEREAL_YEAR;
      }
      dhasaLord = nextAdhipatiFromOrder(KARANA_LORDS_ORDER, dhasaLord, 1);
    }
  }
  return retval;
}

// ============================================================================
// 12. SAPTHARISHI NAKSHATHRA
// ============================================================================

// @parity: py=dhasa_adhipathi_list
export function saptharishiDhasaAdhipathiListPy(lord: number): Record<number, number> {
  const out: Record<number, number> = {};
  for (let i = 0; i < 10; i++) {
    out[pyMod(lord - i, 27)] = 10;
  }
  return out;
}

// @parity: py=get_dhasa_bhukthi
export function saptharishiGetDhasaBhukthiPy(
  dob: DateLike,
  tob: TimeLike,
  place: Place,
  divisionalChartFactor = 1,
  chartMethod = 1,
  includeAntardhasa = true,
  starPositionFromMoon = 1,
  useTribhagiVariation = false,
  dhasaStartingPlanet: number | string = 1,
  antardhasaOption = 1,
): DhasaRow[] {
  const dcf = divisionalChartFactor ?? 1;
  const cm = chartMethod ?? 1;
  const incAntar = includeAntardhasa ?? true;
  const starPos = starPositionFromMoon ?? 1;
  const useTribhagi = useTribhagiVariation ?? false;
  const startPlanet = dhasaStartingPlanet ?? 1;
  const antOpt = antardhasaOption ?? 1;

  const tribhagiFactor = useTribhagi ? 1 / 3 : 1;
  const dhasaCycles = useTribhagi ? Math.trunc(1 / tribhagiFactor) : 1;

  const jd = dobTobToJd(dob, tob);
  const oneStar = 360 / 27;
  const planetLong = resolveStartingPlanetLongitudeSync(
    startPlanet,
    jd,
    place,
    dcf,
    cm,
    starPos,
  );
  const nak = Math.trunc(planetLong / oneStar);
  const progression = Array.from({ length: 10 }, (_, i) => pyMod(nak - i, 27));

  let startJd = jd;
  const retval: DhasaRow[] = [];
  for (let c = 0; c < dhasaCycles; c++) {
    for (const dhasaLord of progression) {
      const dhasaDuration = 10 * tribhagiFactor;
      if (incAntar) {
        const dhasaLords = Array.from({ length: 10 }, (_, i) => pyMod(dhasaLord - i, 27));
        const bhukthis = antardhasaOrder(dhasaLords, dhasaLord, antOpt);
        const bhukthiDuration = 10 / bhukthis.length;
        for (const bhukthiLord of bhukthis) {
          retval.push([dhasaLord, bhukthiLord, pyFormatJd(startJd, true), pyRound(bhukthiDuration, 2)]);
          startJd += bhukthiDuration * SIDEREAL_YEAR;
        }
      } else {
        retval.push([dhasaLord, pyFormatJd(startJd, true), dhasaDuration]);
        startJd += dhasaDuration * SIDEREAL_YEAR;
      }
    }
  }
  return retval;
}

// ============================================================================
// 13. APPLICABILITY (MASTER CHECKER)
// ============================================================================

// @parity: py=applicability_check
export function grahaApplicabilityCheckPy(
  dob: DateLike,
  tob: TimeLike,
  place: Place,
  divisionalChartFactor = 1,
): string[] {
  const jd = dobTobToJd(dob, tob);
  const dcf = divisionalChartFactor ?? 1;
  const planetPositions = getDivisionalPositionsWithAsc(jd, place, dcf);
  const applicable: string[] = [];

  if (ashtottariApplicabilityCheckPy(planetPositions)) applicable.push('ashtottari');
  if (chathuraaseethiApplicabilityCheckPy(planetPositions)) applicable.push('chaturaaseeti_sama');
  const navamsaPositions = getDivisionalPositionsWithAsc(jd, place, 9);
  if (dwadasottariApplicabilityCheckPy(navamsaPositions)) applicable.push('dwadasottari');
  if (dwisatpathiApplicabilityCheckPy(planetPositions)) applicable.push('dwisatpathi');
  const dwadasamsaPositions = getDivisionalPositionsWithAsc(jd, place, 12);
  if (panchottariApplicabilityCheckPy(dwadasamsaPositions)) applicable.push('panchottari');
  if (sataatbikaApplicabilityCheckPy(dob, tob, place)) applicable.push('satabdika');
  if (shastihayaniApplicabilityCheckPy(planetPositions)) applicable.push('shashtisama');

  return applicable;
}

// ============================================================================
// 14. BUDDHI GATHI
// ============================================================================

function getChartPositionsWithSolarOffset(
  jdAtDob: number,
  place: Place,
  divisionalChartFactor: number,
  chartMethod: number,
  years: number,
  months: number,
  sixtyHours: number,
): PlanetPosition[] {
  const jdChart =
    years > 1 || months > 1 || sixtyHours > 1
      ? nextSolarDate(jdAtDob, place, years, months, sixtyHours)
      : jdAtDob;
  return getDivisionalPositionsWithAsc(jdChart, place, divisionalChartFactor, chartMethod);
}

// @parity: py=get_dhasa_bhukthi
export function buddhiGathiGetDhasaBhukthiPy(
  dob: DateLike,
  tob: TimeLike,
  place: Place,
  divisionalChartFactor = 1,
  chartMethod = 1,
  years = 1,
  months = 1,
  sixtyHours = 1,
  includeAntardhasa = true,
): DhasaRow[] {
  const jdAtDob = dobTobToJd(dob, tob);
  const planetPositions = getChartPositionsWithSolarOffset(
    jdAtDob,
    place,
    divisionalChartFactor ?? 1,
    chartMethod ?? 1,
    years ?? 1,
    months ?? 1,
    sixtyHours ?? 1,
  );
  const planetsOnly = planetPositions.slice(1);
  const hToP = getHousePlanetListFromPositions(planetsOnly);
  const pToH = getPlanetToHouseDict(planetPositions);
  const planetDict: Record<number, number> = {};
  for (const pp of planetsOnly) {
    planetDict[pp.planet] = pp.longitude;
  }
  const ascHouse = pToH[-1] ?? planetPositions[0]!.rasi;
  const progression: Array<[number, number]> = [];
  let h1 = 0;

  for (let h = 0; h < 12; h++) {
    const hs = (ascHouse + 3 + h) % 12;
    const cell = hToP[hs];
    if (!cell) continue;
    const planets = cell.split('/').map((s) => parseInt(s, 10));
    const sorted = [...planets].sort((a, b) => (planetDict[b] ?? 0) - (planetDict[a] ?? 0));
    for (const pl of sorted) {
      const durn = pyMod(ascHouse + h1 + 12 - (pToH[pl] ?? 0), 12);
      progression.push([pl, durn]);
      h1 += 1;
    }
  }

  let startJd = jdAtDob;
  const info: DhasaRow[] = [];
  const dhasaLen = progression.length;
  let totalDuration = 0;
  const incAntar = includeAntardhasa ?? true;

  for (let cycle = 0; cycle < 2; cycle++) {
    for (let dhasa = 0; dhasa < dhasaLen; dhasa++) {
      const [dhasaLord, dhasaDuration] = progression[dhasa]!;
      totalDuration += dhasaDuration;
      if (incAntar) {
        const bhukthiDuration = dhasaDuration / dhasaLen;
        for (let bhukthi = 0; bhukthi < dhasaLen; bhukthi++) {
          const bhukthiLord = progression[(dhasa + bhukthi) % dhasaLen]![0];
          info.push([dhasaLord, bhukthiLord, pyFormatJd(startJd, true), pyRound(bhukthiDuration, 2)]);
          startJd += bhukthiDuration * SIDEREAL_YEAR;
        }
      } else {
        info.push([dhasaLord, pyFormatJd(startJd, true), dhasaDuration]);
        startJd += dhasaDuration * SIDEREAL_YEAR;
      }
      if (totalDuration >= HUMAN_LIFE_SPAN_NARAYANA) {
        break;
      }
    }
  }

  return info;
}

// ============================================================================
// 15. KAALA DHASA
// ============================================================================

// @parity: py=get_dhasa_antardhasa
export function kaalaGetDhasaAntardhasaPy(
  dob: DateLike,
  tob: TimeLike,
  place: Place,
  years = 1,
  months = 1,
  sixtyHours = 1,
  includeAntardhasa = false,
): [number, DhasaRow[]] {
  const jdAtDob = dobTobToJd(dob, tob);
  const jdYears = nextSolarDate(jdAtDob, place, years ?? 1, months ?? 1, sixtyHours ?? 1);

  const prevSunset = sunset(jdYears - 1, place).localTime;
  const todaySunset = sunset(jdYears, place).localTime;
  const todaySunrise = sunrise(jdYears, place).localTime;
  const tomorrowSunrise = 24.0 + sunrise(jdYears + 1, place).localTime;
  const birthTime = ((jdYears + 0.5) - Math.floor(jdYears + 0.5)) * 24;

  const nf1 = Math.abs(todaySunrise - prevSunset) / 6.0;
  const nf2 = Math.abs(tomorrowSunrise - todaySunset) / 6.0;
  const dawnStart = todaySunrise - nf1;
  const dawnEnd = todaySunrise + nf1;
  const dayStart = dawnEnd;
  const dayEnd = todaySunset - nf1;
  const duskStart = dayEnd;
  const duskEnd = todaySunset + nf2;
  const ydayNightStart = -(prevSunset + nf1);
  const ydayNightEnd = todaySunrise - nf1;
  const tonightStart = todaySunset + nf2;
  const tonightEnd = tomorrowSunrise - nf2;

  let kaalaType = 1;
  let kaalaFrac = 0.5;
  if (birthTime > dawnStart && birthTime < dawnEnd) {
    kaalaType = 0;
    kaalaFrac = (birthTime - dawnStart) / (dawnEnd - dawnStart);
  } else if (birthTime > duskStart && birthTime < duskEnd) {
    kaalaType = 2;
    kaalaFrac = (birthTime - duskStart) / (duskEnd - duskStart);
  } else if (birthTime > dayStart && birthTime < dayEnd) {
    kaalaType = 1;
    kaalaFrac = (birthTime - dayStart) / (dayEnd - dayStart);
  } else if (birthTime > ydayNightStart && birthTime < ydayNightEnd) {
    kaalaType = 3;
    kaalaFrac = (birthTime - ydayNightStart) / (ydayNightEnd - ydayNightStart);
  } else if (birthTime > tonightStart && birthTime < tonightEnd) {
    kaalaType = 3;
    kaalaFrac = (birthTime - tonightStart) / (tonightEnd - tonightStart);
  }

  const firstLife = 120 * kaalaFrac;
  const secondLife = 120 - firstLife;
  const dhasasFirst = Array.from({ length: 9 }, (_, p) => ((p + 1) * firstLife) / 45.0);
  const dhasasSecond = Array.from({ length: 9 }, (_, p) => ((p + 1) * secondLife) / 45.0);

  const info: DhasaRow[] = [];
  let startJd = jdYears;
  const incAntar = includeAntardhasa ?? false;

  for (const cycleDhasas of [dhasasFirst, dhasasSecond]) {
    for (let dhasaLord = 0; dhasaLord < 9; dhasaLord++) {
      const fullDur = cycleDhasas[dhasaLord]!;
      if (incAntar) {
        const dur1 = kaalaFrac * fullDur;
        for (let b = 0; b < 9; b++) {
          const bDur = ((b + 1) * dur1) / 45.0;
          info.push([dhasaLord, b, pyFormatJd(startJd, true), pyRound(bDur, 2)]);
          startJd += bDur * SIDEREAL_YEAR;
        }
        const dur2 = (1.0 - kaalaFrac) * fullDur;
        for (let b = 0; b < 9; b++) {
          const bDur = ((b + 1) * dur2) / 45.0;
          info.push([dhasaLord, b, pyFormatJd(startJd, true), pyRound(bDur, 2)]);
          startJd += bDur * SIDEREAL_YEAR;
        }
      } else {
        info.push([dhasaLord, pyFormatJd(startJd, true), pyRound(fullDur, 2)]);
        startJd += fullDur * SIDEREAL_YEAR;
      }
    }
  }

  return [kaalaType, info];
}

// ============================================================================
// 16. KARAKA DHASA
// ============================================================================

// @parity: py=get_dhasa_antardhasa
export function karakaGetDhasaAntardhasaPy(
  dob: DateLike,
  tob: TimeLike,
  place: Place,
  divisionalChartFactor = 1,
  chartMethod = 1,
  years = 1,
  months = 1,
  sixtyHours = 1,
  includeAntardhasa = true,
): DhasaRow[] {
  const jdAtDob = dobTobToJd(dob, tob);
  const planetPositions = getChartPositionsWithSolarOffset(
    jdAtDob,
    place,
    divisionalChartFactor ?? 1,
    chartMethod ?? 1,
    years ?? 1,
    months ?? 1,
    sixtyHours ?? 1,
  );
  const karakas = getCharaKarakas(planetPositions);
  const ascHouse = planetPositions[0]!.rasi;
  const humanLifeSpan = karakas.reduce(
    (sum, k) => sum + pyMod(planetPositions[k + 1]!.rasi - ascHouse, 12),
    0,
  );
  const kl = karakas.length;
  const info: DhasaRow[] = [];
  let startJd = jdAtDob;
  const incAntar = includeAntardhasa ?? true;

  for (let ki = 0; ki < kl; ki++) {
    const k = karakas[ki]!;
    const duration = pyMod(planetPositions[k + 1]!.rasi - ascHouse, 12);
    const bhukthis = [...karakas.slice(ki + 1), ...karakas.slice(0, ki + 1)];
    if (incAntar) {
      for (const bhukthiLord of bhukthis) {
        const dd = pyMod(planetPositions[bhukthiLord + 1]!.rasi - ascHouse, 12);
        const factor = (dd * duration) / humanLifeSpan;
        info.push([k, bhukthiLord, pyFormatJd(startJd, true), dd]);
        startJd += factor * SIDEREAL_YEAR;
      }
    } else {
      info.push([k, pyFormatJd(startJd, true), duration]);
      startJd += duration * SIDEREAL_YEAR;
    }
  }

  return info;
}

// ============================================================================
// 17. NAISARGIKA DHASA
// ============================================================================

const NAISARGIKA_BHUKTHI_HOUSES = [0, 3, 6, 9, 1, 4, 7, 10, 2, 5, 8, 11];
const NAISARGIKA_EXEMPT_1 = new Set([2, 9]);
const NAISARGIKA_EXEMPT_2 = new Set([1, 5, 10, 11]);
const NAISARGIKA_ADHIPATHI: Array<[number | string, number]> = [
  [1, 1], [2, 2], [3, 9], [5, 20], [4, 18], [0, 20], [6, 50], ['L', 12],
];

// @parity: py=get_dhasa_bhukthi
export function naisargikaGetDhasaBhukthiPy(
  dob: DateLike,
  tob: TimeLike,
  place: Place,
  divisionalChartFactor = 1,
  chartMethod = 1,
  years = 1,
  months = 1,
  sixtyHours = 1,
  includeAntardhasa = true,
  mahadhasaLordHasNoAntardhasa = true,
  antardhasaOption1 = false,
  antardhasaOption2 = false,
): DhasaRow[] {
  let bhukthiHouseList = [...NAISARGIKA_BHUKTHI_HOUSES];
  if (antardhasaOption1) {
    bhukthiHouseList = bhukthiHouseList.filter((h) => !NAISARGIKA_EXEMPT_1.has(h));
  }
  if (antardhasaOption2) {
    bhukthiHouseList = bhukthiHouseList.filter((h) => !NAISARGIKA_EXEMPT_2.has(h));
  }

  let startJd = dobTobToJd(dob, tob);
  const planetPositions = getChartPositionsWithSolarOffset(
    startJd,
    place,
    divisionalChartFactor ?? 1,
    chartMethod ?? 1,
    years ?? 1,
    months ?? 1,
    sixtyHours ?? 1,
  ).slice(0, 8);
  const hToP = getHousePlanetListFromPositions(planetPositions);
  const info: DhasaRow[] = [];
  const incAntar = includeAntardhasa ?? true;
  const noSelfAntar = mahadhasaLordHasNoAntardhasa ?? true;

  for (const [dhasaLord, duration] of NAISARGIKA_ADHIPATHI) {
    const lordHouse =
      dhasaLord === ASCENDANT_SYMBOL
        ? planetPositions[0]!.rasi
        : planetPositions[(dhasaLord as number) + 1]!.rasi;
    const raw: string[] = [];
    for (const h of bhukthiHouseList) {
      const cell = hToP[(h + lordHouse) % 12];
      if (cell) raw.push(...cell.split('/'));
    }
    const filtered = raw.filter((p) => p !== 'L' && p !== '7' && p !== '8');
    const finalTokens =
      noSelfAntar && dhasaLord !== ASCENDANT_SYMBOL
        ? filtered.filter((p) => p !== String(dhasaLord))
        : filtered;
    const bhukthis = finalTokens.map((p) => parseInt(p, 10));

    if (incAntar) {
      const dd = pyRound(duration / bhukthis.length, 2);
      for (const bhukthiLord of bhukthis) {
        info.push([dhasaLord, bhukthiLord, pyFormatJd(startJd, true), dd]);
        startJd += dd * SIDEREAL_YEAR;
      }
    } else {
      info.push([dhasaLord, pyFormatJd(startJd, true), duration]);
      startJd += duration * SIDEREAL_YEAR;
    }
  }

  return info;
}

// ============================================================================
// 18. TARA DHASA
// ============================================================================

const TARA_SANJAY_RATH: Array<[number, number]> = [
  [5, 20], [1, 10], [8, 7], [6, 19], [4, 16], [3, 17], [7, 18], [2, 7], [0, 6],
];
const TARA_PARASARA: Array<[number, number]> = [
  [5, 20], [0, 6], [1, 10], [2, 7], [7, 18], [4, 16], [6, 19], [3, 17], [8, 7],
];

// @parity: py=get_dhasa_bhukthi
export function taraGetDhasaBhukthiPy(
  dob: DateLike,
  tob: TimeLike,
  place: Place,
  divisionalChartFactor = 1,
  chartMethod = 1,
  years = 1,
  months = 1,
  sixtyHours = 1,
  includeAntardasa = true,
  dhasaMethod = 1,
): DhasaRow[] {
  const dcf = divisionalChartFactor ?? 1;
  const cm = chartMethod ?? 1;
  const method = dhasaMethod ?? 1;
  const incAntar = includeAntardasa ?? true;
  const entries = method === 1 ? TARA_SANJAY_RATH : TARA_PARASARA;
  const order = entries.map(([l]) => l);
  const durMap = new Map<number, number>(entries);

  const jdAtDob = dobTobToJd(dob, tob);
  const planetPositions = getChartPositionsWithSolarOffset(
    jdAtDob,
    place,
    dcf,
    cm,
    years ?? 1,
    months ?? 1,
    sixtyHours ?? 1,
  ).slice(0, 10);

  const hToP = getHousePlanetListFromPositions(planetPositions);
  const ascHouse = planetPositions[0]!.rasi;
  const kendraCells: string[][] = [];
  for (const h of [0, 3, 6, 9]) {
    const cell = hToP[(h + ascHouse) % 12];
    if (cell) kendraCells.push(cell.split('/'));
  }
  kendraCells.sort((a, b) => b.length - a.length);
  const ds = kendraCells.flat().filter((p) => p !== 'L');
  if (ds.length === 0) return [];

  let dhasaLord = parseInt(ds[0]!, 10);
  for (let i = 1; i < ds.length; i++) {
    dhasaLord = getStrongerPlanetFromPositions(planetPositions, parseInt(ds[i]!, 10), dhasaLord);
  }

  let dhasaDuration = durMap.get(dhasaLord)!;
  const moonChart = getDivisionalPositionsWithAsc(jdAtDob, place, dcf, cm);
  const oneStar = 360 / 27;
  const moonLong = moonChart[2]!.rasi * 30 + moonChart[2]!.longitude;
  const nak = Math.trunc(moonLong / oneStar);
  const rem = moonLong - nak * oneStar;
  let startJd = jdAtDob - (rem / oneStar) * dhasaDuration * SIDEREAL_YEAR;

  const info: DhasaRow[] = [];
  for (let i = 0; i < order.length; i++) {
    const lordDuration = durMap.get(dhasaLord)!;
    const bhukthis = antardhasaOrder(order, dhasaLord, 1);
    if (incAntar) {
      for (const bhukthiLord of bhukthis) {
        const bDur = durMap.get(bhukthiLord)!;
        const factor = (bDur * lordDuration) / 120;
        info.push([dhasaLord, bhukthiLord, pyFormatJd(startJd, true), dhasaDuration]);
        startJd += factor * SIDEREAL_YEAR;
      }
    } else {
      info.push([dhasaLord, pyFormatJd(startJd, true), dhasaDuration]);
      startJd += lordDuration * SIDEREAL_YEAR;
    }
    dhasaLord = nextAdhipatiFromOrder(order, dhasaLord, 1);
    dhasaDuration = durMap.get(dhasaLord)!;
  }
  return info;
}

// ============================================================================
// 19. AAYU DHASA (PINDAYU / NISARGAYU / AMSAYU / LONGEVITY)
// ============================================================================

// @parity: py=get_dhasa_antardhasa
export async function aayuGetDhasaAntardhasaPy(
  jd: number,
  place: Place,
  aayurType: number | null = null,
  includeAntardhasa = true,
  applyHaranas = true,
  dhasaMethod = 2,
  divisionalChartFactor = 9,
  chartMethod = 1,
): Promise<[number, DhasaRow[]]> {
  const incAntar = includeAntardhasa ?? true;
  const applyHar = applyHaranas ?? true;
  const method = dhasaMethod ?? 2;
  const dcf = divisionalChartFactor ?? 9;
  const cm = chartMethod ?? 1;

  const planetPositions = getDivisionalPositionsWithAsc(jd, place, 1);
  const tithiNo = tithiUsingPlanetSpeed(jd, place)[0] ?? 15;
  const [subhaGrahas, asubhaGrahas] = beneficsAndMalefics(planetPositions, tithiNo, 1);
  const bhavaMap = await bhavaHousesAsync(jd, place);
  const bhavaNumMap: Record<number | string, number> = {};
  for (const [k, v] of Object.entries(bhavaMap)) {
    bhavaNumMap[k === 'L' ? 'L' : Number(k)] = v;
  }

  const globals = {
    subhaGrahas,
    asubhaGrahas,
    bhavaHouses: bhavaNumMap,
  };

  // Match Python: sp = aayur_type if aayur_type != None else _get_aayur_type(planet_positions)
  const sp: number | string =
    aayurType !== null && aayurType !== undefined
      ? aayurType
      : strongerOfLagnaSunMoon(planetPositions);

  const pToH = getPlanetToHouseDict(planetPositions);
  const dhasaSeed =
    sp === ASCENDANT_SYMBOL ? (pToH[-1] ?? planetPositions[0]!.rasi) : (pToH[sp as number] ?? planetPositions[0]!.rasi);

  const rawProg = orderPlanetsFromKendrasOfRaasi(planetPositions.slice(0, 8), dhasaSeed, true);
  // Convert -1 to 'L' to match Python's const._ascendant_symbol
  let dhasaProgression: Array<number | string> = rawProg.map((p) => (p === -1 ? ASCENDANT_SYMBOL : p));
  if (sp === 0 || sp === 1 || sp === ASCENDANT_SYMBOL) {
    dhasaProgression = [sp, ...dhasaProgression.filter((p) => p !== sp)];
  }

  // Compute planet durations using Python's exact harana combination
  const applyHaranaPy = (
    baseAayu: Record<number | string, number>,
    isAmsayu: boolean,
  ): Record<number | string, number> => {
    const ah = astangataHarana(planetPositions);
    const skh = shatruKshetraHarana(planetPositions); // Python calls _shatru_kshetra_harana(planet_positions) with default method=2
    const ch =
      method === 2
        ? chakrapataHarana(planetPositions, subhaGrahas, asubhaGrahas)
        : chakrapataHaranaSanthanam(planetPositions, bhavaNumMap);
    const kh: Record<number | string, number> = { L: 1, 0: 1, 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1 };
    const khReal = isAmsayu ? kh : krurodayaHarana(planetPositions, subhaGrahas, asubhaGrahas, 2);

    const out: Record<number | string, number> = {};
    for (const key of Object.keys(baseAayu)) {
      const k = key === 'L' ? 'L' : Number(key);
      const factor = Math.min(ah[k] ?? 1, skh[k] ?? 1, ch[k] ?? 1, khReal[k] ?? 1);
      out[k] = (baseAayu[k] ?? 0) * factor;
    }
    return out;
  };

  let dhasaDuration: Record<number | string, number>;
  let dhasaType: number;
  if (sp === 0) {
    const base = pindayu(planetPositions, false, subhaGrahas, asubhaGrahas, method, globals);
    dhasaDuration = applyHar ? applyHaranaPy(base, false) : base;
    dhasaType = 0;
  } else if (sp === 1) {
    const base = nisargayu(planetPositions, false, subhaGrahas, asubhaGrahas, method, globals);
    dhasaDuration = applyHar ? applyHaranaPy(base, false) : base;
    dhasaType = 1;
  } else {
    const base = amsayu(planetPositions, false, method, subhaGrahas, asubhaGrahas, method, globals);
    if (applyHar) {
      // Match Python aayu._bharana exact semantics (including ph1 overwrite tested by pvr_tests.aayu_test)
      const bh: Record<number | string, number> = { [ASCENDANT_SYMBOL]: 1.0 };
      for (let p = 0; p < 7; p++) bh[p] = 1.0;
      const retro = planetsInRetrograde(planetPositions);
      const pp3 = getDivisionalChart(planetPositions, 3);
      const pp9 = getDivisionalChart(planetPositions, 9);
      for (let p = 0; p < 7; p++) {
        const s = HOUSE_STRENGTHS_OF_PLANETS[p]?.[planetPositions[p + 1]!.rasi] ?? 0;
        if (retro.includes(p) || s === STRENGTH_EXALTED || s === STRENGTH_OWN_SIGN) {
          bh[p] = 3.0;
        }
      }
      for (let p = 0; p < 7; p++) {
        const chk21 = (HOUSE_STRENGTHS_OF_PLANETS[p]?.[pp9[p + 1]!.rasi] ?? 0) === STRENGTH_OWN_SIGN;
        const chk22 = (HOUSE_STRENGTHS_OF_PLANETS[p]?.[pp3[p + 1]!.rasi] ?? 0) === STRENGTH_OWN_SIGN;
        const chk23 = planetPositions[p + 1]!.rasi === pp9[p + 1]!.rasi;
        if (chk21 || chk22 || (chk23 && bh[p] !== 2.0)) {
          bh[p] = 2.0;
        }
      }
      const ah = applyHaranaPy(base, true);
      dhasaDuration = {};
      for (const key of Object.keys(ah)) {
        const k = key === 'L' ? 'L' : Number(key);
        dhasaDuration[k] = (ah[k] ?? 0) * (bh[k] ?? 1);
      }
    } else {
      dhasaDuration = base;
    }
    dhasaType = 2;
  }

  // Python line 477: _dhasa_duration[const._ascendant_symbol] = _lagna_longevity(jd, place)
  // (always uses default divisional_chart_factor=9, chart_method=1)
  void dcf;
  void cm;
  dhasaDuration[ASCENDANT_SYMBOL] = lagnaLongevity(planetPositions, 9, 1);

  let startJd = jd;
  const dhasas: DhasaRow[] = [];
  for (const lord of dhasaProgression) {
    const dd = dhasaDuration[lord] ?? 0;
    if (incAntar) {
      const ddb = dd / dhasaProgression.length;
      for (const bhukthi of dhasaProgression) {
        dhasas.push([lord, bhukthi, pyFormatJd(startJd, true), pyRound(ddb, 2)]);
        startJd += ddb * SIDEREAL_YEAR;
      }
    } else {
      dhasas.push([lord, pyFormatJd(startJd, true), pyRound(dd, 2)]);
      startJd += dd * SIDEREAL_YEAR;
    }
  }

  return [dhasaType, dhasas];
}

// @parity: py=pindayu_dhasa_bhukthi
export async function aayuPindayuDhasaBhukthiPy(
  jd: number,
  place: Place,
  includeAntardhasa = true,
  applyHaranas = true,
  dhasaMethod = 2,
  divisionalChartFactor = 9,
  chartMethod = 1,
): Promise<DhasaRow[]> {
  return (
    await aayuGetDhasaAntardhasaPy(
      jd,
      place,
      0,
      includeAntardhasa,
      applyHaranas,
      dhasaMethod,
      divisionalChartFactor,
      chartMethod,
    )
  )[1];
}

// @parity: py=nisargayu_dhasa_bhukthi
export async function aayuNisargayuDhasaBhukthiPy(
  jd: number,
  place: Place,
  includeAntardhasa = true,
  applyHaranas = true,
  dhasaMethod = 2,
  divisionalChartFactor = 9,
  chartMethod = 1,
): Promise<DhasaRow[]> {
  return (
    await aayuGetDhasaAntardhasaPy(
      jd,
      place,
      1,
      includeAntardhasa,
      applyHaranas,
      dhasaMethod,
      divisionalChartFactor,
      chartMethod,
    )
  )[1];
}

// @parity: py=amsayu_dhasa_bhukthi
export async function aayuAmsayuDhasaBhukthiPy(
  jd: number,
  place: Place,
  includeAntardhasa = true,
  applyHaranas = true,
  dhasaMethod = 2,
  divisionalChartFactor = 9,
  chartMethod = 1,
): Promise<DhasaRow[]> {
  return (
    await aayuGetDhasaAntardhasaPy(
      jd,
      place,
      2,
      includeAntardhasa,
      applyHaranas,
      dhasaMethod,
      divisionalChartFactor,
      chartMethod,
    )
  )[1];
}

// @parity: py=longevity
export async function aayuLongevityPy(
  jd: number,
  place: Place,
  aayuType: number | null = null,
  dhasaMethod = 2,
): Promise<[number, number]> {
  const [at, adb] = await aayuGetDhasaAntardhasaPy(
    jd,
    place,
    aayuType,
    false,
    true,
    dhasaMethod,
  );
  const total = adb.reduce((sum, row) => sum + (row[2] as number), 0);
  return [total, at];
}

// Re-export unused import cleanly if needed
void getDivisionalChart;
