import type { Contribution } from '../../../../src/crm/contributions.js';
import { useDonnees } from '../../api.js';
import { Chargement } from '../commun.js';
import { Table, type Colonne } from '../listes/Table.js';

const COLONNES: Colonne<Contribution & { id: string }>[] = [
  { titre: 'Profil', cellule: (c) => <strong>{c.profil.nom}</strong> },
  { titre: 'Pistes apportées', cellule: (c) => c.apportees },
  { titre: 'Affaires gérées', cellule: (c) => c.gerees },
  { titre: 'Ventes comptées', cellule: (c) => c.ventes },
  { titre: 'Passages d’étape', cellule: (c) => c.passages },
];

// What each profile brings, manages and moves: the measure of everyone's weight in the cycle.
export function Contributions() {
  const { donnees, erreur } = useDonnees<Contribution[]>('/api/contributions');
  return (
    <section className="page">
      {erreur && <Chargement erreur={erreur} />}
      {!donnees ? (
        !erreur && <Chargement erreur={null} />
      ) : donnees.length === 0 ? (
        <p className="carte vide">Aucun profil. Créez-en un depuis « Je suis ».</p>
      ) : (
        <Table
          colonnes={COLONNES}
          lignes={donnees.map((c) => ({ ...c, id: c.profil.id }))}
          ouvrir={() => undefined}
        />
      )}
    </section>
  );
}
