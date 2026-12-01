import { prochainOuvre } from '../planification/temps.js';

export type AVentiler = { cle: string; minutes: number };
export type Jour = { jour: string; cles: string[] };
const HORIZON = 60;

// Spreads the actions over the next working days, in the order received: no more than `parJour`
// a day, and no more minutes than the day has left.
export function ventiler(e: {
  actions: AVentiler[];
  depuis: string;
  parJour: number;
  capacite: (jour: string) => number;
}): { repartition: Jour[]; sansPlace: string[] } {
  let restantes = e.actions;
  const jours: { jour: string; capacite: number; actions: AVentiler[] }[] = [];
  let jour = e.depuis;
  for (let i = 0; i < HORIZON && restantes.length; i++) {
    jour = prochainOuvre(jour);
    const capacite = e.capacite(jour);
    const prises: AVentiler[] = [];
    let libre = capacite;
    restantes = restantes.filter((a) => {
      if (prises.length >= e.parJour || a.minutes > libre) return true;
      prises.push(a);
      libre -= a.minutes;
      return false;
    });
    if (prises.length) jours.push({ jour, capacite, actions: prises });
  }
  // A day for a single action is avoided when the day before can spare one.
  const [avant, dernier] = jours.slice(-2);
  if (dernier && avant && dernier.actions.length === 1 && avant.actions.length >= 3) {
    const deplacee = avant.actions.at(-1)!;
    if (dernier.actions[0]!.minutes + deplacee.minutes <= dernier.capacite) {
      avant.actions.pop();
      dernier.actions.unshift(deplacee);
    }
  }
  return {
    repartition: jours.map((j) => ({ jour: j.jour, cles: j.actions.map((a) => a.cle) })),
    sansPlace: restantes.map((a) => a.cle),
  };
}
