// What Claude proposes from a raw text, and what the pilot corrects before anything is written.
export type Sens = 'nous' | 'eux';
export type Proposition = {
  resume: string;
  participants: string[];
  pointsCles: string[];
  decisions: string[];
  engagements: { sens: Sens; texte: string; echeance: string | null }[];
  suite: { titre: string; type: 'appel' | 'email' | 'tache'; jour: string } | null;
};
