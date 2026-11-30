import { instantParis, minutesParis, plusJours } from '../../../../src/planification/temps.js';
import { jourParis } from '../../../../src/crm/regles.js';

export { instantParis, jourParis, minutesParis, plusJours };

const midi = (j: string) => new Date(`${j}T12:00:00Z`);
export const lundiDe = (j: string) => plusJours(j, -((midi(j).getUTCDay() + 6) % 7));

// ISO week: the week of the year's first Thursday is week 1.
export function numeroSemaine(lundi: string): number {
  const jeudi = midi(plusJours(lundi, 3));
  const debut = Date.UTC(jeudi.getUTCFullYear(), 0, 1);
  return Math.floor((jeudi.getTime() - debut) / 86_400_000 / 7) + 1;
}

const format = (o: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', ...o });
  return (j: string) => f.format(midi(j));
};
const long = format({ weekday: 'long', day: 'numeric', month: 'long' });
const majuscule = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
export const nomJour = (j: string) => majuscule(long(j));
export const court = format({ weekday: 'short', day: 'numeric' });
const fin = format({ day: 'numeric', month: 'long', year: 'numeric' });
const debut = format({ day: 'numeric', month: 'long' });
export const titreSemaine = (lundi: string) =>
  `Semaine ${numeroSemaine(lundi)} · ${debut(lundi)} – ${fin(plusJours(lundi, 6))}`;

// Same Paris time on another day.
export const memeHeure = (iso: string, jour: string) =>
  instantParis(jour, minutesParis(new Date(iso))).toISOString();
