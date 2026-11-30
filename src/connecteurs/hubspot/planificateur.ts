export type Planificateur = { maintenant(): Promise<void>; arreter(): void };

// Runs once at start, then on each interval; a pass still running is never doubled.
export function demarrerPlanificateur(
  intervalSec: number,
  executer: () => Promise<unknown>,
): Planificateur {
  let enCours: Promise<void> | null = null;
  const maintenant = () => {
    enCours ??= Promise.resolve()
      .then(executer)
      .then(
        () => {},
        (error: unknown) => console.error('Synchronisation en échec :', error),
      )
      .finally(() => {
        enCours = null;
      });
    return enCours;
  };
  const minuteur = setInterval(() => void maintenant(), intervalSec * 1000);
  void maintenant();
  return { maintenant, arreter: () => clearInterval(minuteur) };
}
