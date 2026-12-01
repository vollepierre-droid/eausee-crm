import type { RendezVousLigne } from '../../../../src/crm/rendezvous.js';
import { useDonnees } from '../../api.js';
import { dateHeure } from '../../format.js';
import { adresse } from '../../route.js';
import { Chargement } from '../commun.js';
import { Table, type Colonne } from '../listes/Table.js';
import { Detail } from './Detail.js';

const COLONNES: Colonne<RendezVousLigne>[] = [
  { titre: 'Date', cellule: (r) => dateHeure(r.debut) },
  { titre: 'Rendez-vous', cellule: (r) => <strong>{r.titre}</strong> },
  { titre: 'Fiches liées', cellule: (r) => (r.lie ? 'Oui' : '—') },
  { titre: 'Compte rendu', cellule: (r) => (r.compteRendu ? 'Fait' : '—') },
];

// The meetings of thirty days around today; one opens on its detail.
export function RendezVous({ id }: { id: string | null }) {
  const { donnees, erreur } = useDonnees<RendezVousLigne[]>(id ? null : '/api/rendez-vous');
  if (id) return <Detail key={id} id={id} />;
  return (
    <section className="page">
      {erreur && <Chargement erreur={erreur} />}
      {!donnees ? (
        !erreur && <Chargement erreur={null} />
      ) : donnees.length === 0 ? (
        <p className="carte vide">Aucun rendez-vous sur ces soixante jours.</p>
      ) : (
        <Table
          colonnes={COLONNES}
          lignes={donnees}
          ouvrir={(r) => (location.hash = adresse('rendez-vous', r.id))}
        />
      )}
    </section>
  );
}
