import type { FicheCommune, Ref } from '../../../../src/crm/fiches.js';
import { adresse, VUE_DE } from '../../route.js';
import type { Ecrire } from './ecriture.js';
import { AjoutPersonne } from './Personnes.js';

const ISSUES = { gagnee: 'Gagnée', perdue: 'Perdue', aucune: '—' } as const;

export function Liens({ fiche, ecrire }: { fiche: FicheCommune; ecrire: Ecrire }) {
  const bloc = (
    titre: string,
    type: FicheCommune['type'],
    liste: (Ref & { detail?: string })[],
    ajout?: React.ReactNode,
  ) =>
    fiche.type !== type && (
      <section className="carte page">
        <h3>{titre}</h3>
        <ul className="liste">
          {liste.map((x) => (
            <li key={x.id}>
              <a href={adresse(VUE_DE[type], x.id)}>{x.nom}</a>
              {x.detail && <span className="sous">{x.detail}</span>}
            </li>
          ))}
        </ul>
        {liste.length === 0 && <p>Aucun lien.</p>}
        {ajout}
      </section>
    );
  return (
    <>
      {bloc('Entreprises', 'entreprise', fiche.liens.entreprises)}
      {bloc(
        'Contacts',
        'contact',
        fiche.liens.contacts,
        fiche.type === 'entreprise' && <AjoutPersonne entrepriseId={fiche.id} ecrire={ecrire} />,
      )}
      {bloc(
        'Opportunités',
        'affaire',
        fiche.liens.opportunites.map((o) => ({
          ...o,
          detail: o.position.genre === 'etape' ? o.position.label : ISSUES[o.position.genre],
        })),
      )}
    </>
  );
}
