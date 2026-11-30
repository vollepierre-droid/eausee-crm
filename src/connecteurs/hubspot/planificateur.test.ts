import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demarrerPlanificateur } from './planificateur.js';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('planificateur', () => {
  it('passe au démarrage puis à chaque intervalle, jusqu’à l’arrêt', async () => {
    const executer = vi.fn(async () => {});
    const p = demarrerPlanificateur(300, executer);
    await vi.advanceTimersByTimeAsync(0);
    expect(executer).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(600_000);
    expect(executer).toHaveBeenCalledTimes(3);
    p.arreter();
    await vi.advanceTimersByTimeAsync(600_000);
    expect(executer).toHaveBeenCalledTimes(3);
  });

  it('ne chevauche jamais le passage précédent', async () => {
    let finir = () => {};
    const executer = vi.fn(() => new Promise<void>((r) => (finir = r)));
    const p = demarrerPlanificateur(1, executer);
    await vi.advanceTimersByTimeAsync(5000);
    const attente = p.maintenant();
    expect(executer).toHaveBeenCalledTimes(1);
    finir();
    await attente;
    await vi.advanceTimersByTimeAsync(1000);
    expect(executer).toHaveBeenCalledTimes(2);
    p.arreter();
  });

  it('continue après une exception', async () => {
    const executer = vi.fn(async () => {
      throw new Error('panne');
    });
    const p = demarrerPlanificateur(1, executer);
    await vi.advanceTimersByTimeAsync(1000);
    expect(executer).toHaveBeenCalledTimes(2);
    await expect(p.maintenant()).resolves.toBeUndefined();
    p.arreter();
  });
});
