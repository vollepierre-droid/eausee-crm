import { describe, expect, it } from 'vitest';
import { ventiler } from './ventilation.js';

const n = (nombre: number, minutes = 20) =>
  Array.from({ length: nombre }, (_, i) => ({ cle: `a${i + 1}`, minutes }));
const tailles = (r: ReturnType<typeof ventiler>) => r.repartition.map((j) => j.cles.length);
// Tuesday 1 December 2026.
const base = { depuis: '2026-12-01', parJour: 5, capacite: () => 480 };

describe('ventilation', () => {
  it('découpe 11 actions en 5, 4, 2 à partir du lendemain, dans l’ordre', () => {
    const r = ventiler({ ...base, actions: n(11) });
    expect(tailles(r)).toEqual([5, 4, 2]);
    expect(r.repartition.map((j) => j.jour)).toEqual(['2026-12-02', '2026-12-03', '2026-12-04']);
    expect(r.repartition.flatMap((j) => j.cles)).toEqual(n(11).map((a) => a.cle));
    expect(r.sansPlace).toEqual([]);
  });
  it('respecte la capacité avant le nombre', () => {
    expect(tailles(ventiler({ ...base, actions: n(6), capacite: () => 45 }))).toEqual([2, 2, 2]);
  });
  it('saute le week-end et un jour plein', () => {
    const r = ventiler({
      ...base,
      actions: n(15),
      capacite: (j) => (j === '2026-12-03' ? 0 : 480),
    });
    expect(r.repartition.map((j) => j.jour)).toEqual(['2026-12-02', '2026-12-04', '2026-12-07']);
  });
  it('garde une action seule quand aucun autre découpage ne tient', () => {
    expect(tailles(ventiler({ ...base, actions: n(3), capacite: () => 40 }))).toEqual([2, 1]);
    const r = ventiler({
      ...base,
      actions: n(6),
      capacite: (j) => (j === '2026-12-02' ? 480 : 25),
    });
    expect(tailles(r)).toEqual([5, 1]);
  });
  it('signale ce qui n’a pas de place sans bloquer les suivantes', () => {
    const r = ventiler({
      ...base,
      actions: [{ cle: 'longue', minutes: 600 }, ...n(1)],
    });
    expect(r.sansPlace).toEqual(['longue']);
    expect(r.repartition).toEqual([{ jour: '2026-12-02', cles: ['a1'] }]);
  });
  it('s’arrête après 60 jours ouvrés', () => {
    const r = ventiler({ ...base, parJour: 1, actions: n(62) });
    expect(r.repartition).toHaveLength(60);
    expect(r.sansPlace).toEqual(['a61', 'a62']);
  });
});
