import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { LigneEntreprise, LigneOpportunite } from '../../../../src/crm/fiches.js';
import type { Resultat } from '../../../../src/crm/recherche.js';
import { annonceEcriture, api, useDonnees } from '../../api.js';
import { adresse, VUE_DE } from '../../route.js';
import { jourParis } from '../agenda/dates.js';
import type { EtapeLue } from '../fiche/FriseFiche.js';
import { FormulaireActivite, type CiblesActivite } from './FormulaireActivite.js';

const CHOIX = [
  ['contact', 'Contact'],
  ['entreprise', 'Entreprise'],
  ['affaire', 'Opportunité'],
  ['activite', 'Activité'],
] as const;
type Choix = (typeof CHOIX)[number][0];
type Retour = { simulation: boolean; id?: string };
type Message = { texte: string; erreur: boolean };

export function Creer({ apres }: { apres?: () => void }) {
  const [menu, setMenu] = useState(false);
  const [choix, setChoix] = useState<Choix | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const bouton = useRef<HTMLButtonElement>(null);
  // The menu item that opened the dialog is gone: focus comes back to « Créer ».
  const clore = () => {
    setChoix(null);
    bouton.current?.focus();
  };
  return (
    <div className="creer">
      <button
        ref={bouton}
        className="principal"
        aria-expanded={menu}
        onClick={() => setMenu(!menu)}
      >
        Créer
      </button>
      {menu && (
        <ul role="menu" className="creer-menu">
          {CHOIX.map(([cle, nom]) => (
            <li key={cle} role="none">
              <button
                role="menuitem"
                onClick={() => {
                  setChoix(cle);
                  setMenu(false);
                  setMessage(null);
                }}
              >
                {nom}
              </button>
            </li>
          ))}
        </ul>
      )}
      {message && (
        <p className="bandeau" role="status">
          {message}
        </p>
      )}
      {choix && (
        <Dialogue titre={`Créer : ${CHOIX.find(([c]) => c === choix)![1]}`} fermer={clore}>
          {choix === 'activite' ? (
            <Activite
              annuler={clore}
              fermer={() => {
                clore();
                setMessage(annonceEcriture({ simulation: false }));
                apres?.();
              }}
            />
          ) : (
            <Fiche
              type={choix}
              fini={(type, id) => {
                setChoix(null);
                apres?.();
                location.hash = adresse(VUE_DE[type], id);
              }}
            />
          )}
        </Dialogue>
      )}
    </div>
  );
}

function Dialogue({
  titre,
  fermer,
  children,
}: {
  titre: string;
  fermer(): void;
  children: ReactNode;
}) {
  const boite = useRef<HTMLDivElement>(null);
  useEffect(() => {
    boite.current?.focus();
  }, []);
  useEffect(() => {
    const touche = (e: KeyboardEvent) => e.key === 'Escape' && fermer();
    window.addEventListener('keydown', touche);
    return () => window.removeEventListener('keydown', touche);
  }, [fermer]);
  return (
    <div className="seq-voile">
      <div
        ref={boite}
        tabIndex={-1}
        className="carte page creer-dialogue"
        role="dialog"
        aria-modal="true"
        aria-label={titre}
      >
        <div className="seq-tete">
          <h2>{titre}</h2>
          <button onClick={fermer}>Fermer</button>
        </div>
        {children}
      </div>
    </div>
  );
}

const Champ = ({
  nom,
  valeur,
  changer,
  type = 'text',
}: {
  nom: string;
  valeur: string;
  changer(v: string): void;
  type?: string;
}) => (
  <label className="champ">
    {nom}
    <input type={type} value={valeur} onChange={(e) => changer(e.target.value)} />
  </label>
);

const VIDE = {
  nom: '',
  prenom: '',
  email: '',
  site: '',
  titre: '',
  entrepriseId: '',
  contactId: '',
  etape: '',
  montant: '',
  echeance: '',
  nouvelle: false,
  nomEntreprise: '',
};

function Fiche({
  type,
  fini,
}: {
  type: 'contact' | 'entreprise' | 'affaire';
  fini(type: 'contact' | 'entreprise' | 'affaire', id: string): void;
}) {
  const entreprises = useDonnees<LigneEntreprise[]>(
    type === 'entreprise' ? null : '/api/entreprises',
  );
  const etapes = useDonnees<EtapeLue[]>(type === 'affaire' ? '/api/etapes' : null);
  const [s, setS] = useState(VIDE);
  const [domaine, setDomaine] = useState<string | null>(null);
  const [semblables, setSemblables] = useState<Resultat[] | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [occupe, setOccupe] = useState(false);
  const enCours = useRef(false);
  const maj = (changes: Partial<typeof VIDE>) => {
    setS((avant) => ({ ...avant, ...changes }));
    // Anything typed again asks for the look-alikes again.
    setSemblables(null);
  };

  // The company of an address: found by its domain, or proposed.
  // A tick given for one domain never carries over to another.
  const poser = (nouveau: string | null) => {
    if (nouveau !== domaine) maj({ nouvelle: false, nomEntreprise: '' });
    setDomaine(nouveau);
  };
  const chercherEntreprise = async () => {
    if (!s.email.includes('@')) return poser(null);
    try {
      const r = await api<{ entreprise: { id: string } | null; domaine: string | null }>(
        `/api/entreprise-pour-adresse?email=${encodeURIComponent(s.email)}`,
      );
      if (r.entreprise && !s.entrepriseId) maj({ entrepriseId: r.entreprise.id });
      poser(r.entreprise ? null : r.domaine);
    } catch {
      // The company is then chosen by hand.
      poser(null);
    }
  };

  const options = entreprises.donnees ?? [];
  const entreprise = options.find((e) => e.id === s.entrepriseId);
  const creerEntreprise = type === 'contact' && s.nouvelle && domaine !== null && !s.entrepriseId;
  const etapesOuvertes = (etapes.donnees ?? []).filter((e) => !e.clos);
  const etape = s.etape || etapesOuvertes[0]?.id || '';
  const pret =
    type === 'contact'
      ? `${s.prenom}${s.nom}`.trim() !== '' && (s.entrepriseId !== '' || creerEntreprise)
      : type === 'entreprise'
        ? s.nom.trim() !== ''
        : s.titre.trim() !== '' && s.entrepriseId !== '' && etape !== '';

  const tester = (): unknown =>
    type === 'entreprise'
      ? { type, nom: s.nom, site: s.site }
      : type === 'affaire'
        ? { type, nom: s.titre }
        : { type, nom: `${s.prenom} ${s.nom}`.trim(), email: s.email };

  const envoyer = async (e: FormEvent, confirme = false) => {
    e.preventDefault();
    if (enCours.current || !pret) return;
    enCours.current = true;
    setOccupe(true);
    setMessage(null);
    let creee: string | null = null;
    try {
      if (!confirme) {
        const memes = [
          ...(await api<Resultat[]>('/api/doublons', { method: 'POST', body: tester() })),
          ...(creerEntreprise
            ? await api<Resultat[]>('/api/doublons', {
                method: 'POST',
                body: { type: 'entreprise', nom: s.nomEntreprise || domaine, site: domaine },
              })
            : []),
        ];
        if (memes.length) {
          setSemblables(memes);
          return;
        }
      }
      let entrepriseId = s.entrepriseId;
      if (creerEntreprise) {
        const r = await api<Retour>('/api/entreprises', {
          method: 'POST',
          body: { nom: s.nomEntreprise || domaine, ...(domaine ? { site: domaine } : {}) },
        });
        if (r.simulation) return setMessage({ texte: annonceEcriture(r), erreur: false });
        entrepriseId = r.id!;
        creee = r.id!;
      }
      const r = await api<Retour>(
        type === 'entreprise'
          ? '/api/entreprises'
          : type === 'contact'
            ? '/api/contacts'
            : '/api/opportunites',
        {
          method: 'POST',
          body:
            type === 'entreprise'
              ? { nom: s.nom, ...(s.site ? { site: s.site } : {}) }
              : type === 'contact'
                ? {
                    entrepriseId,
                    prenom: s.prenom,
                    nom: s.nom,
                    champs: s.email ? { email: s.email } : {},
                  }
                : {
                    titre: s.titre,
                    entrepriseId: s.entrepriseId,
                    ...(s.contactId ? { contactId: s.contactId } : {}),
                    etape,
                    ...(s.montant ? { montant: Number(s.montant) } : {}),
                    ...(s.echeance ? { echeance: s.echeance } : {}),
                  },
        },
      );
      if (r.simulation) return setMessage({ texte: annonceEcriture(r), erreur: false });
      fini(type, r.id!);
    } catch (x) {
      if (creee) {
        // The company exists in HubSpot: keep it chosen, so a second try does not make another.
        entreprises.relire();
        maj({ entrepriseId: creee, nouvelle: false });
        const dit = (x as Error).message;
        setMessage({
          texte: dit.includes('créé mais non rattaché')
            ? `Entreprise créée. ${dit}`
            : `Entreprise créée, mais pas le contact. ${dit}`,
          erreur: true,
        });
      } else {
        setMessage({ texte: (x as Error).message, erreur: true });
      }
    } finally {
      enCours.current = false;
      setOccupe(false);
    }
  };

  const liste = (
    nom: string,
    valeur: string,
    changer: (v: string) => void,
    choix: { id: string; nom: string }[],
    vide: string,
  ) => (
    <label className="champ">
      {nom}
      <select value={valeur} onChange={(e) => changer(e.target.value)}>
        <option value="">{vide}</option>
        {choix.map((c) => (
          <option key={c.id} value={c.id}>
            {c.nom}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <form className="page" onSubmit={(e) => void envoyer(e)}>
      {type === 'entreprise' && (
        <>
          <Champ nom="Nom" valeur={s.nom} changer={(nom) => maj({ nom })} />
          <Champ nom="Site" valeur={s.site} changer={(site) => maj({ site })} />
        </>
      )}
      {type === 'contact' && (
        <>
          <Champ nom="Prénom" valeur={s.prenom} changer={(prenom) => maj({ prenom })} />
          <Champ nom="Nom" valeur={s.nom} changer={(nom) => maj({ nom })} />
          <label className="champ">
            E-mail
            <input
              type="email"
              value={s.email}
              onChange={(e) => {
                // The proposal belonged to the address as it was typed.
                poser(null);
                maj({ email: e.target.value });
              }}
              onBlur={() => void chercherEntreprise()}
            />
          </label>
          {liste(
            'Entreprise',
            s.entrepriseId,
            (entrepriseId) => maj({ entrepriseId }),
            options,
            'Aucune',
          )}
          {domaine && !s.entrepriseId && (
            <>
              <label className="cap-case">
                <input
                  type="checkbox"
                  checked={s.nouvelle}
                  onChange={(e) =>
                    maj({ nouvelle: e.target.checked, nomEntreprise: s.nomEntreprise || domaine })
                  }
                />
                Créer aussi l’entreprise « {domaine} »
              </label>
              {s.nouvelle && (
                <Champ
                  nom="Nom de l’entreprise"
                  valeur={s.nomEntreprise}
                  changer={(nomEntreprise) => maj({ nomEntreprise })}
                />
              )}
            </>
          )}
          {!pret && !s.entrepriseId && !domaine && s.email && (
            <p className="sous">Choisissez une entreprise.</p>
          )}
        </>
      )}
      {type === 'affaire' && (
        <>
          <Champ nom="Titre" valeur={s.titre} changer={(titre) => maj({ titre })} />
          {liste(
            'Entreprise',
            s.entrepriseId,
            (entrepriseId) => maj({ entrepriseId, contactId: '' }),
            options,
            'Choisir',
          )}
          {liste(
            'Contact',
            s.contactId,
            (contactId) => maj({ contactId }),
            entreprise?.contacts ?? [],
            'Aucun',
          )}
          {liste(
            'Étape',
            etape,
            (v) => maj({ etape: v }),
            etapesOuvertes.map((e) => ({ id: e.id, nom: e.label })),
            '',
          )}
          <Champ
            nom="Montant"
            type="number"
            valeur={s.montant}
            changer={(montant) => maj({ montant })}
          />
          <Champ
            nom="Échéance"
            type="date"
            valeur={s.echeance}
            changer={(echeance) => maj({ echeance })}
          />
        </>
      )}
      {semblables && (
        <div className="bandeau" role="status">
          <strong>Des fiches semblables existent déjà :</strong>
          <ul className="liste">
            {semblables.map((r) => (
              <li key={`${r.type}-${r.id}`}>
                <a href={adresse(VUE_DE[r.type], r.id)} target="_blank" rel="noreferrer">
                  {r.nom}
                </a>
                {r.detail && <span className="sous">{r.detail}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {message && (
        <p
          className={message.erreur ? 'bandeau erreur' : 'bandeau'}
          role={message.erreur ? 'alert' : 'status'}
        >
          {message.texte}
        </p>
      )}
      <div className="ligne">
        {semblables ? (
          <button
            type="button"
            className="principal"
            disabled={occupe}
            onClick={(e) => void envoyer(e, true)}
          >
            Créer quand même
          </button>
        ) : (
          <button type="submit" className="principal" disabled={occupe || !pret}>
            Créer la fiche
          </button>
        )}
      </div>
    </form>
  );
}

// An activity belongs to a company or an opportunity, or to nothing.
function Activite({ fermer, annuler }: { fermer(): void; annuler(): void }) {
  const entreprises = useDonnees<LigneEntreprise[]>('/api/entreprises').donnees ?? [];
  const opportunites = useDonnees<LigneOpportunite[]>('/api/opportunites').donnees ?? [];
  const [cible, setCible] = useState('');
  const [cle, id] = cible.split(':') as [keyof CiblesActivite | '', string];
  return (
    <>
      <label className="champ">
        Rattachée à
        <select value={cible} onChange={(e) => setCible(e.target.value)}>
          <option value="">Rien</option>
          <optgroup label="Entreprises">
            {entreprises.map((e) => (
              <option key={e.id} value={`entrepriseId:${e.id}`}>
                {e.nom}
              </option>
            ))}
          </optgroup>
          <optgroup label="Opportunités">
            {opportunites
              .filter((o) => o.clos === null)
              .map((o) => (
                <option key={o.id} value={`opportuniteId:${o.id}`}>
                  {o.titre}
                </option>
              ))}
          </optgroup>
        </select>
      </label>
      <FormulaireActivite
        jour={jourParis(new Date())}
        cibles={cle ? { [cle]: id } : {}}
        apres={fermer}
        annuler={annuler}
      />
    </>
  );
}
