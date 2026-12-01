import { z } from 'zod';
import { champs, engagement } from './proposition.js';

// The proposal as the pilot corrected it, with what to write.
export const formulaire = z.strictObject({
  ...champs,
  note: z.boolean(),
  engagements: z
    .array(
      engagement.extend({
        // Stays with the line while it is edited: what was written is recognised by it.
        cle: z.string().min(1).max(100),
        tache: z.boolean(),
      }),
    )
    .max(30),
});
export type Formulaire = z.infer<typeof formulaire>;

const ECRITE = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const date = (jour: string) => ECRITE.format(new Date(`${jour}T00:00:00Z`));

export function texteNote(f: Formulaire, e: { titre: string }): string {
  const liste = (titre: string, lignes: string[]) =>
    lignes.length ? `${titre} :\n${lignes.map((l) => `- ${l}`).join('\n')}` : '';
  const de = (sens: 'nous' | 'eux') =>
    f.engagements
      .filter((x) => x.sens === sens)
      .map((x) => `${x.texte}${x.echeance ? ` (avant le ${date(x.echeance)})` : ''}`);
  return [
    e.titre,
    f.resume.trim(),
    f.participants.length ? `Participants : ${f.participants.join(', ')}` : '',
    liste('Points clés', f.pointsCles),
    liste('Décisions', f.decisions),
    liste('Nos engagements', de('nous')),
    liste('Leurs engagements', de('eux')),
    f.suite ? `Suite : ${f.suite.titre} (${date(f.suite.jour)})` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}
