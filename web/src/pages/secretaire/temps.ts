const HEURE = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris',
  hour: '2-digit',
  minute: '2-digit',
});
export const heure = (v: string | Date) => HEURE.format(new Date(v));

export function duree(ms: number): string {
  const m = Math.max(0, Math.ceil(ms / 60_000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
}

const JOUR = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris',
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});
export const jourLong = (v: string) =>
  JOUR.format(new Date(v.length === 10 ? `${v}T12:00:00Z` : v));

export const COULEURS: Record<string, string> = {
  Commercial: '#089c83',
  Financement: '#b7791f',
  'R&D': '#6b46c1',
  Communication: '#c2407a',
  Administratif: '#0e91d8',
  Personnel: '#4a5f70',
};
export const couleur = (domaine: string | null) => COULEURS[domaine ?? ''] ?? '#4a5f70';
