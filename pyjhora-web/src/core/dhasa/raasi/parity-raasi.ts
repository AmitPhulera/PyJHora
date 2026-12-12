/**
 * 1:1 Python parity adapters for Raasi Dhasa modules:
 * chara, drig, kalachakra, kendradhi_rasi, moola, nirayana,
 * padhanadhamsa, paryaaya, shoola, sudasa.
 */

import {
  ASCENDANT_SYMBOL,
  EVEN_FOOTED_SIGNS,
  SIDEREAL_YEAR,
} from '../../constants';
import { type PlanetPosition } from '../../horoscope/charts';
import { bhavaArudhasFromPlanetPositions } from '../../horoscope/arudhas';
import {
  getAspectedKendrasOfRaasi,
  getCharaKarakas,
  getHouseOwnerFromPlanetPositions,
  getPlanetToHouseDict,
  getQuadrantsOfRaasi,
  getStrongerPlanetFromPositions,
  getStrongerRasi,
  getTrinesOfRaasi,
} from '../../horoscope/house';
import { nextSolarDate, sreeLagnaAsync } from '../../panchanga/drik';
import type { Place } from '../../types';
import { type DateLike, type TimeLike } from '../../utils/julian';
import {
  dobTobToJd,
  getDivisionalPositionsWithAsc,
  pyFormatJd,
  pyRound,
} from '../parity-helpers';
import {
  resolveStartingPlanetLongitude,
  resolveStartingPlanetLongitudeSync,
} from '../graha/special-planet-helper';
import { getCharaDhasaDuration, getCharaDhasaDurationPvnRao } from './chara';
import { getNarayanaDashaDuration, narayanaDhasaCalculationPy } from './narayana';

const HUMAN_LIFE_SPAN_NARAYANA = 120;
const ODD_SIGNS = new Set([0, 2, 4, 6, 8, 10]);
const EVEN_SIGNS = new Set([1, 3, 5, 7, 9, 11]);
const MOVABLE_SIGNS = new Set([0, 3, 6, 9]);
const FIXED_SIGNS = new Set([1, 4, 7, 10]);
const DUAL_SIGNS = new Set([2, 5, 8, 11]);
const EVEN_FOOTED_SET = new Set<number>(EVEN_FOOTED_SIGNS);
const KENDRA_ORDER = [1, 4, 7, 10, 2, 5, 8, 11, 3, 6, 9, 12]; // sum(house.kendras()[:3], [])

type RaasiRow = [number, number, string, number] | [number, string, number];

function pyMod(a: number, m: number): number {
  return ((a % m) + m) % m;
}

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

function standardRaasiAntardhasa(seedRasi: number, pToH: Record<number, number>): number[] {
  let direction = -1;
  if (pToH[6] === seedRasi || ODD_SIGNS.has(seedRasi)) {
    direction = 1;
  }
  if (pToH[8] === seedRasi) {
    direction *= -1;
  }
  return Array.from({ length: 12 }, (_, i) => pyMod(seedRasi + direction * i, 12));
}

function getPositionsWithSolarOffset(
  jdAtDob: number,
  place: Place,
  divisionalChartFactor: number,
  years: number,
  months: number,
  sixtyHours: number,
): PlanetPosition[] {
  const jdChart =
    years > 1 || months > 1 || sixtyHours > 1
      ? nextSolarDate(jdAtDob, place, years, months, sixtyHours)
      : jdAtDob;
  return getDivisionalPositionsWithAsc(jdChart, place, divisionalChartFactor);
}

// ============================================================================
// 1. CHARA DHASA
// ============================================================================

// @parity: py=get_dhasa_antardhasa
export function charaGetDhasaAntardhasaPy(
  dob: DateLike,
  tob: TimeLike,
  place: Place,
  divisionalChartFactor = 1,
  _years = 1,
  _months = 1,
  _sixtyHours = 1,
  includeAntardhasa = true,
  charaMethod = 1,
  _gender = 0,
): RaasiRow[] {
  const jdAtDob = dobTobToJd(dob, tob);
  const pp = getDivisionalPositionsWithAsc(jdAtDob, place, divisionalChartFactor ?? 1);
  const incAntar = includeAntardhasa ?? true;
  const method = charaMethod ?? 1;

  // _dhasa_progression_pvnrao_method
  const ascHouse = pp[0]!.rasi;
  const sunHouse = pp[1]!.rasi;
  const moonHouse = pp[2]!.rasi;
  const ascLord = getHouseOwnerFromPlanetPositions(pp, ascHouse, false);
  const sunLord = getHouseOwnerFromPlanetPositions(pp, sunHouse, false);
  const moonLord = getHouseOwnerFromPlanetPositions(pp, moonHouse, false);

  const sh = getStrongerPlanetFromPositions(pp, sunLord, ascLord);
  let seedHouse = sh === ascLord ? ascHouse : sunHouse;
  const strongerLord = getStrongerPlanetFromPositions(pp, sh, moonLord);
  if (moonLord === strongerLord) seedHouse = moonHouse;

  const ninthHouse = (seedHouse + 8) % 12;
  const dhasaProgression = EVEN_FOOTED_SET.has(ninthHouse)
    ? Array.from({ length: 12 }, (_, h) => pyMod(seedHouse + 12 - h, 12))
    : Array.from({ length: 12 }, (_, h) => (h + seedHouse) % 12);

  let startJd = jdAtDob;
  const dhasas: RaasiRow[] = [];
  const dhasaCycles = method === 2 ? 1 : 2;
  const bhukthis = [...dhasaProgression.slice(1), dhasaProgression[0]!];

  for (let dc = 0; dc < dhasaCycles; dc++) {
    for (const lord of dhasaProgression) {
      let dd =
        method === 1
          ? getCharaDhasaDuration(pp, lord)
          : getCharaDhasaDurationPvnRao(pp, lord);
      if (dc === 1) {
        dd = 12.0 - dd;
      }
      if (incAntar) {
        const ddb = dd / 12;
        for (const bhukthi of bhukthis) {
          dhasas.push([lord, bhukthi, pyFormatJd(startJd, true), ddb]);
          startJd += ddb * SIDEREAL_YEAR;
        }
      } else {
        dhasas.push([lord, pyFormatJd(startJd, true), dd]);
        startJd += dd * SIDEREAL_YEAR;
      }
    }
  }
  return dhasas;
}

// ============================================================================
// 2. DRIG DHASA
// ============================================================================

// @parity: py=drig_dhasa
export function drigDhasaPy(
  planetPositions: unknown[],
  dob: DateLike,
  tob: TimeLike,
  includeAntardhasa = true,
): RaasiRow[] {
  const pp = normalizePositions(planetPositions);
  const incAntar = includeAntardhasa ?? true;
  let startJd = dobTobToJd(dob, tob);
  const pToH = getPlanetToHouseDict(pp);
  const ascHouse = pToH[-1] ?? pp[0]!.rasi;
  const ninthHouse = (ascHouse + 8) % 12;

  const dhasaProgression: number[] = [];
  for (let offset = 0; offset < 3; offset++) {
    const s = (ninthHouse + offset) % 12;
    const aspected = getAspectedKendrasOfRaasi(s, EVEN_FOOTED_SET.has(s));
    dhasaProgression.push(s, ...aspected);
  }

  const dhasaInfo: RaasiRow[] = [];
  for (const dhasaLord of dhasaProgression) {
    const dhasaDuration = pyRound(getNarayanaDashaDuration(pp, dhasaLord), 2);
    if (incAntar) {
      const bhukthis = standardRaasiAntardhasa(dhasaLord, pToH);
      const dd = dhasaDuration / 12;
      for (const bhukthiLord of bhukthis) {
        dhasaInfo.push([dhasaLord, bhukthiLord, pyFormatJd(startJd, true), dd]);
        startJd += dd * SIDEREAL_YEAR;
      }
    } else {
      dhasaInfo.push([dhasaLord, pyFormatJd(startJd, true), dhasaDuration]);
      startJd += dhasaDuration * SIDEREAL_YEAR;
    }
  }

  // Second cycle (matching Python exact indexing into dhasaInfo[c])
  let totalDuration = dhasaInfo.reduce((acc, row) => acc + (row[row.length - 1] as number), 0);
  for (let c = 0; c < dhasaProgression.length; c++) {
    const dhasaLord = dhasaProgression[c]!;
    const prevRow = dhasaInfo[c]!;
    const dhasaDuration = pyRound(12 - (prevRow[prevRow.length - 1] as number), 2);
    totalDuration += dhasaDuration;
    if (dhasaDuration <= 0) continue;
    if (incAntar) {
      const bhukthis = standardRaasiAntardhasa(dhasaLord, pToH);
      const dd = dhasaDuration / 12;
      for (const bhukthiLord of bhukthis) {
        dhasaInfo.push([dhasaLord, bhukthiLord, pyFormatJd(startJd, true), dd]);
        startJd += dd * SIDEREAL_YEAR;
      }
    } else {
      dhasaInfo.push([dhasaLord, pyFormatJd(startJd, true), dhasaDuration]);
      startJd += dhasaDuration * SIDEREAL_YEAR;
    }
    if (totalDuration >= HUMAN_LIFE_SPAN_NARAYANA) break;
  }

  return dhasaInfo;
}

// @parity: py=drig_dhasa_bhukthi
export function drigDhasaBhukthiPy(
  dob: DateLike,
  tob: TimeLike,
  place: Place,
  divisionalChartFactor = 1,
  includeAntardhasa = true,
): RaasiRow[] {
  const jd = dobTobToJd(dob, tob);
  const pp = getDivisionalPositionsWithAsc(jd, place, divisionalChartFactor ?? 1);
  return drigDhasaPy(pp, dob, tob, includeAntardhasa ?? true);
}

// ============================================================================
// 3. KALACHAKRA DHASA
// ============================================================================

const SAVYA_STARS_1 = new Set([0, 2, 6, 8, 12, 14, 18, 20, 24]);
const SAVYA_STARS_2 = new Set([1, 7, 13, 19, 25, 26]);
const APASAVYA_STARS_1 = new Set([3, 9, 15, 21]);
const KALACHAKRA_RASIS: number[][][] = [
  [
    [0, 1, 2, 3, 4, 5, 6, 7, 8],
    [9, 10, 11, 7, 6, 5, 3, 4, 2],
    [1, 0, 11, 10, 9, 8, 0, 1, 2],
    [3, 4, 5, 6, 7, 8, 9, 10, 11],
  ],
  [
    [7, 6, 5, 3, 4, 2, 1, 0, 11],
    [10, 9, 8, 0, 1, 2, 3, 4, 5],
    [6, 7, 8, 9, 10, 11, 7, 6, 5],
    [3, 4, 2, 1, 0, 11, 10, 9, 8],
  ],
  [
    [8, 9, 10, 11, 0, 1, 2, 4, 3],
    [5, 6, 7, 11, 10, 9, 8, 7, 6],
    [5, 4, 3, 2, 1, 0, 8, 9, 10],
    [11, 0, 1, 2, 4, 3, 5, 6, 7],
  ],
  [
    [11, 10, 9, 8, 7, 6, 5, 4, 3],
    [2, 1, 0, 8, 9, 10, 11, 0, 1],
    [2, 4, 3, 5, 6, 7, 11, 10, 9],
    [8, 7, 6, 5, 4, 3, 2, 1, 0],
  ],
];
const KALACHAKRA_PARAMAYUSH: number[][] = [
  [100, 85, 83, 86],
  [100, 85, 83, 86],
  [86, 83, 85, 100],
  [86, 83, 85, 100],
];
const KALACHAKRA_DHASA_DURATION = [7, 16, 9, 21, 5, 9, 16, 7, 10, 4, 4, 10];
const KALACHAKRA_RASIS_LIST = KALACHAKRA_RASIS.flat(2);

// @parity: py=antardhasa
export function kalachakraAntardhasaPy(
  dhasaIndexAtBirth: number,
  dpIndex: number,
  _paramayush: number,
  kcIndex: number,
  paadham: number,
): [number[], number[]] | [] {
  const dpBegin = kcIndex * 9 * 4 + paadham * 9 + dhasaIndexAtBirth + dpIndex;
  const antardhasaProgression = KALACHAKRA_RASIS_LIST.slice(dpBegin, dpBegin + 9);
  const rawDurations = antardhasaProgression.map((r) => KALACHAKRA_DHASA_DURATION[r]!);
  if (rawDurations.length === 0) return [];
  const dhasaDuration = rawDurations[0]!;
  const sumDur = rawDurations.reduce((a, b) => a + b, 0);
  const fraction = dhasaDuration / sumDur;
  const antardhasaDuration = rawDurations.map((ad) => ad * fraction);
  return [antardhasaProgression, antardhasaDuration];
}

// @parity: py=kalachakra_dhasa
export function kalachakraDhasaPy(
  planetLongitude: number,
  jd: number,
  includeAntardhasa = true,
): RaasiRow[] {
  const incAntar = includeAntardhasa ?? true;
  const oneStar = 360.0 / 27;
  const onePaadha = 360.0 / 108;
  const nakshatra = Math.floor(planetLongitude / oneStar); // 0-indexed
  const paadham = Math.floor((planetLongitude - nakshatra * oneStar) / onePaadha); // 0..3

  let kcIndex = 3;
  if (SAVYA_STARS_1.has(nakshatra)) kcIndex = 0;
  else if (SAVYA_STARS_2.has(nakshatra)) kcIndex = 1;
  else if (APASAVYA_STARS_1.has(nakshatra)) kcIndex = 2;

  const baseProgression = KALACHAKRA_RASIS[kcIndex]![paadham]!;
  const paramayush = KALACHAKRA_PARAMAYUSH[kcIndex]![paadham]!;
  const baseDurations = baseProgression.map((r) => KALACHAKRA_DHASA_DURATION[r]!);

  const nakStartLong = nakshatra * oneStar + paadham * onePaadha;
  const travelFrac = (planetLongitude - nakStartLong) / onePaadha;
  const paramayushCompleted = travelFrac * paramayush;

  const cumsum: number[] = [];
  let acc = 0;
  for (const d of baseDurations) {
    acc += d;
    cumsum.push(acc);
  }
  const dhasaIndexAtBirth = cumsum.findIndex((c) => c > paramayushCompleted);
  const remainingAtBirth = cumsum[dhasaIndexAtBirth]! - paramayushCompleted;

  let kcIndexNext = kcIndex;
  const paadhamNext = (paadham + 1) % 4;
  if (paadham === 3) {
    if (kcIndex === 0) kcIndexNext = 1;
    else if (kcIndex === 1) kcIndexNext = 0;
    else if (kcIndex === 2) kcIndexNext = 3;
    else if (kcIndex === 3) kcIndexNext = 2;
  }

  const progression = [
    ...baseProgression.slice(dhasaIndexAtBirth),
    ...KALACHAKRA_RASIS[kcIndexNext]![paadhamNext]!.slice(0, dhasaIndexAtBirth),
  ];
  const durations = progression.map((r) => KALACHAKRA_DHASA_DURATION[r]!);
  durations[0] = remainingAtBirth;

  let dhasaStartJd = jd;
  const dpNew: RaasiRow[] = [];

  for (let i = 0; i < progression.length; i++) {
    const ds = progression[i]!;
    const dd = durations[i]!;
    let ad = kalachakraAntardhasaPy(dhasaIndexAtBirth, i, paramayush, kcIndexNext, paadham);
    if (ad.length === 0) {
      ad = [progression, progression.map((r) => KALACHAKRA_DHASA_DURATION[r]!)];
    }
    const [adLords, adDurs] = ad as [number[], number[]];
    if (incAntar) {
      for (let b = 0; b < adLords.length; b++) {
        const bhukthiLord = adLords[b]!;
        const bhukthiDur = adDurs[b]!;
        dpNew.push([ds, bhukthiLord, pyFormatJd(dhasaStartJd, true), pyRound(bhukthiDur, 2)]);
        dhasaStartJd += bhukthiDur * SIDEREAL_YEAR;
      }
    } else {
      dpNew.push([ds, pyFormatJd(dhasaStartJd, true), pyRound(dd, 2)]);
    }
    // Note: Python unconditionally adds dd * sidereal_year after the if/else block!
    dhasaStartJd += dd * SIDEREAL_YEAR;
  }
  return dpNew;
}

// @parity: py=get_dhasa_bhukthi
export async function kalachakraGetDhasaBhukthiPy(
  dob: DateLike,
  tob: TimeLike,
  place: Place,
  divisionalChartFactor = 1,
  dhasaStartingPlanet: number | string = 1,
  includeAntardhasa = true,
  starPositionFromMoon = 1,
): Promise<RaasiRow[]> {
  const jd = dobTobToJd(dob, tob);
  const planetLong = await resolveStartingPlanetLongitude(
    dhasaStartingPlanet ?? 1,
    jd,
    place,
    divisionalChartFactor ?? 1,
    1,
    starPositionFromMoon ?? 1,
  );
  return kalachakraDhasaPy(planetLong, jd, includeAntardhasa ?? true);
}

// ============================================================================
// 4. KENDRADHI RASI DHASA (LAGNA & KARAKA)
// ============================================================================

function runKendradhiFromSeed(
  pp: PlanetPosition[],
  seedHouse: number,
  jdAtDob: number,
  includeAntardhasa: boolean,
): RaasiRow[] {
  const pToH = getPlanetToHouseDict(pp);
  const seventhHouse = (seedHouse + 6) % 12;
  const dhasaSeedSign = getStrongerRasi(pp, seedHouse, seventhHouse);

  let direction = 0;
  if (pToH[6] === dhasaSeedSign) direction = 1;
  else if (pToH[8] === dhasaSeedSign) direction = -1;
  else if (ODD_SIGNS.has(dhasaSeedSign)) direction = 1;
  else if (EVEN_SIGNS.has(dhasaSeedSign)) direction = -1;

  const dhasaProgression = KENDRA_ORDER.map((k) => pyMod(dhasaSeedSign + direction * (k - 1), 12));
  const dhasaInfo: RaasiRow[] = [];
  let startJd = jdAtDob;

  for (const dhasaLord of dhasaProgression) {
    const dhasaDuration = getNarayanaDashaDuration(pp, dhasaLord);
    if (includeAntardhasa) {
      const bhukthis = standardRaasiAntardhasa(dhasaLord, pToH);
      const dd = dhasaDuration / 12;
      for (const bhukthiLord of bhukthis) {
        dhasaInfo.push([dhasaLord, bhukthiLord, pyFormatJd(startJd, true), dd]);
        startJd += dd * SIDEREAL_YEAR;
      }
    } else {
      dhasaInfo.push([dhasaLord, pyFormatJd(startJd, true), dhasaDuration]);
      startJd += dhasaDuration * SIDEREAL_YEAR;
    }
  }

  let totalDuration = dhasaInfo.reduce((acc, row) => acc + (row[row.length - 1] as number), 0);
  for (let c = 0; c < dhasaProgression.length; c++) {
    const dhasaLord = dhasaProgression[c]!;
    const prevRow = dhasaInfo[c]!;
    const dhasaDuration = 12 - (prevRow[prevRow.length - 1] as number);
    totalDuration += dhasaDuration;
    if (dhasaDuration <= 0) continue;
    if (includeAntardhasa) {
      const bhukthis = standardRaasiAntardhasa(dhasaLord, pToH);
      const dd = dhasaDuration / 12;
      for (const bhukthiLord of bhukthis) {
        dhasaInfo.push([dhasaLord, bhukthiLord, pyFormatJd(startJd, true), dd]);
        startJd += dd * SIDEREAL_YEAR;
      }
    } else {
      dhasaInfo.push([dhasaLord, pyFormatJd(startJd, true), dhasaDuration]);
      startJd += dhasaDuration * SIDEREAL_YEAR;
    }
    if (totalDuration >= HUMAN_LIFE_SPAN_NARAYANA) break;
  }

  return dhasaInfo;
}

// @parity: py=kendradhi_rasi_dhasa
export function kendradhiRasiDhasaPy(
  dob: DateLike,
  tob: TimeLike,
  place: Place,
  divisionalChartFactor = 1,
  includeAntardhasa = true,
): RaasiRow[] {
  const jdAtDob = dobTobToJd(dob, tob);
  const pp = getDivisionalPositionsWithAsc(jdAtDob, place, divisionalChartFactor ?? 1);
  const ascHouse = pp[0]!.rasi;
  return runKendradhiFromSeed(pp, ascHouse, jdAtDob, includeAntardhasa ?? true);
}

// @parity: py=lagna_kendradhi_rasi_dhasa
export function lagnaKendradhiRasiDhasaPy(
  dob: DateLike,
  tob: TimeLike,
  place: Place,
  divisionalChartFactor = 1,
): RaasiRow[] {
  return kendradhiRasiDhasaPy(dob, tob, place, divisionalChartFactor ?? 1, true);
}

// @parity: py=karaka_kendradhi_rasi_dhasa
export function karakaKendradhiRasiDhasaPy(
  dob: DateLike,
  tob: TimeLike,
  place: Place,
  divisionalChartFactor = 1,
  karakaIndex = 1,
  includeAntardhasa = true,
): RaasiRow[] {
  const kIdx = karakaIndex !== null && karakaIndex >= 1 && karakaIndex <= 8 ? karakaIndex : 1;
  const jdAtDob = dobTobToJd(dob, tob);
  const pp = getDivisionalPositionsWithAsc(jdAtDob, place, divisionalChartFactor ?? 1);
  const pToH = getPlanetToHouseDict(pp);
  const ak = getCharaKarakas(pp)[kIdx - 1]!;
  const akHouse = pToH[ak]!;
  return runKendradhiFromSeed(pp, akHouse, jdAtDob, includeAntardhasa ?? true);
}

// ============================================================================
// 5. MOOLA DHASA
// ============================================================================

// @parity: py=moola_dhasa
export function moolaDhasaPy(
  dob: DateLike,
  tob: TimeLike,
  place: Place,
  divisionalChartFactor = 1,
  years = 1,
  months = 1,
  sixtyHours = 1,
  includeAntardhasa = true,
): Array<[number, string, number[], number] | [number, string, number]> {
  const startJd = dobTobToJd(dob, tob);
  const pp = getPositionsWithSolarOffset(
    startJd,
    place,
    divisionalChartFactor ?? 1,
    years ?? 1,
    months ?? 1,
    sixtyHours ?? 1,
  );
  const pToH = getPlanetToHouseDict(pp);
  const ascHouse = pToH[-1] ?? pp[0]!.rasi;
  const seventhHouse = (ascHouse + 6) % 12;
  const dhasaSeedSign = getStrongerRasi(pp, ascHouse, seventhHouse);

  let direction = 0;
  if (pToH[6] === dhasaSeedSign) direction = 1;
  else if (pToH[8] === dhasaSeedSign) direction = -1;
  else if (ODD_SIGNS.has(dhasaSeedSign)) direction = 1;
  else if (EVEN_SIGNS.has(dhasaSeedSign)) direction = -1;

  const dhasaProgression = KENDRA_ORDER.map((k) => pyMod(dhasaSeedSign + direction * (k - 1), 12));
  const incAntar = includeAntardhasa ?? true;
  const periods: Array<[number, string, number[], number] | [number, string, number]> = [];

  let curJd = startJd;
  for (const sign of dhasaProgression) {
    const dhasaDuration = getNarayanaDashaDuration(pp, sign);
    const endJd = curJd + dhasaDuration * SIDEREAL_YEAR;
    const startStr = pyFormatJd(curJd, true);
    if (incAntar) {
      periods.push([sign, startStr, standardRaasiAntardhasa(sign, pToH), dhasaDuration]);
    } else {
      periods.push([sign, startStr, dhasaDuration]);
    }
    curJd = endJd;
  }

  let totalDuration = periods.reduce((acc, row) => acc + (row[row.length - 1] as number), 0);
  for (let c = 0; c < dhasaProgression.length; c++) {
    const sign = dhasaProgression[c]!;
    const prevRow = periods[c]!;
    const dhasaDuration = 12 - (prevRow[prevRow.length - 1] as number);
    totalDuration += dhasaDuration;
    if (dhasaDuration <= 0) continue;
    const endJd = curJd + dhasaDuration * SIDEREAL_YEAR;
    const startStr = pyFormatJd(curJd, true);
    if (incAntar) {
      periods.push([sign, startStr, standardRaasiAntardhasa(sign, pToH), dhasaDuration]);
    } else {
      periods.push([sign, startStr, dhasaDuration]);
    }
    curJd = endJd;
    if (totalDuration >= HUMAN_LIFE_SPAN_NARAYANA) break;
  }

  return periods;
}

// ============================================================================
// 6. NIRAYANA SHOOLA DHASA
// ============================================================================

// @parity: py=nirayana_shoola_dhasa
export function nirayanaShoolaDhasaPy(
  planetPositions: unknown[],
  dob: DateLike,
  tob: TimeLike,
  includeAntardhasa = true,
): RaasiRow[] {
  const pp = normalizePositions(planetPositions);
  const incAntar = includeAntardhasa ?? true;
  const pToH = getPlanetToHouseDict(pp);
  const ascHouse = pToH[-1] ?? pp[0]!.rasi;
  const secondHouse = (ascHouse + 1) % 12;
  const eighthHouse = (ascHouse + 7) % 12;
  const dhasaSeedSign = getStrongerRasi(pp, secondHouse, eighthHouse);

  const direction = EVEN_SIGNS.has(dhasaSeedSign) ? -1 : 1;
  const dhasaProgression = Array.from({ length: 12 }, (_, k) => pyMod(dhasaSeedSign + direction * k, 12));

  const dhasaInfo: RaasiRow[] = [];
  let startJd = dobTobToJd(dob, tob);
  for (const dhasaLord of dhasaProgression) {
    let dhasaDuration = 7;
    if (FIXED_SIGNS.has(dhasaLord)) dhasaDuration = 8;
    else if (DUAL_SIGNS.has(dhasaLord)) dhasaDuration = 9;

    if (incAntar) {
      const bhukthis = standardRaasiAntardhasa(dhasaLord, pToH);
      const dd = dhasaDuration / 12;
      for (const bhukthiLord of bhukthis) {
        dhasaInfo.push([dhasaLord, bhukthiLord, pyFormatJd(startJd, true), dd]);
        startJd += dd * SIDEREAL_YEAR;
      }
    } else {
      dhasaInfo.push([dhasaLord, pyFormatJd(startJd, true), dhasaDuration]);
      startJd += dhasaDuration * SIDEREAL_YEAR;
    }
  }

  let totalDuration = dhasaInfo.reduce((acc, row) => acc + (row[row.length - 1] as number), 0);
  for (let c = 0; c < dhasaProgression.length; c++) {
    const dhasaLord = dhasaProgression[c]!;
    const prevRow = dhasaInfo[c]!;
    const dhasaDuration = pyRound(12 - (prevRow[prevRow.length - 1] as number), 2);
    totalDuration += dhasaDuration;
    if (dhasaDuration <= 0) continue;
    if (incAntar) {
      const bhukthis = standardRaasiAntardhasa(dhasaLord, pToH);
      const dd = dhasaDuration / 12;
      for (const bhukthiLord of bhukthis) {
        dhasaInfo.push([dhasaLord, bhukthiLord, pyFormatJd(startJd, true), dd]);
        startJd += dd * SIDEREAL_YEAR;
      }
    } else {
      dhasaInfo.push([dhasaLord, pyFormatJd(startJd, true), dhasaDuration]);
      startJd += dhasaDuration * SIDEREAL_YEAR;
    }
    if (totalDuration >= HUMAN_LIFE_SPAN_NARAYANA) break;
  }
  return dhasaInfo;
}

// @parity: py=nirayana_shoola_dhasa_bhukthi
export function nirayanaShoolaDhasaBhukthiPy(
  dob: DateLike,
  tob: TimeLike,
  place: Place,
  divisionalChartFactor = 1,
  includeAntardhasa = true,
): RaasiRow[] {
  const jd = dobTobToJd(dob, tob);
  const pp = getDivisionalPositionsWithAsc(jd, place, divisionalChartFactor ?? 1);
  return nirayanaShoolaDhasaPy(pp, dob, tob, includeAntardhasa ?? true);
}

// ============================================================================
// 7. PADHANADHAMSA DHASA
// ============================================================================

// @parity: py=get_dhasa_antardhasa
export function padhanadhamsaGetDhasaAntardhasaPy(
  dob: DateLike,
  tob: TimeLike,
  place: Place,
  divisionalChartFactor = 1,
  years = 1,
  months = 1,
  sixtyHours = 1,
  includeAntardhasa = true,
): RaasiRow[] {
  const jdAtDob = dobTobToJd(dob, tob);
  const pp = getDivisionalPositionsWithAsc(jdAtDob, place, divisionalChartFactor ?? 1);
  const arudhaSign = bhavaArudhasFromPlanetPositions(pp)[0]!;
  const lordOfArudha = getHouseOwnerFromPlanetPositions(pp, arudhaSign, false);
  const navamsaPp = getDivisionalPositionsWithAsc(jdAtDob, place, 9);
  const navamsaArudhaSign = navamsaPp[lordOfArudha + 1]!.rasi;
  const arudhaSeventh = (navamsaArudhaSign + 6) % 12;
  const dhasaSeedSign = getStrongerRasi(navamsaPp, navamsaArudhaSign, arudhaSeventh);
  return narayanaDhasaCalculationPy(
    pp,
    dhasaSeedSign,
    dob,
    tob,
    place,
    years ?? 1,
    months ?? 1,
    sixtyHours ?? 1,
    includeAntardhasa ?? true,
    false,
  ) as RaasiRow[];
}

// ============================================================================
// 8. PARYAAYA DHASA
// ============================================================================

function paryaayaDuration(pp: PlanetPosition[], dhasaLord: number): number {
  const lordOwner = getHouseOwnerFromPlanetPositions(pp, dhasaLord, false);
  const houseOfLord = pp[lordOwner + 1]!.rasi;
  if (EVEN_SIGNS.has(dhasaLord)) {
    return pyMod(dhasaLord + 13 - houseOfLord, 12);
  }
  return pyMod(houseOfLord + 13 - dhasaLord, 12);
}

function paryaayaDhasaLords(pp: PlanetPosition[], dhasaSeed: number): number[] {
  if (DUAL_SIGNS.has(dhasaSeed)) {
    const ts = getTrinesOfRaasi(dhasaSeed);
    let sr = getStrongerRasi(pp, ts[0]!, ts[1]!);
    sr = getStrongerRasi(pp, sr, ts[2]!);
    const seq = [1, 5, 9, 2, 6, 10, 3, 7, 11, 4, 8, 12];
    return EVEN_FOOTED_SET.has(sr)
      ? seq.map((h) => pyMod(sr - h + 13, 12))
      : seq.map((h) => pyMod(sr + h - 1, 12));
  }
  if (MOVABLE_SIGNS.has(dhasaSeed)) {
    const ts = getQuadrantsOfRaasi(dhasaSeed);
    let sr = getStrongerRasi(pp, ts[0]!, ts[1]!);
    sr = getStrongerRasi(pp, sr, ts[2]!);
    sr = getStrongerRasi(pp, sr, ts[3]!);
    const seq = [1, 4, 7, 10, 2, 5, 8, 11, 3, 6, 9, 12];
    return EVEN_FOOTED_SET.has(sr)
      ? seq.map((h) => pyMod(sr - h + 13, 12))
      : seq.map((h) => pyMod(sr + h - 1, 12));
  }
  const sr = getStrongerRasi(pp, dhasaSeed, (dhasaSeed + 6) % 12);
  const seq = [1, 7, 2, 8, 3, 9, 4, 10, 5, 11, 6, 12];
  return EVEN_FOOTED_SET.has(sr)
    ? seq.map((h) => pyMod(sr - h + 13, 12))
    : seq.map((h) => pyMod(sr + h - 1, 12));
}

// @parity: py=get_dhasa_antardhasa
export function paryaayaGetDhasaAntardhasaPy(
  dob: DateLike,
  tob: TimeLike,
  place: Place,
  divisionalChartFactor = 6,
  years = 1,
  months = 1,
  sixtyHours = 1,
  includeAntardhasa = true,
  useTribhagiVariation = false,
): RaasiRow[] {
  const dcf = divisionalChartFactor ?? 6;
  const incAntar = includeAntardhasa ?? true;
  const useTribhagi = useTribhagiVariation ?? false;
  const tribhagiFactor = useTribhagi ? 1 / 3 : 1;
  const dhasaCycles = useTribhagi ? Math.trunc(2 / tribhagiFactor) : 2;

  const jdAtDob = dobTobToJd(dob, tob);
  const pp = getPositionsWithSolarOffset(
    jdAtDob,
    place,
    dcf,
    years ?? 1,
    months ?? 1,
    sixtyHours ?? 1,
  );
  const ascHouse = pp[0]!.rasi;
  const dhasaSeed = (ascHouse + dcf - 1) % 12;
  const dhasaLords = paryaayaDhasaLords(pp, dhasaSeed);

  const info: RaasiRow[] = [];
  let startJd = jdAtDob;
  for (let dc = 0; dc < dhasaCycles; dc++) {
    for (const dhasaLord of dhasaLords) {
      const duration = pyRound(paryaayaDuration(pp, dhasaLord) * tribhagiFactor, 2);
      const bhukthis = paryaayaDhasaLords(pp, dhasaLord);
      if (incAntar) {
        const dd = duration / 12;
        for (const bhukthiLord of bhukthis) {
          info.push([dhasaLord, bhukthiLord, pyFormatJd(startJd, true), dd]);
          startJd += dd * SIDEREAL_YEAR;
        }
      } else {
        info.push([dhasaLord, pyFormatJd(startJd, true), duration]);
        startJd += duration * SIDEREAL_YEAR;
      }
    }
  }
  return info;
}

// ============================================================================
// 9. SHOOLA DHASA
// ============================================================================

// @parity: py=shoola_dhasa
export function shoolaDhasaPy(
  planetPositions: unknown[],
  dob: DateLike,
  tob: TimeLike,
  includeAntardhasa = true,
): RaasiRow[] {
  const pp = normalizePositions(planetPositions);
  const incAntar = includeAntardhasa ?? true;
  let startJd = dobTobToJd(dob, tob);
  const pToH = getPlanetToHouseDict(pp);
  const ascHouse = pToH[-1] ?? pp[0]!.rasi;
  const seventhHouse = (ascHouse + 6) % 12;
  const dhasaSeedSign = getStrongerRasi(pp, ascHouse, seventhHouse);
  const dhasaProgression = Array.from({ length: 12 }, (_, k) => (dhasaSeedSign + k) % 12);

  const dhasaInfo: RaasiRow[] = [];
  for (const dhasaLord of dhasaProgression) {
    const dhasaDuration = 9;
    if (incAntar) {
      const bhukthis = standardRaasiAntardhasa(dhasaLord, pToH);
      const dd = dhasaDuration / 12;
      for (const bhukthiLord of bhukthis) {
        dhasaInfo.push([dhasaLord, bhukthiLord, pyFormatJd(startJd, true), dd]);
        startJd += dd * SIDEREAL_YEAR;
      }
    } else {
      dhasaInfo.push([dhasaLord, pyFormatJd(startJd, true), dhasaDuration]);
      startJd += dhasaDuration * SIDEREAL_YEAR;
    }
  }

  let totalDuration = dhasaInfo.reduce((acc, row) => acc + (row[row.length - 1] as number), 0);
  for (let c = 0; c < dhasaProgression.length; c++) {
    const dhasaLord = dhasaProgression[c]!;
    const prevRow = dhasaInfo[c]!;
    const dhasaDuration = pyRound(12 - (prevRow[prevRow.length - 1] as number), 2);
    totalDuration += dhasaDuration;
    if (dhasaDuration <= 0) continue;
    if (incAntar) {
      const bhukthis = standardRaasiAntardhasa(dhasaLord, pToH);
      const dd = dhasaDuration / 12;
      for (const bhukthiLord of bhukthis) {
        dhasaInfo.push([dhasaLord, bhukthiLord, pyFormatJd(startJd, true), dd]);
        startJd += dd * SIDEREAL_YEAR;
      }
    } else {
      dhasaInfo.push([dhasaLord, pyFormatJd(startJd, true), dhasaDuration]);
      startJd += dhasaDuration * SIDEREAL_YEAR;
    }
    if (totalDuration >= HUMAN_LIFE_SPAN_NARAYANA) break;
  }
  return dhasaInfo;
}

// @parity: py=shoola_dhasa_bhukthi
export function shoolaDhasaBhukthiPy(
  dob: DateLike,
  tob: TimeLike,
  place: Place,
  divisionalChartFactor = 1,
  includeAntardhasa = true,
): RaasiRow[] {
  const jd = dobTobToJd(dob, tob);
  const pp = getDivisionalPositionsWithAsc(jd, place, divisionalChartFactor ?? 1);
  return shoolaDhasaPy(pp, dob, tob, includeAntardhasa ?? true);
}

// ============================================================================
// 10. SUDASA DHASA
// ============================================================================

// @parity: py=sudasa_dhasa_from_planet_positions
export function sudasaDhasaFromPlanetPositionsPy(
  planetPositions: unknown[],
  sreeLagnaHouse: number,
  sreeLagnaLongitude: number,
  dob: DateLike,
  tob: TimeLike,
  includeAntardhasa = true,
): RaasiRow[] {
  const pp = normalizePositions(planetPositions);
  const incAntar = includeAntardhasa ?? true;
  const slFracLeft = (30 - sreeLagnaLongitude) / 30;
  let startJd = dobTobToJd(dob, tob);
  const pToH = getPlanetToHouseDict(pp);

  let direction = EVEN_SIGNS.has(sreeLagnaHouse) ? -1 : 1;
  if (pToH[6] === sreeLagnaHouse) direction = 1;
  else if (pToH[8] === sreeLagnaHouse) direction *= -1;

  const dhasaProgression = KENDRA_ORDER.map((k) => pyMod(sreeLagnaHouse + direction * (k - 1), 12));
  const dhasaInfo: RaasiRow[] = [];

  for (let s = 0; s < dhasaProgression.length; s++) {
    const dhasaLord = dhasaProgression[s]!;
    let dhasaDuration = pyRound(getNarayanaDashaDuration(pp, dhasaLord), 2);
    if (s === 0) dhasaDuration *= slFracLeft;
    if (incAntar) {
      const bhukthis = standardRaasiAntardhasa(dhasaLord, pToH);
      const dd = dhasaDuration / 12;
      for (const bhukthiLord of bhukthis) {
        dhasaInfo.push([dhasaLord, bhukthiLord, pyFormatJd(startJd, true), pyRound(dd, 2)]);
        startJd += dd * SIDEREAL_YEAR;
      }
    } else {
      dhasaInfo.push([dhasaLord, pyFormatJd(startJd, true), pyRound(dhasaDuration, 2)]);
      startJd += dhasaDuration * SIDEREAL_YEAR;
    }
  }

  let totalDuration = dhasaInfo.reduce((acc, row) => acc + (row[row.length - 1] as number), 0);
  for (let c = 0; c < dhasaProgression.length; c++) {
    const dhasaLord = dhasaProgression[c]!;
    const prevRow = dhasaInfo[c]!;
    const dhasaDuration = pyRound(
      c === 0
        ? 12 - getNarayanaDashaDuration(pp, dhasaLord)
        : 12 - (prevRow[prevRow.length - 1] as number),
      2,
    );
    totalDuration += dhasaDuration;
    if (dhasaDuration <= 0) continue;
    if (incAntar) {
      const bhukthis = standardRaasiAntardhasa(dhasaLord, pToH);
      const dd = dhasaDuration / 12;
      for (const bhukthiLord of bhukthis) {
        dhasaInfo.push([dhasaLord, bhukthiLord, pyFormatJd(startJd, true), dd]);
        startJd += dd * SIDEREAL_YEAR;
      }
    } else {
      dhasaInfo.push([dhasaLord, pyFormatJd(startJd, true), dhasaDuration]);
      startJd += dhasaDuration * SIDEREAL_YEAR;
    }
    if (totalDuration >= HUMAN_LIFE_SPAN_NARAYANA) break;
  }

  return dhasaInfo;
}

// @parity: py=sudasa_dhasa_bhukthi
export async function sudasaDhasaBhukthiPy(
  dob: DateLike,
  tob: TimeLike,
  place: Place,
  divisionalChartFactor = 1,
  includeAntardhasa = true,
): Promise<RaasiRow[]> {
  const jd = dobTobToJd(dob, tob);
  const dcf = divisionalChartFactor ?? 1;
  const [slHouse, slLong] = await sreeLagnaAsync(jd, place, dcf);
  const pp = getDivisionalPositionsWithAsc(jd, place, dcf);
  return sudasaDhasaFromPlanetPositionsPy(pp, slHouse, slLong, dob, tob, includeAntardhasa ?? true);
}
