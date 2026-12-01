import { useEffect, useRef, useState } from 'react';
import type { FicheDetail } from '../../../../src/crm/fiches.js';
import { useDonnees } from '../../api.js';
import { useProfil } from '../../profil.js';
import { VUE_DE } from '../../route.js';
import { Panneau as CompteRendu } from '../captures/Panneau.js';
import { Chargement } from '../commun.js';
import { Activites } from './Activites.js';
import { Chaine } from './Chaine.js';
import { useEcriture } from './ecriture.js';
import { FriseFiche, type EtapeLue } from './FriseFiche.js';
import { Liens } from './Liens.js';
import { Reunions } from './Reunions.js';
import { compteRenduDe, Vue } from './Vue.js';

const ONGLETS = [
  ['vue', 'Vue d’ensemble'],
  ['activites', 'Activités'],
  ['reunions', 'Réunions'],
  ['liens', 'Liens'],
] as const;
type Onglet = (typeof ONGLETS)[number][0];
const SURTITRES = { entreprise: 'Entreprise', contact: 'Contact', affaire: 'Opportunité' };

// One record, over the screen it was opened from.
export function Panneau({
  type,
  id,
  fermer,
  ecrit,
}: {
  type: FicheDetail['type'];
  id: string;
  fermer(): void;
  // Called after each write, so the screen under the panel can be read again.
  ecrit?: () => void;
}) {
  const { donnees, erreur, relire } = useDonnees<FicheDetail>(`/api/${VUE_DE[type]}/${id}`);
  const etapes = useDonnees<EtapeLue[]>('/api/etapes').donnees ?? [];
  // After a write the form takes the server values again: its key changes with each reread.
  const [version, setVersion] = useState(0);
  const [lues, setLues] = useState<FicheDetail | null>(null);
  const [aRafraichir, setARafraichir] = useState(false);
  if (donnees !== lues) {
    setLues(donnees);
    if (aRafraichir) {
      setVersion(version + 1);
      setARafraichir(false);
    }
  }
  const relireTout = () => {
    ecrit?.();
    relire();
  };
  const { message, ecrire, signaler } = useEcriture(() => {
    setARafraichir(true);
    relireTout();
  });
  const { courant: profil } = useProfil();
  const [onglet, setOnglet] = useState<Onglet>('vue');
  const [compteRendu, setCompteRendu] = useState(false);

  const dialogue = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const avant = document.activeElement as HTMLElement | null;
    dialogue.current?.focus();
    return () => {
      if (avant?.isConnected) avant.focus();
    };
  }, []);
  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !compteRendu) fermer();
    };
    window.addEventListener('keydown', touche);
    return () => window.removeEventListener('keydown', touche);
  }, [compteRendu, fermer]);

  const nouveau = donnees && compteRenduDe(donnees);
  const affaire = donnees?.type === 'affaire' ? donnees.opportunite : null;
  const changer = (etape: string) =>
    void ecrire(`/api/affaires/${id}/etape`, 'POST', {
      etape,
      ...(profil ? { auteurId: profil } : {}),
    });
  // The earliest closing stage of each kind, as HubSpot orders them.
  const issue = (gagne: boolean) =>
    affaire && !affaire.horsPipeline && affaire.clos !== (gagne ? 'gagne' : 'perdu')
      ? etapes.find((e) => e.clos && e.gagne === gagne)
      : undefined;
  const gagnee = issue(true);
  const perdue = issue(false);

  return (
    <>
      <div className="fiche-voile">
        <div
          className="fiche-panneau page"
          role="dialog"
          aria-modal="true"
          aria-label={donnees?.nom ?? 'Fiche'}
          tabIndex={-1}
          ref={dialogue}
        >
          <div className="seq-tete">
            <div>
              <div className="surtitre">{SURTITRES[type]}</div>
              {donnees && <h2>{donnees.nom}</h2>}
            </div>
            <div className="ligne">
              {gagnee && <button onClick={() => changer(gagnee.id)}>Gagnée</button>}
              {perdue && <button onClick={() => changer(perdue.id)}>Perdue</button>}
              <button onClick={fermer}>Fermer</button>
            </div>
          </div>
          {erreur && <Chargement erreur={erreur} />}
          {!donnees ? (
            !erreur && <Chargement erreur={null} />
          ) : (
            <>
              <Chaine
                fiche={donnees}
                versLiens={() => setOnglet('liens')}
                versActivites={() => setOnglet('activites')}
              />
              <FriseFiche
                etapes={etapes}
                position={donnees.position}
                horsPipeline={affaire?.horsPipeline ?? false}
                changer={affaire ? changer : undefined}
              />
              <div className="onglets" role="tablist">
                {ONGLETS.map(([cle, nom]) => (
                  <button
                    key={cle}
                    role="tab"
                    aria-selected={onglet === cle}
                    onClick={() => setOnglet(cle)}
                  >
                    {nom}
                  </button>
                ))}
              </div>
              {message && (
                <p
                  className={message.erreur ? 'bandeau erreur' : 'bandeau'}
                  role={message.erreur ? 'alert' : 'status'}
                >
                  {message.texte}
                </p>
              )}
              <div className="page" role="tabpanel">
                {onglet === 'vue' && (
                  <Vue
                    fiche={donnees}
                    version={version}
                    ecrire={ecrire}
                    signaler={signaler}
                    relire={relireTout}
                    compteRendu={nouveau ? () => setCompteRendu(true) : null}
                  />
                )}
                {onglet === 'activites' && (
                  <Activites
                    titre="Activités à faire"
                    activites={donnees.activites}
                    ecrire={ecrire}
                  />
                )}
                {onglet === 'reunions' && <Reunions reunions={donnees.reunions} />}
                {onglet === 'liens' && <Liens fiche={donnees} ecrire={ecrire} />}
              </div>
            </>
          )}
        </div>
      </div>
      {compteRendu && nouveau && (
        <CompteRendu
          capture={null}
          nouveau={nouveau}
          fermer={() => {
            setCompteRendu(false);
            relire();
          }}
        />
      )}
    </>
  );
}
