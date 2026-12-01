import { useState } from 'react';
import type { LigneContact } from '../../../../src/crm/fiches.js';
import { useDonnees } from '../../api.js';
import { date, ou } from '../../format.js';
import { adresse } from '../../route.js';
import { Chargement } from '../commun.js';
import { Priorite } from '../radar/Priorite.js';
import { libellePosition, Table, type Colonne } from './Table.js';

const COLONNES: Colonne<LigneContact>[] = [
  {
    titre: 'Nom',
    cellule: (l) => (
      <>
        <strong>{l.nom}</strong>
        <span className="sous">{l.fonction}</span>
        <Priorite valeur={l.priorite} />
        {l.incomplet && <span className="badge alerte">À compléter</span>}
      </>
    ),
  },
  { titre: 'Entreprise', cellule: (l) => ou(l.entreprise?.nom) },
  { titre: 'Position dans le cycle', cellule: (l) => libellePosition(l.position) },
  { titre: 'Dernier échange', cellule: (l) => date(l.dernierEchange) },
];

export function Contacts() {
  const { donnees, erreur } = useDonnees<LigneContact[]>('/api/contacts');
  const [incomplets, setIncomplets] = useState(false);
  const nombre = donnees?.filter((c) => c.incomplet).length ?? 0;
  const lignes = donnees?.filter((c) => !incomplets || c.incomplet);
  return (
    <section className="page">
      {(nombre > 0 || incomplets) && (
        <div className="ligne">
          <button aria-pressed={incomplets} onClick={() => setIncomplets(!incomplets)}>
            {nombre} {nombre > 1 ? 'fiches' : 'fiche'} à compléter
          </button>
        </div>
      )}
      {erreur && <Chargement erreur={erreur} />}
      {!lignes ? (
        !erreur && <Chargement erreur={null} />
      ) : lignes.length === 0 ? (
        <p className="carte vide">Aucun contact à afficher.</p>
      ) : (
        <Table
          colonnes={COLONNES}
          lignes={lignes}
          ouvrir={(l) => (location.hash = adresse('contacts', l.id))}
        />
      )}
    </section>
  );
}
