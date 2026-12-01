import { useState } from 'react';
import type { FicheDetail } from '../../../../src/crm/fiches.js';
import { jourParis } from '../agenda/dates.js';
import { Engagements } from '../captures/Engagements.js';
import type { Nouveau } from '../captures/useCapture.js';
import { FormulaireActivite, type CiblesActivite } from '../crm/FormulaireActivite.js';
import { Activites } from './Activites.js';
import { Details } from './Details.js';
import type { Ecrire } from './ecriture.js';
import { Suivi } from '../radar/Suivi.js';
import { Historique, Note } from './Historique.js';

const CIBLE = {
  entreprise: 'entrepriseId',
  contact: 'contactId',
  affaire: 'opportuniteId',
} as const;

// A report is filed under a company; a contact keeps its own name on it.
export function compteRenduDe(fiche: FicheDetail): Nouveau | null {
  const entrepriseId = fiche.chaine.entreprise.principal?.id;
  if (fiche.type === 'affaire' && !entrepriseId) return null;
  return {
    type: 'compte_rendu',
    ...(entrepriseId ? { entrepriseId } : {}),
    ...(fiche.type === 'contact' ? { contactId: fiche.id } : {}),
  };
}

export function Vue({
  fiche,
  version,
  ecrire,
  signaler,
  relire,
  compteRendu,
}: {
  fiche: FicheDetail;
  version: number;
  ecrire: Ecrire;
  signaler(texte: string): void;
  relire(): void;
  compteRendu: (() => void) | null;
}) {
  const [details, setDetails] = useState(false);
  const [planifie, setPlanifie] = useState(false);
  const cibles: CiblesActivite = { [CIBLE[fiche.type]]: fiche.id };
  return (
    <>
      <div className="ligne">
        <button aria-expanded={details} onClick={() => setDetails(!details)}>
          {details ? 'Masquer les détails' : 'Afficher les détails'}
        </button>
      </div>
      {details && (
        <div className="carte">
          <Details key={version} fiche={fiche} ecrire={ecrire} signaler={signaler} />
        </div>
      )}
      <Suivi type={fiche.type} id={fiche.id} suivi={fiche.suivi} relire={relire} />
      <Note cible={{ type: fiche.type, id: fiche.id }} ecrire={ecrire} />
      <div className="ligne">
        <button onClick={() => setPlanifie(true)}>Planifier une activité</button>
        {compteRendu && (
          <button className="principal" onClick={compteRendu}>
            Ajouter un compte rendu
          </button>
        )}
      </div>
      {planifie && (
        <FormulaireActivite
          jour={jourParis(new Date())}
          cibles={cibles}
          annuler={() => setPlanifie(false)}
          apres={() => {
            setPlanifie(false);
            signaler('Enregistré dans HubSpot.');
            relire();
          }}
        />
      )}
      <Activites titre="Activités à venir" activites={fiche.activites} ecrire={ecrire} />
      <Engagements engagements={fiche.engagements} relire={relire} />
      <Historique historique={fiche.historique} />
    </>
  );
}
