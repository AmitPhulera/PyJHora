/**
 * Shared helpers for 1:1 Python <-> TypeScript dhasa parity.
 *
 * Uses the real Swiss Ephemeris WASM ascendant (never Sun-as-Lagna proxy)
 * and formats dates/tuples identically to PyJHora's dhasa modules.
 */

import type { Place, JhoraDate, JhoraTime } from '../types';
import { getDivisionalChart, type PlanetPosition } from '../horoscope/charts';
import { ascendant, getPlanetLongitude } from '../panchanga/drik';
import { ascendantFullAsync } from '../ephemeris/swe-adapter';
import { julianDayNumber, julianDayToGregorian, type DateLike, type TimeLike } from '../utils/julian';

/**
 * Compute D1 (or divisional) PlanetPosition[] with REAL ascendant at index 0 (planet = -1)
 * followed by Sun(0)..Ketu(8). Sync version uses WASM swe_houses_ex when initialized,
 * or exact analytical spherical-trig ascendant fallback (~4 arcsec).
 */
export function getDivisionalPositionsWithAsc(
  jd: number,
  place: Place,
  divisionalChartFactor = 1,
  chartMethod = 1,
): PlanetPosition[] {
  const asc = ascendant(jd, place);
  const d1: PlanetPosition[] = [{ planet: -1, rasi: asc[0], longitude: asc[1] }];
  for (let p = 0; p <= 8; p++) {
    const lon = getPlanetLongitude(jd, place, p);
    d1.push({ planet: p, rasi: Math.floor(lon / 30), longitude: lon % 30 });
  }
  return divisionalChartFactor > 1
    ? getDivisionalChart(d1, divisionalChartFactor, chartMethod)
    : d1;
}

/**
 * Async version using Swiss Ephemeris WASM ascendantFullAsync.
 */
export async function getDivisionalPositionsWithAscAsync(
  jd: number,
  place: Place,
  divisionalChartFactor = 1,
  chartMethod = 1,
): Promise<PlanetPosition[]> {
  const asc = await ascendantFullAsync(jd, place);
  const d1: PlanetPosition[] = [{ planet: -1, rasi: asc[0], longitude: asc[1] }];
  for (let p = 0; p <= 8; p++) {
    const lon = getPlanetLongitude(jd, place, p);
    d1.push({ planet: p, rasi: Math.floor(lon / 30), longitude: lon % 30 });
  }
  return divisionalChartFactor > 1
    ? getDivisionalChart(d1, divisionalChartFactor, chartMethod)
    : d1;
}

export function normalizeDob(dob: DateLike): JhoraDate {
  if (Array.isArray(dob)) return { year: dob[0], month: dob[1], day: dob[2] };
  return { year: dob.year, month: dob.month, day: dob.day };
}

export function normalizeTob(tob: TimeLike): JhoraTime {
  if (Array.isArray(tob)) return { hour: tob[0] ?? 0, minute: tob[1] ?? 0, second: tob[2] ?? 0 };
  return { hour: tob.hour, minute: tob.minute, second: tob.second };
}

export function dobTobToJd(dob: DateLike, tob: TimeLike): number {
  return julianDayNumber(normalizeDob(dob), normalizeTob(tob));
}

/** Format float hours as HH:MM:SS (24h), matching Python utils.to_dms(fh, use_24hour_format=True). */
export function pyToDms24(hours: number): string {
  const sign = hours < 0 ? '-' : '';
  const absH = Math.abs(hours);
  let hh = Math.floor(absH);
  const remM = (absH - hh) * 60;
  let mm = Math.floor(remM);
  let ss = Math.round((remM - mm) * 60);
  if (ss >= 60) { ss -= 60; mm += 1; }
  if (mm >= 60) { mm -= 60; hh += 1; }
  return `${sign}${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

/**
 * Format JD as 'YYYY-MM-DD HH:MM:SS' (matching Python's `f"{y}-{m:02d}-{d:02d} {to_dms(fh)}"`
 * or `utils.julian_day_to_date_time_string` when `includeTime=true`),
 * or 'YYYY-MM-DD' when `includeTime=false`.
 */
export function pyFormatJd(jd: number, includeTime = true): string {
  const { date } = julianDayToGregorian(jd);
  const frac = (jd + 0.5) - Math.floor(jd + 0.5);
  const hrs = frac * 24;
  const datePart = `${date.year}-${String(date.month).padStart(2, '0')}-${String(date.day).padStart(2, '0')}`;
  if (!includeTime) return datePart;
  return `${datePart} ${pyToDms24(hrs)}`;
}

/** Python round-half-to-even to `decimals` places. */
export function pyRound(x: number, decimals = 2): number {
  if (!Number.isFinite(x)) return x;
  const neg = x < 0;
  const a = Math.abs(x);
  const factor = Math.pow(10, decimals);
  const [intPart, fracPart = ''] = a.toFixed(20).split('.');
  const base = Number(intPart) * factor + Number((fracPart + '0'.repeat(decimals)).slice(0, decimals));
  const rest = fracPart.slice(decimals).replace(/0+$/, '');
  let r: number;
  if (rest === '') r = base;
  else if (rest === '5') r = base % 2 === 0 ? base : base + 1;
  else if (rest.charCodeAt(0) >= 53) r = base + 1;
  else r = base;
  return (neg ? -r : r) / factor;
}
