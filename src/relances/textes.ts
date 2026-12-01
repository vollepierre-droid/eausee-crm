export const VARIABLES = ['prenom', 'contact', 'organisation', 'sujet', 'dernierEchange'] as const;
export type Variables = Record<(typeof VARIABLES)[number], string>;

const CIVILITES = /^(m\.?|mme\.?|mlle\.?|monsieur|madame|mademoiselle|dr\.?|pr\.?)$/i;
const enMajuscules = (m: string) => m.length > 1 && m === m.toUpperCase() && m !== m.toLowerCase();

// The first name alone: titles and words written in capitals (family names) are set aside.
export function prenomDe(nom: string | null): string {
  const mots = (nom ?? '')
    .trim()
    .split(/\s+/)
    .filter((m) => m && !CIVILITES.test(m));
  return mots.find((m) => !enMajuscules(m)) ?? mots[0] ?? '';
}

const PASSAGE = /\[\[([\s\S]*?)\]\]/g;
const VARIABLE = /\{(\w*)\}/g;

// Null when the template can be filled; otherwise what is wrong with it.
export function defautModele(modele: string): string | null {
  for (const [, nom] of modele.matchAll(VARIABLE)) {
    if (!(VARIABLES as readonly string[]).includes(nom!)) return `variable inconnue {${nom}}`;
  }
  const reste = modele.replace(PASSAGE, (_, p: string) => (p.includes('[[') ? '[[' : ''));
  return reste.includes('[[') || reste.includes(']]') ? 'passage [[…]] mal fermé' : null;
}

// `[[…]]` disappears when one of its variables is empty.
export function remplir(modele: string, v: Variables): string {
  const valeur = (nom: string) => v[nom as keyof Variables];
  return (
    modele
      .replace(PASSAGE, (_, passage: string) =>
        [...passage.matchAll(VARIABLE)].every(([, nom]) => valeur(nom!)) ? passage : '',
      )
      // The space before a comma goes with the empty variable; values are inserted afterwards.
      .replace(/ +\{(\w+)\},/g, (tout, nom: string) => (valeur(nom) ? tout : ','))
      .replace(VARIABLE, (_, nom: string) => valeur(nom))
      .trim()
  );
}
