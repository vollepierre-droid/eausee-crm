import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { defautModele } from './textes.js';

export type Source = 'retard' | 'jour' | 'froide' | 'affaire';

const modele = z.string().superRefine((texte, ctx) => {
  const defaut = defautModele(texte);
  if (defaut) ctx.addIssue({ code: 'custom', message: defaut });
});
const rempli = modele.refine((t) => t.trim() !== '');
const suite = z
  .object({
    libelle: z.string().trim().min(1),
    type: z.enum(['appel', 'email']).nullable(),
    jours: z.number().int().min(0).max(365),
    titre: modele,
  })
  .refine((s) => s.type === null || (s.jours > 0 && s.titre.trim() !== ''));
const parSource = <T extends z.ZodType>(t: T) =>
  z.object({ retard: t, jour: t, froide: t, affaire: t });
const entier = z.number().int().positive();

const schema = z.object({
  parJour: entier,
  inactiviteJours: entier,
  retardAncienJours: entier,
  reportsJours: z.array(entier.max(365)).min(1),
  mails: parSource(z.object({ objet: rempli, corps: rempli })),
  appels: parSource(z.object({ objectif: rempli, ouverture: rempli, questions: z.array(rempli) })),
  suites: z.object({
    email: z.array(suite).min(1),
    joint: z.array(suite).min(1),
    sansReponse: z.array(suite).min(1),
  }),
});

export type ReglageRelances = z.infer<typeof schema>;
export type Suite = ReglageRelances['suites']['email'][number];

export function lireRelances(brut: unknown): ReglageRelances {
  const r = schema.safeParse(brut);
  if (!r.success) {
    // « suites.joint.0.jours » names both the list and the entry at fault.
    const champs = [...new Set(r.error.issues.map((i) => i.path.join('.') || 'fichier'))];
    throw new Error(`Réglage des relances invalide : ${champs.join(', ')}`);
  }
  return r.data;
}

// The example ships with the code (../../config from src/relances and dist/relances).
const EXEMPLE = fileURLToPath(new URL('../../config/relances.exemple.json', import.meta.url));

export function chargerRelances(chemin: string | null): ReglageRelances {
  let brut: unknown;
  try {
    brut = JSON.parse(readFileSync(chemin || EXEMPLE, 'utf8'));
  } catch {
    throw new Error(`Réglage des relances illisible : ${chemin || EXEMPLE}`);
  }
  return lireRelances(brut);
}
