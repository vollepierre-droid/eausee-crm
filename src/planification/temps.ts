// All day rules reason in minutes since midnight, Paris time.
import type { Reglage } from './reglage.js';

export type Minutes = number;
export type Plage = { debut: Minutes; fin: Minutes };

const FUSEAU = 'Europe/Paris';
const HEURE = new Intl.DateTimeFormat('en-GB', {
  timeZone: FUSEAU,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const DECALAGE = new Intl.DateTimeFormat('en-US', { timeZone: FUSEAU, timeZoneName: 'longOffset' });

export function minutesParis(d: Date): Minutes {
  const [h, m] = HEURE.format(d).split(':').map(Number) as [number, number];
  return h * 60 + m;
}

function decalage(instant: number): number {
  const nom = DECALAGE.formatToParts(new Date(instant)).find((p) => p.type === 'timeZoneName');
  const m = /GMT([+-])(\d{2}):(\d{2})/.exec(nom?.value ?? '');
  return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0;
}

export function instantParis(jour: string, minutes: Minutes): Date {
  const naif = Date.parse(`${jour}T00:00:00Z`) + minutes * 60_000;
  const premier = naif - decalage(naif) * 60_000;
  return new Date(naif - decalage(premier) * 60_000);
}

const midi = (jour: string) => new Date(`${jour}T12:00:00Z`);

export function plusJours(jour: string, n: number): string {
  const d = midi(jour);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// Monday to Friday; public holidays are not handled.
export const estOuvre = (jour: string) => ![0, 6].includes(midi(jour).getUTCDay());

export function prochainOuvre(jour: string): string {
  let j = plusJours(jour, 1);
  while (!estOuvre(j)) j = plusJours(j, 1);
  return j;
}

// So many days after `jour`, moved on to a working day, at the postponement hour.
export function dateDans(jour: string, jours: number, reglage: Reglage): Date {
  let j = plusJours(jour, jours);
  if (!estOuvre(j)) j = prochainOuvre(j);
  return instantParis(j, reglage.heureReport);
}
