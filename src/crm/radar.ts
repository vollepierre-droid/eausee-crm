export type EtapeRadar = 'a_enrichir' | 'pret' | 'contacte' | 'repondu';

export const SOUS_ETAPES: { id: EtapeRadar; label: string }[] = [
  { id: 'a_enrichir', label: 'À enrichir' },
  { id: 'pret', label: 'Prêts à contacter' },
  { id: 'contacte', label: 'Contactés' },
  { id: 'repondu', label: 'Ont répondu' },
];

type Affaire = { clos: 'gagne' | 'perdu' | null; horsPipeline: boolean; aRendezVous: boolean };
type Relation = { type: 'entreprise' | 'contact'; aRendezVous: boolean; aGagne: boolean };

// At the Radar until a first meeting is tied to the record; then it is in the pipeline.
export function auRadar(f: Affaire | Relation): boolean {
  if ('type' in f) return !f.aRendezVous && !f.aGagne;
  return f.clos === null && !f.horsPipeline && !f.aRendezVous;
}

export const etapeRadarDe = (valeur: EtapeRadar | null): EtapeRadar => valeur ?? 'a_enrichir';
