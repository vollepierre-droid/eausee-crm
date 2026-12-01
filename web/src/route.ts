const VUES = [
  'accueil',
  'cycle',
  'entreprises',
  'contacts',
  'opportunites',
  'activites',
  'agenda',
  'rendez-vous',
  'contributions',
] as const;
export type Vue = (typeof VUES)[number];
export type Route = { section: 'secretaire' } | { section: 'crm'; vue: Vue; id: string | null };

// Addresses of the previous interface, still in bookmarks.
const ANCIENNES: Record<string, Vue> = {
  organisations: 'entreprises',
  clients: 'entreprises',
  pipeline: 'cycle',
  agenda: 'agenda',
};

export function lireRoute(hash: string): Route {
  const [, tete = '', vue, id] = hash.split('/');
  const ancienne = ANCIENNES[tete];
  if (ancienne) return { section: 'crm', vue: ancienne, id: vue || null };
  if (tete !== 'crm') return { section: 'secretaire' };
  const connue = VUES.find((v) => v === vue);
  return { section: 'crm', vue: connue ?? 'accueil', id: (connue && id) || null };
}

export function adresse(vue: Vue, id?: string): string {
  if (vue === 'accueil') return '#/crm';
  return id ? `#/crm/${vue}/${id}` : `#/crm/${vue}`;
}

// The list each kind of record opens over.
export const VUE_DE = {
  entreprise: 'entreprises',
  contact: 'contacts',
  affaire: 'opportunites',
} as const;
