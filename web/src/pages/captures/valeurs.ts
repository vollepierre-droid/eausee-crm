import type { Formulaire } from '../../../../src/captures/note.js';
import type { Proposition } from '../../../../src/captures/proposition.js';
import { jourLong } from '../secretaire/temps.js';

export type Valeurs = Formulaire;
export type Engagement = Formulaire['engagements'][number];

export const peutEtreTache = (e: Engagement) => e.sens === 'nous' && !!e.echeance;

export const depuisProposition = (p: Proposition, fiche: boolean): Formulaire => ({
  ...p,
  note: fiche,
  engagements: p.engagements.map((e) => ({
    ...e,
    cle: crypto.randomUUID(),
    tache: e.sens === 'nous' && !!e.echeance,
  })),
});

export const aLaMain = (texte: string, fiche: boolean): Formulaire => ({
  note: fiche,
  resume: texte.slice(0, 4000),
  participants: [],
  pointsCles: [],
  decisions: [],
  engagements: [],
  suite: null,
});

const lignes = (l: string[]) => l.map((x) => x.trim()).filter(Boolean);

// What is sent: empty lines dropped, boxes that no longer apply unticked.
export const pourEnvoi = (f: Formulaire, fiche: boolean): Formulaire => ({
  ...f,
  note: f.note && fiche,
  participants: lignes(f.participants),
  pointsCles: lignes(f.pointsCles),
  decisions: lignes(f.decisions),
  engagements: f.engagements
    .filter((e) => e.texte.trim())
    .map((e) => ({
      ...e,
      echeance: e.echeance || null,
      tache: e.tache && peutEtreTache(e),
    })),
});

export function apercu(f: Formulaire, organisation: string | null): string[] {
  const envoi = pourEnvoi(f, organisation !== null);
  const tache = (titre: string, jour: string) => `Tâche : ${titre}, le ${jourLong(jour)}`;
  return [
    ...(envoi.note ? [`Note sur ${organisation}`] : []),
    ...envoi.engagements.filter((e) => e.tache).map((e) => tache(e.texte, e.echeance!)),
    ...(envoi.suite?.jour ? [tache(envoi.suite.titre, envoi.suite.jour)] : []),
  ];
}
