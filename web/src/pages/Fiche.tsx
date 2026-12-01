import { useState } from 'react';
import type { Fiche as Donnees } from '../../../src/crm/lectures.js';
import { useDonnees } from '../api.js';
import { date, montant } from '../format.js';
import { Engagements } from './captures/Engagements.js';
import { Panneau } from './captures/Panneau.js';
import { Chargement, Titre } from './commun.js';
import { Champs } from './fiche/Champs.js';
import { useEcriture } from './fiche/ecriture.js';
import { Historique } from './fiche/Historique.js';
import { Personnes } from './fiche/Personnes.js';

export function Fiche({ id, domaines }: { id: string; domaines: string[] }) {
  const { donnees, erreur, relire } = useDonnees<Donnees>(`/api/organisations/${id}`);
  // After a write the form takes the server values again: its key changes with each reread.
  const [version, setVersion] = useState(0);
  const [lues, setLues] = useState<Donnees | null>(null);
  const [aRafraichir, setARafraichir] = useState(false);
  if (donnees !== lues) {
    setLues(donnees);
    if (aRafraichir) {
      setVersion(version + 1);
      setARafraichir(false);
    }
  }
  const { message, ecrire, signaler } = useEcriture(() => {
    setARafraichir(true);
    relire();
  });
  const [compteRendu, setCompteRendu] = useState(false);
  if (!donnees) return <Chargement erreur={erreur} />;
  const o = donnees.organisation;
  return (
    <section className="page">
      <a href="#/organisations">← Organisations</a>
      <Titre
        surtitre={[o.secteur, o.ville].filter(Boolean).join(' · ') || 'Organisation'}
        titre={o.nom}
      />
      {erreur && <Chargement erreur={erreur} />}
      <div className="ligne">
        <button className="principal" onClick={() => setCompteRendu(true)}>
          Ajouter un compte rendu
        </button>
      </div>
      {compteRendu && (
        <Panneau
          capture={null}
          nouveau={{ type: 'compte_rendu', entrepriseId: id }}
          fermer={() => {
            setCompteRendu(false);
            relire();
          }}
        />
      )}
      {message && (
        <p
          className={message.erreur ? 'bandeau erreur' : 'bandeau'}
          role={message.erreur ? 'alert' : 'status'}
        >
          {message.texte}
        </p>
      )}
      <Champs
        key={`${id}-${version}`}
        organisation={o}
        domaines={domaines}
        ecrire={ecrire}
        signaler={signaler}
      />
      <div className="deux">
        <div className="page">
          <section className="carte">
            <h2>Contexte</h2>
            <div className="texte-libre">{o.contexte ?? 'Aucun contexte renseigné.'}</div>
            {o.prochaineAction.date && <p>Prochaine échéance : {date(o.prochaineAction.date)}</p>}
          </section>
          <Engagements engagements={donnees.engagements} relire={relire} />
          <Historique entrepriseId={id} historique={donnees.historique} ecrire={ecrire} />
        </div>
        <div className="page">
          <Personnes entrepriseId={id} personnes={donnees.personnes} ecrire={ecrire} />
          <section className="carte">
            <h2>Affaires</h2>
            <ul className="liste">
              {donnees.affaires.map((a) => (
                <li key={a.id}>
                  <a href="#/pipeline">{a.titre}</a>
                  <span className="sous">
                    {a.etape} · {montant(a.montant)}
                  </span>
                </li>
              ))}
            </ul>
            {donnees.affaires.length === 0 && <p>Aucune affaire.</p>}
          </section>
        </div>
      </div>
    </section>
  );
}
