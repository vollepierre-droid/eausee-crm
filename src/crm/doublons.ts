// Generic mail providers: their domain says nothing about the company.
const GRAND_PUBLIC = new Set([
  'gmail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'yahoo.com',
  'yahoo.fr',
  'icloud.com',
  'me.com',
  'orange.fr',
  'wanadoo.fr',
  'free.fr',
  'sfr.fr',
  'laposte.net',
  'proton.me',
  'protonmail.com',
]);

export const sansAccents = (texte: string) =>
  texte.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();

export function domaineDe(adresseOuSite: string): string | null {
  const brut = adresseOuSite.trim().toLowerCase();
  const hote = brut.includes('@')
    ? brut.slice(brut.lastIndexOf('@') + 1)
    : brut.replace(/^[a-z]+:\/\//, '').split(/[/?#:]/)[0]!;
  const domaine = hote.replace(/^www\./, '');
  if (!/^[\p{L}\p{N}-]+(\.[\p{L}\p{N}-]+)+$/u.test(domaine)) return null;
  return GRAND_PUBLIC.has(domaine) ? null : domaine;
}

export const adresseCommeNom = (nom: string) => /^\S+@\S+\.\S+$/.test(nom.trim());
