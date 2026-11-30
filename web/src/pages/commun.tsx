import type { LigneOrganisation, Prochaine } from '../../../src/crm/lectures.js';
import { date, ou } from '../format.js';

const COULEURS: Record<string, string> = {
  Commercial: '#089c83',
  Financement: '#b7791f',
  'R&D': '#6b46c1',
  Communication: '#c2407a',
  Administratif: '#0e91d8',
  Personnel: '#4a5f70',
};

export function Domaine({ nom }: { nom: string | null }) {
  if (!nom) return <>—</>;
  return (
    <>
      <span className="pastille" style={{ background: COULEURS[nom] ?? '#4a5f70' }} />
      {nom}
    </>
  );
}

export function Rythme({ o }: { o: LigneOrganisation }) {
  if (o.refroidit) return <span className="badge alerte">Refroidit · {o.joursSansEchange} j</span>;
  if (o.rythmeJours === null) return <>—</>;
  return <span className="badge">Tous les {o.rythmeJours} j</span>;
}

export function Action({ a }: { a: Prochaine }) {
  if (!a.texte && !a.date) return <>—</>;
  return (
    <>
      <strong>{date(a.date)}</strong>
      <span className="sous">{ou(a.texte)}</span>
    </>
  );
}

export function Chargement({ erreur }: { erreur: string | null }) {
  return erreur ? (
    <p className="bandeau erreur" role="alert">
      {erreur}
    </p>
  ) : (
    <p role="status">Chargement…</p>
  );
}

export function Titre({ surtitre, titre }: { surtitre: string; titre: string }) {
  return (
    <div>
      <div className="surtitre">{surtitre}</div>
      <h1>{titre}</h1>
    </div>
  );
}
