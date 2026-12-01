import { useState } from 'react';
import type { CaptureVue } from '../../../../src/crm/captures.js';
import type { RendezVousDetail } from '../../../../src/crm/rendezvous.js';
import { useDonnees } from '../../api.js';
import { date, dateHeure, ou } from '../../format.js';
import { adresse } from '../../route.js';
import { Engagements } from '../captures/Engagements.js';
import { Panneau } from '../captures/Panneau.js';
import { lireCompteRendu } from '../captures/useCompteRendu.js';
import { Chargement } from '../commun.js';

const ONGLETS = ['Préparation', 'Compte rendu', 'Liens'] as const;
const adresseWeb = (v: string | null) => {
  try {
    return v && ['http:', 'https:'].includes(new URL(v).protocol) ? v : null;
  } catch {
    return null;
  }
};

export function Detail({ id }: { id: string }) {
  const { donnees: r, erreur, relire } = useDonnees<RendezVousDetail>(`/api/rendez-vous/${id}`);
  const [onglet, setOnglet] = useState<(typeof ONGLETS)[number]>('Préparation');
  const [ouvert, setOuvert] = useState<{ capture: CaptureVue | null } | null>(null);
  const [echec, setEchec] = useState<string | null>(null);
  const retour = <a href={adresse('rendez-vous')}>← Rendez-vous</a>;
  if (!r) {
    return (
      <section className="page">
        {retour}
        <Chargement erreur={erreur} />
      </section>
    );
  }
  const ouvrir = async () => {
    setEchec(null);
    try {
      // Opening before the notes are read could write over them.
      setOuvert({ capture: await lireCompteRendu(id) });
    } catch (e) {
      setEchec((e as Error).message);
    }
  };
  const lien = (
    vue: 'entreprises' | 'contacts' | 'opportunites',
    x: { id: string; nom: string },
  ) => (
    <li key={x.id}>
      <a href={adresse(vue, x.id)}>{x.nom}</a>
    </li>
  );
  const visio = adresseWeb(r.lienVisio);
  return (
    <section className="page">
      {retour}
      <div>
        <div className="surtitre">Rendez-vous · {dateHeure(r.debut)}</div>
        <h2>{r.titre}</h2>
      </div>
      {erreur && <Chargement erreur={erreur} />}
      <div className="onglets" role="tablist">
        {ONGLETS.map((o) => (
          <button key={o} role="tab" aria-selected={onglet === o} onClick={() => setOnglet(o)}>
            {o}
          </button>
        ))}
      </div>
      {onglet === 'Préparation' && (
        <div className="page" role="tabpanel">
          <section className="carte">
            <h3>Fiches liées</h3>
            <ul className="liste">
              {r.entreprises.map((x) => lien('entreprises', x))}
              {r.contacts.map((x) => lien('contacts', x))}
              {r.opportunites.map((x) => lien('opportunites', x))}
            </ul>
            {!r.lie && <p>Aucune fiche liée.</p>}
          </section>
          <section className="carte">
            <h3>Dernier échange</h3>
            {r.dernierEchange ? (
              <p>
                <span className="date">{date(r.dernierEchange.date)}</span> {r.dernierEchange.texte}
              </p>
            ) : (
              <p>Aucun échange enregistré.</p>
            )}
          </section>
          <Engagements engagements={r.engagements} relire={relire} />
        </div>
      )}
      {onglet === 'Compte rendu' && (
        <div className="carte page" role="tabpanel">
          <p>{r.compteRendu ? 'Un compte rendu est enregistré.' : 'Pas encore de compte rendu.'}</p>
          <div className="ligne">
            <button className="principal" onClick={() => void ouvrir()}>
              Ouvrir le compte rendu
            </button>
          </div>
          {echec && (
            <p className="bandeau erreur" role="alert">
              {echec}
            </p>
          )}
        </div>
      )}
      {onglet === 'Liens' && (
        <div className="carte page" role="tabpanel">
          <p>Lieu : {ou(r.lieu)}</p>
          {visio ? (
            <a href={visio} target="_blank" rel="noreferrer">
              Rejoindre la visioconférence
            </a>
          ) : (
            <p>Pas de lien de visioconférence.</p>
          )}
        </div>
      )}
      {ouvert && (
        <Panneau
          capture={ouvert.capture}
          nouveau={{ type: 'compte_rendu', rendezVousId: id }}
          fermer={() => {
            setOuvert(null);
            relire();
          }}
        />
      )}
    </section>
  );
}
