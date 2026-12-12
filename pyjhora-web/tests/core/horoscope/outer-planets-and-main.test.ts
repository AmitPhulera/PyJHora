/**
 * Tests for outer-planet support (Uranus, Neptune, Pluto) matching Python's
 * const._INCLUDE_URANUS_TO_PLUTO / drik.set_sideral_planets / drik.set_tropical_planets,
 * plus full parity coverage of Horoscope class methods in horoscope/main.ts.
 */
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  initializeEphemeris,
  setAyanamsaMode,
} from '../../../src/core/ephemeris/swe-adapter';
import {
  dhasavargaAsync,
  getActivePlanetList,
  getIncludeUranusToPluto,
  planetaryPositions,
  resetDefaultPlanets,
  setIncludeUranusToPluto,
  setSiderealPlanets,
  setTropicalPlanets,
} from '../../../src/core/panchanga/drik';
import {
  Horoscope,
  getCharaKarakasFromJd,
} from '../../../src/core/horoscope/main';
import { URANUS, NEPTUNE, PLUTO, RAHU, KETU } from '../../../src/core/constants';
import { gregorianToJulianDay } from '../../../src/core/utils/julian';
import type { Place } from '../../../src/core/types';

const chennai: Place = {
  name: 'Chennai',
  latitude: 13.0878,
  longitude: 80.2785,
  timezone: 5.5,
};
const dob = { year: 1996, month: 12, day: 7 };
const tob = { hour: 10, minute: 34, second: 0 };
const jd = gregorianToJulianDay(dob, tob);

beforeAll(async () => {
  await initializeEphemeris();
  setAyanamsaMode('LAHIRI');
});

afterEach(() => {
  setIncludeUranusToPluto(true);
  resetDefaultPlanets();
});

describe('Outer Planets (Uranus, Neptune, Pluto) Parity', () => {
  it('defaults to 9 Vedic planets (Sun..Ketu) and _includeUranusToPluto=true', () => {
    expect(getIncludeUranusToPluto()).toBe(true);
    expect(getActivePlanetList()).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    const pp = planetaryPositions(jd, chennai);
    expect(pp.length).toBe(9);
  });

  it('setSiderealPlanets adds Uranus, Neptune, Pluto when _includeUranusToPluto=true', async () => {
    setIncludeUranusToPluto(true);
    setSiderealPlanets();
    expect(getActivePlanetList()).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, URANUS, NEPTUNE, PLUTO]);

    const pp = planetaryPositions(jd, chennai);
    expect(pp.length).toBe(12);
    // 1996-12-07 Lahiri sidereal: Uranus in Capricorn (9), Neptune in Capricorn (9), Pluto in Scorpio (7)
    const byId = new Map(pp.map(([id, deg, rasi]) => [id, { deg, rasi }]));
    expect(byId.get(URANUS)!.rasi).toBe(9);
    expect(byId.get(NEPTUNE)!.rasi).toBe(9);
    expect(byId.get(PLUTO)!.rasi).toBe(7);

    const dv = await dhasavargaAsync(jd, chennai, 1);
    expect(dv.length).toBe(12);
    expect(dv[9]![0]).toBe(URANUS);
    expect(dv[10]![0]).toBe(NEPTUNE);
    expect(dv[11]![0]).toBe(PLUTO);
  });

  it('setSiderealPlanets omits outer planets when _includeUranusToPluto=false', () => {
    setIncludeUranusToPluto(false);
    setSiderealPlanets();
    expect(getActivePlanetList()).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(planetaryPositions(jd, chennai).length).toBe(9);
  });

  it('setTropicalPlanets includes Uranus..Pluto and excludes Rahu/Ketu', () => {
    setTropicalPlanets();
    const list = getActivePlanetList();
    expect(list).toContain(URANUS);
    expect(list).toContain(NEPTUNE);
    expect(list).toContain(PLUTO);
    expect(list).not.toContain(RAHU);
    expect(list).not.toContain(KETU);
    expect(list.length).toBe(10);
    expect(planetaryPositions(jd, chennai).length).toBe(10);
  });
});

describe('Horoscope Class Complete Method Parity', () => {
  const horo = new Horoscope({
    date: dob,
    time: tob,
    place: chennai,
    ayanamsaMode: 'LAHIRI',
  });

  it('getHoroscopeChartCounter maps D1/D9/names accurately', () => {
    expect(horo.getHoroscopeChartCounter('D1')).toBe(0);
    expect(horo.getHoroscopeChartCounter('rasi')).toBe(0);
    expect(horo.getHoroscopeChartCounter('D9')).toBe(8);
    expect(horo.getHoroscopeChartCounter('navamsa')).toBe(8);
    expect(horo.getHoroscopeChartCounter('D60')).toBe(19);
  });

  it('getSpecialPlanetsForMixedChart returns 12-house upagraha chart', async () => {
    const res = await horo.getSpecialPlanetsForMixedChart(1, 1, 9, 1);
    expect(res.Upagraha).toBeDefined();
    expect(res.Upagraha!.length).toBe(12);
    expect(res.Upagraha!.join('')).toContain('Md');
  });

  it('getSpecialLagnasForMixedChart returns 12-house special lagnas chart', () => {
    const res = horo.getSpecialLagnasForMixedChart(1, 1, 9, 1);
    expect(res['Special Lagnas']).toBeDefined();
    expect(res['Special Lagnas']!.length).toBe(12);
    const combined = res['Special Lagnas']!.join('');
    for (const code of ['HL', 'BL', 'GL', 'SL', 'IL', 'VaL']) {
      expect(combined).toContain(code);
    }
  });

  it('getSphutasForChart and getSphutasForMixedChart return 12-house sphuta charts', () => {
    const d1 = horo.getSphutasForChart(1, 1);
    const mixed = horo.getSphutasForMixedChart(1, 1, 9, 1);
    expect(d1.sphuta!.length).toBe(12);
    expect(mixed.sphuta!.length).toBe(12);
    expect(d1.sphuta!.join('')).toContain('yogi');
  });

  it('getAvaSahaYogaInfoForChart and getAvaSahaYogaForMixedChart format yogi/avayogi/sahayogi', () => {
    const key = 'Yogi Sphuta, Avayogi Sphuta, Sahayogi';
    const d1 = horo.getAvaSahaYogaInfoForChart(1, 1);
    const mixed = horo.getAvaSahaYogaForMixedChart(1, 1, 9, 1);
    expect(d1[key]).toContain('Yogi Sphuta Raasi:');
    expect(d1[key]).toContain('Sahayogi Planet:');
    expect(d1[key]).toContain('Avayogi Sphuta Planet:');
    expect(mixed[key]).toContain('Yogi Sphuta Raasi:');
  });

  it('getSahams returns 12-house chart and all 36 Saham entries', () => {
    const [chartDict, info] = horo.getSahams();
    expect(chartDict.Saham!.length).toBe(12);
    expect(Object.keys(info).length).toBe(36);
    expect(info['Punya Saham']).toBeDefined();
    expect(info['Vivaha Saham']).toBeDefined();
  });

  it('module-level getCharaKarakasFromJd matches Horoscope.getCharaKarakas', () => {
    const modRes = getCharaKarakasFromJd(jd, chennai, 'LAHIRI');
    const clsRes = horo.getCharaKarakas();
    expect(modRes).toEqual(clsRes);
    expect(modRes.length).toBe(8);
  });
});
