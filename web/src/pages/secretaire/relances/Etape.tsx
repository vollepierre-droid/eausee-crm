import { useState } from 'react';
import type { Conclusion, Report } from '../../../../../src/crm/conclure.js';
import type { ActionPreparee } from '../../../../../src/crm/relances.js';
import { api } from '../../../api.js';
import { useActions } from '../ecriture.js';
import { Contexte } from './Contexte.js';
import { ORIGINES } from './File.js';
import { VueAppel, type Resultat } from './VueAppel.js';
import { VueMail } from './VueMail.js';
import { VueSuite } from './VueSuite.js';

export type Issue = 'faites' | 'reportees' | 'passees';

const poster = <T,>(chemin: string, body: unknown) => api<T>(chemin, { method: 'POST', body });

// One action. Mounted anew for each: nothing typed carries over to the next.
export function Etape({
  action,
  reportsJours,
  avancer,
}: {
  action: ActionPreparee;
  reportsJours: number[];
  avancer: (issue: Issue, simulation: boolean) => void;
}) {
  const { seul, message } = useActions(() => {});
  const [canal, setCanal] = useState(action.canal);
  const [texte, setTexte] = useState(action.mail);
  const [suiteMail, setSuiteMail] = useState(0);
  const [resultat, setResultat] = useState<Resultat>('joint');
  const [appele, setAppele] = useState(false);
  const [suiteAppel, setSuiteAppel] = useState(0);
  const [aEcarter, setAEcarter] = useState(false);
  // After a partial failure, only what is left is sent again.
  const [restantes, setRestantes] = useState(action.taches);
  const [brouillon, setBrouillon] = useState<string | null>(null);
  // Once a follow-up or a note is written, another choice on retry would add a second one.
  const [fige, setFige] = useState(false);

  const jeu = resultat === 'joint' ? action.suites.joint : action.suites.sansReponse;
  const suiteVisible = canal === 'appel' && appele;
  const empreinteTexte = `${texte.objet}\n${texte.corps}`;
  const base = { cle: action.cle, taches: restantes };

  const suivre = (r: Conclusion | Report, issue: Issue) => {
    if (r.echecs.length) {
      setRestantes(r.restantes);
      return { texte: r.echecs.join(' '), erreur: true };
    }
    avancer(issue, r.simulation);
    return null;
  };
  const conclure = () =>
    seul(async () => {
      const corps =
        canal === 'email'
          ? { ...base, canal, suite: suiteMail }
          : { ...base, canal, resultat, suite: suiteAppel };
      const r = await poster<Conclusion>('/api/relances/conclure', corps);
      if (r.echecs.length) setFige(true);
      return suivre(r, 'faites');
    });
  const reporter = (jours: number) =>
    seul(async () =>
      suivre(await poster<Report>('/api/relances/reporter', { ...base, jours }), 'reportees'),
    );
  const ecarter = () =>
    seul(async () => {
      const empreintes = action.raisons
        .filter((r) => !r.tacheId || restantes.includes(r.tacheId))
        .map((r) => r.empreinte);
      await poster('/api/relances/ecarter', { cle: action.cle, empreintes });
      avancer('reportees', false);
      return null;
    });
  const creerBrouillon = () =>
    seul(async () => {
      const r = await poster<{ simulation: boolean }>('/api/relances/brouillon', {
        cle: action.cle,
        adresse: action.contact?.email,
        ...texte,
      });
      if (r.simulation) return { texte: 'Simulation : aucun brouillon créé.', erreur: false };
      setBrouillon(empreinteTexte);
      return { texte: 'Brouillon créé dans Gmail. Rien n’est envoyé.', erreur: false };
    });

  const qui = action.contact?.nom ?? action.organisation;
  return (
    <>
      <div className="seq-mission">
        <div className="surtitre">À faire</div>
        <h2>
          {canal === 'email' ? 'Écrire à' : 'Appeler'} {qui}
        </h2>
        {action.raisons.map((r) => (
          <div key={r.empreinte} className="sous">
            {ORIGINES[r.source]} : {r.texte}
          </div>
        ))}
      </div>
      <div className="seq-corps">
        <div className="seq-action">
          {!suiteVisible && (
            <div className="ligne">
              <span className="sous">Relancer par</span>
              <button
                aria-pressed={canal === 'email'}
                disabled={fige}
                onClick={() => setCanal('email')}
              >
                Mail
              </button>
              <button
                aria-pressed={canal === 'appel'}
                disabled={fige}
                onClick={() => setCanal('appel')}
              >
                Appel
              </button>
            </div>
          )}
          {canal === 'email' && <VueMail action={action} texte={texte} changer={setTexte} />}
          {canal === 'appel' && !appele && (
            <VueAppel action={action} resultat={resultat} changer={setResultat} />
          )}
          {suiteVisible && (
            <VueSuite
              suites={jeu}
              choisie={suiteAppel}
              choisir={setSuiteAppel}
              note={resultat === 'joint'}
              fige={fige}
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
        </div>
        <Contexte action={action} />
      </div>
      <div className="seq-pied">
        <div className="ligne seq-valider">
          {canal === 'email' && (
            <>
              <label className="seq-ensuite">
                Ensuite
                <select
                  value={suiteMail}
                  disabled={fige}
                  onChange={(e) => setSuiteMail(Number(e.target.value))}
                >
                  {action.suites.email.map((s, i) => (
                    <option key={s.libelle} value={i}>
                      {s.libelle}
                    </option>
                  ))}
                </select>
              </label>
              <button onClick={() => void conclure()}>Je l’ai envoyé · suivante</button>
              <button
                className="principal"
                disabled={!action.contact?.email || brouillon === empreinteTexte}
                onClick={() => void creerBrouillon()}
              >
                Créer le brouillon Gmail
              </button>
            </>
          )}
          {canal === 'appel' && !appele && (
            <button
              className="principal"
              onClick={() => {
                setSuiteAppel(0);
                setAppele(true);
              }}
            >
              Appel passé
            </button>
          )}
          {suiteVisible && (
            <>
              <button disabled={fige} onClick={() => setAppele(false)}>
                Retour
              </button>
              <button className="principal" onClick={() => void conclure()}>
                Valider et passer à la suivante
              </button>
            </>
          )}
        </div>
        {aEcarter ? (
          <div className="ligne">
            <span>Écarter cette organisation de la file ? Rien ne change dans HubSpot.</span>
            <button onClick={() => void ecarter()}>Confirmer l’écart</button>
            <button onClick={() => setAEcarter(false)}>Garder</button>
          </div>
        ) : (
          <div className="ligne">
            <span className="sous">Reporter</span>
            {reportsJours.map((j) => (
              <button key={j} onClick={() => void reporter(j)}>
                {j === 1 ? 'Demain' : `+ ${j} jours`}
              </button>
            ))}
            <button className="nu seq-droite" onClick={() => avancer('passees', false)}>
              Passer
            </button>
            <button className="nu retard" onClick={() => setAEcarter(true)}>
              Pas pertinent
            </button>
          </div>
        )}
      </div>
    </>
  );
}
