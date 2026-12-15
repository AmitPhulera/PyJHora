/**
 * Lagnamsaka Dasha System
 * Ported from PyJHora lagnamsaka.py
 * 
 * Uses the Ascendant sign in Navamsa (D-9) as the seed for Narayana Dasha
 * Calculate D9, find Ascendant sign, then run Narayana on the requested chart (D-1 usually)
 */

import type { Place } from '../../types';
import type { DateLike, TimeLike } from '../../utils/julian';
import { dobTobToJd, getDivisionalPositionsWithAsc } from '../parity-helpers';
import {
  getNarayanaDashaBhukti,
  narayanaDhasaCalculationPy,
  type NarayanaPyRow,
  type NarayanaResult,
} from './narayana';

// ============================================================================
// MAIN FUNCTION
// ============================================================================

/**
 * Get Lagnamsaka Dasha periods
 * Seed = Ascendant in Navamsa (D-9)
 * Logic = Narayana Dasha
 */
// @parity: py=get_dhasa_antardhasa
export function getLagnamsakaDashaBhukti(
  jd: number,
  place: Place,
  options: {
    divisionalChartFactor?: number;
    includeBhuktis?: boolean;
  } = {}
): NarayanaResult {
  const {
    divisionalChartFactor = 1,
    includeBhuktis = true
  } = options;
  
  // 1. Calculate Navamsa (D-9) positions with real Ascendant at index 0
  const navamsaPositions = getDivisionalPositionsWithAsc(jd, place, 9);
  const navamsaLagna = navamsaPositions.find(p => p.planet === -1)?.rasi ?? navamsaPositions[0]?.rasi ?? 0;
  
  return getNarayanaDashaBhukti(jd, place, {
    divisionalChartFactor,
    includeBhuktis,
    seedSignOverride: navamsaLagna
  });
}

// ============================================================================
// PYTHON 1:1 PARITY ADAPTER FOR lagnamsaka
// ============================================================================

// @parity: py=get_dhasa_antardhasa
export function lagnamsakaGetDhasaAntardhasaPy(
  dob: DateLike,
  tob: TimeLike,
  place: Place,
  divisionalChartFactor = 1,
  years = 1,
  months = 1,
  sixtyHours = 1,
  includeAntardhasa = true,
): NarayanaPyRow[] {
  const jdAtDob = dobTobToJd(dob, tob);
  const navamsaPositions = getDivisionalPositionsWithAsc(jdAtDob, place, 9);
  const dhasaSeedSign = navamsaPositions[0]!.rasi;
  const planetPositions = getDivisionalPositionsWithAsc(jdAtDob, place, divisionalChartFactor);
  return narayanaDhasaCalculationPy(
    planetPositions, dhasaSeedSign, dob, tob, place,
    years, months, sixtyHours, includeAntardhasa, false,
  );
}
