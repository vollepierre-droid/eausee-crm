import { describe, expect, it } from 'vitest';
import { chargerReglage } from './reglage.js';
import {
  dateDans,
  estOuvre,
  instantParis,
  minutesParis,
  plusJours,
  prochainOuvre,
} from './temps.js';

describe('heure de Paris', () => {
  it('garde 9 h à Paris de part et d’autre du changement d’heure', () => {
    expect(instantParis('2027-03-26', 540).toISOString()).toBe('2027-03-26T08:00:00.000Z');
    expect(instantParis('2027-03-29', 540).toISOString()).toBe('2027-03-29T07:00:00.000Z');
    expect(instantParis('2026-10-26', 540).toISOString()).toBe('2026-10-26T08:00:00.000Z');
    expect(minutesParis(new Date('2027-03-29T07:00:00Z'))).toBe(540);
    expect(minutesParis(new Date('2026-11-30T23:00:00Z'))).toBe(0);
  });
  it('calcule les jours', () => {
    expect(plusJours('2026-11-30', 1)).toBe('2026-12-01');
    expect(plusJours('2026-12-01', -1)).toBe('2026-11-30');
    expect(estOuvre('2026-12-05')).toBe(false);
    expect(estOuvre('2026-12-07')).toBe(true);
  });
  it('saute le week-end', () => {
    expect(prochainOuvre('2026-12-04')).toBe('2026-12-07');
    expect(prochainOuvre('2026-12-07')).toBe('2026-12-08');
  });
});

describe('date à tant de jours', () => {
  const reglage = chargerReglage(null);
  it('avance au jour ouvré, à l’heure de report', () => {
    expect(dateDans('2026-12-04', 1, reglage)).toEqual(instantParis('2026-12-07', 570));
    expect(dateDans('2026-12-01', 3, reglage)).toEqual(instantParis('2026-12-04', 570));
  });
});
