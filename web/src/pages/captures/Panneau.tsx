import { useEffect, useState } from 'react';
import type { CaptureVue } from '../../../../src/crm/captures.js';
import type { LigneOrganisation } from '../../../../src/crm/lectures.js';
import type { EtatExecutant } from '../../../../src/crm/propositions.js';
import type { Validation } from '../../../../src/crm/valider.js';
import { annonceEcriture, api, useDonnees } from '../../api.js';
import { useActions } from '../secretaire/ecriture.js';
import { duree } from '../secretaire/temps.js';
import { Formulaire } from './Formulaire.js';
import { ETATS, TYPES } from './libelles.js';
import { useCapture, type Nouveau } from './useCapture.js';
import { aLaMain, apercu, depuisProposition, pourEnvoi, type Valeurs } from './valeurs.js';

const RELIRE_MS = 2000;

const phrase = (note: boolean, taches: boolean) =>
  [...(note ? ['la note'] : []), ...(taches ? ['des tâches'] : [])].join(' et ') || null;
const ceQuiEstEcrit = (ecrit: Record<string, unknown> | undefined) =>
  phrase(ecrit?.note !== undefined, Object.keys((ecrit?.taches as object) ?? {}).length > 0);

// One text, from the raw words to what is written. Stays open whatever the screen behind does.
export function Panneau({
  capture: initiale,
  nouveau,
  fermer,
}: {
  capture: CaptureVue | null;
  nouveau: Nouveau;
  fermer: () => void;
}) {
  const c = useCapture(initiale, nouveau);
  const { capture, adopter } = c;
  const organisations = useDonnees<LigneOrganisation[]>('/api/organisations');
  const executant = useDonnees<EtatExecutant>('/api/executant');
  const [entrepriseId, setEntrepriseId] = useState(
    initiale?.organisation?.id ?? nouveau.entrepriseId ?? '',
  );
  const [formulaire, setFormulaire] = useState<Valeurs | null>(
    (initiale?.brouillon as Valeurs | null) ??
      (initiale?.proposition
        ? depuisProposition(initiale.proposition, !!initiale.organisation)
        : null),
  );
  // True once the pilot has touched the form: a proposal then waits to be asked for.
  const [modifie, setModifie] = useState(!!initiale?.brouillon);
  const [propositionVue, setPropositionVue] = useState(initiale?.proposition ?? null);
  const [aEcarter, setAEcarter] = useState(false);
  const [terminee, setTerminee] = useState(false);
  const [dejaEcrit, setDejaEcrit] = useState(() => ceQuiEstEcrit(initiale?.ecrit));
  const actions = useActions(() => {});

  const organisation =
    organisations.donnees?.find((o) => o.id === entrepriseId)?.nom ??
    (capture?.organisation?.id === entrepriseId ? capture.organisation.nom : null);
  const fiche = !!entrepriseId || !!capture?.contact;
  const attend = capture?.demande === 'en_attente' || capture?.demande === 'en_cours';

  const [maintenant, setMaintenant] = useState(() => Date.now());
  const id = capture?.id;
  const relireExecutant = executant.relire;
  useEffect(() => {
    if (!attend || !id) return;
    const minuteur = setInterval(() => {
      setMaintenant(Date.now());
      relireExecutant();
      void api<CaptureVue[]>('/api/captures').then(
        (liste) => {
          const lue = liste.find((x) => x.id === id);
          if (lue) adopter(lue);
        },
        () => {},
      );
    }, RELIRE_MS);
    return () => clearInterval(minuteur);
  }, [attend, id, adopter, relireExecutant]);

  // The list that opened the panel can be a few seconds old.
  const initialeId = initiale?.id;
  useEffect(() => {
    if (!initialeId) return;
    void api<CaptureVue[]>('/api/captures').then(
      (liste) => {
        const lue = liste.find((x) => x.id === initialeId);
        if (!lue) return;
        adopter(lue);
        setDejaEcrit((avant) => ceQuiEstEcrit(lue.ecrit) ?? avant);
      },
      () => {},
    );
  }, [initialeId, adopter]);

  // A proposal that arrives fills an untouched form; a corrected one is never replaced.
  const proposition = capture?.proposition ?? null;
  if (proposition && JSON.stringify(proposition) !== JSON.stringify(propositionVue)) {
    setPropositionVue(proposition);
    if (!modifie) setFormulaire(depuisProposition(proposition, fiche));
  }
  const reprendre =
    proposition && modifie && JSON.stringify(proposition) === JSON.stringify(propositionVue);

  const corriger = (f: Valeurs) => {
    setFormulaire(f);
    setModifie(true);
    c.modifier({ brouillon: f });
  };
  const choisirFiche = (valeur: string) => {
    setEntrepriseId(valeur);
    setFormulaire((f) => (f ? { ...f, note: !!valeur } : f));
    c.modifier({ entrepriseId: valeur || null });
    void c.enregistrer();
  };
  const clore = () => {
    void c.enregistrer();
    fermer();
  };

  const proposer = () =>
    actions.seul(async () => {
      const prete = await c.enregistrer();
      if (!prete) return null;
      adopter(
        await api<CaptureVue>(`/api/captures/${prete.id}/proposer`, { method: 'POST', body: {} }),
      );
      return null;
    });
  const valider = () =>
    actions.seul(async () => {
      const prete = await c.enregistrer();
      if (!prete) return { texte: 'Enregistrez d’abord le texte.', erreur: true };
      const envoi = pourEnvoi(formulaire!, fiche);
      if (envoi.suite && !envoi.suite.jour) {
        return { texte: 'Indiquez la date de la suite.', erreur: true };
      }
      const r = await api<Validation>(`/api/captures/${prete.id}/valider`, {
        method: 'POST',
        body: { version: prete.version, formulaire: envoi },
      });
      if (r.simulation) return { texte: annonceEcriture(r), erreur: false };
      const dits = [...r.echecs, ...r.avertissements];
      if (r.traitee) {
        setTerminee(true);
        return { texte: ['Compte rendu enregistré.', ...dits].join(' '), erreur: false };
      }
      setDejaEcrit((avant) => phrase(r.noteEcrite, r.tachesCreees > 0) ?? avant);
      return { texte: dits.join(' '), erreur: true };
    });
  const ecarter = () =>
    actions.seul(async () => {
      const prete = await c.enregistrer();
      if (prete) await api(`/api/captures/${prete.id}/ecarter`, { method: 'POST', body: {} });
      fermer();
      return null;
    });

  const titre = capture?.rendezVous?.titre ?? TYPES[capture?.type ?? nouveau.type];
  const depuis = capture?.demandeeLe ? maintenant - Date.parse(capture.demandeeLe) : 0;
  return (
    <div className="seq-voile">
      <div className="carte seq" role="dialog" aria-modal="true" aria-label="Compte rendu">
        <div className="seq-tete">
          <h1>{titre}</h1>
          <button onClick={clore}>Fermer</button>
        </div>
        {!terminee && (
          <>
            <label className="champ">
              Fiche
              <select value={entrepriseId} onChange={(e) => choisirFiche(e.target.value)}>
                <option value="">Aucune</option>
                {entrepriseId && !organisations.donnees?.some((o) => o.id === entrepriseId) && (
                  <option value={entrepriseId}>{organisation ?? 'Fiche choisie'}</option>
                )}
                {organisations.donnees?.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.nom}
                  </option>
                ))}
              </select>
            </label>
            <label className="champ">
              Texte en vrac
              <textarea
                rows={5}
                maxLength={20000}
                value={c.texte}
                onChange={(e) => c.changer(e.target.value)}
                onBlur={() => void c.enregistrer()}
              />
            </label>
            {c.avis && (
              <p className="bandeau" role="status">
                {c.avis}
              </p>
            )}
            {c.erreur && (
              <p className="bandeau erreur" role="alert">
                {c.erreur}
              </p>
            )}
            <div className="ligne">
              <button
                className={formulaire ? undefined : 'principal'}
                disabled={!c.texte.trim() || attend || dejaEcrit !== null}
                onClick={() => void proposer()}
              >
                Proposer
              </button>
              {!formulaire && (
                <button
                  disabled={!c.texte.trim()}
                  onClick={() => corriger(aLaMain(c.texte, fiche))}
                >
                  Ranger à la main
                </button>
              )}
              {reprendre && dejaEcrit === null && (
                <button
                  onClick={() => {
                    setFormulaire(depuisProposition(proposition, fiche));
                    setModifie(false);
                  }}
                >
                  Reprendre la proposition
                </button>
              )}
              {attend && (
                <span role="status">
                  {ETATS[capture.demande]} · {duree(depuis)}
                </span>
              )}
              <span className="sous">Claude reçoit ce texte et le contexte de la fiche.</span>
            </div>
            {capture?.demande === 'echec' && <p className="bandeau erreur">{capture.erreur}</p>}
            {executant.donnees && !executant.donnees.disponible && (
              <p className="bandeau">Claude n’est pas disponible : lancez l’exécutant.</p>
            )}
            {formulaire && (
              <>
                <Formulaire valeurs={formulaire} fiche={fiche} changer={corriger} />
                <div className="cap-apercu">
                  <div className="surtitre">Sera écrit</div>
                  <ul className="liste">
                    {apercu(formulaire, fiche ? (organisation ?? 'la fiche') : null).map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                </div>
              </>
            )}
            {dejaEcrit && <p className="bandeau">Déjà écrit dans HubSpot : {dejaEcrit}.</p>}
          </>
        )}
        {actions.message && (
          <p
            className={actions.message.erreur ? 'bandeau erreur' : 'bandeau'}
            role={actions.message.erreur ? 'alert' : 'status'}
          >
            {actions.message.texte}
          </p>
        )}
        {!terminee && (
          <div className="ligne seq-pied">
            {aEcarter ? (
              <>
                <span>Écarter ce texte ? Il quitte la liste sans rien écrire.</span>
                <button onClick={() => void ecarter()}>Confirmer l’écart</button>
                <button onClick={() => setAEcarter(false)}>Garder</button>
              </>
            ) : (
              <>
                <button className="nu retard" onClick={() => setAEcarter(true)}>
                  Écarter
                </button>
                {formulaire && (
                  <button className="principal seq-droite" onClick={() => void valider()}>
                    Valider et enregistrer
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
