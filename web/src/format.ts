const heure = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris',
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});
const jour = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const euros = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'EUR',
  maximumFractionDigits: 0,
});

export const dateHeure = (iso: string) => heure.format(new Date(iso)).replace(',', '');
// Accepts a timestamp or a plain YYYY-MM-DD date.
export const date = (v: string | null) =>
  v ? jour.format(new Date(v.length === 10 ? `${v}T12:00:00Z` : v)) : '—';
export const montant = (v: number | null) => (v === null ? '—' : euros.format(v));
export const ou = (v: string | number | null | undefined) =>
  v === null || v === undefined || v === '' ? '—' : String(v);
