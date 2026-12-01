import type { FicheCommune, Maillon } from '../../../../src/crm/fiches.js';
import { adresse, VUE_DE } from '../../route.js';

const MAILLONS = [
  ['entreprise', 'Entreprise', 'entreprise'],
  ['contact', 'Contact', 'contact'],
  ['opportunite', 'Opportunité', 'affaire'],
] as const;

// The record among the objects linked to it.
export function Chaine({
  fiche,
  versLiens,
  versActivites,
}: {
  fiche: FicheCommune;
  versLiens(): void;
  versActivites(): void;
}) {
  const maillon = (m: Maillon, type: FicheCommune['type']) => {
    if (!m.principal) return <span className="sous">Aucun</span>;
    if (type === fiche.type) return <strong aria-current="true">{m.principal.nom}</strong>;
    return <a href={adresse(VUE_DE[type], m.principal.id)}>{m.principal.nom}</a>;
  };
  const { activites } = fiche.chaine;
  return (
    <nav aria-label="Objets liés" className="chaine">
      {MAILLONS.map(([cle, nom, type]) => (
        <div key={cle}>
          <span className="surtitre">{nom}</span>
          {maillon(fiche.chaine[cle], type)}
          {fiche.chaine[cle].autres > 0 && (
            <button className="nu" onClick={versLiens}>
              + {fiche.chaine[cle].autres}
            </button>
          )}
        </div>
      ))}
      <div>
        <span className="surtitre">Activités</span>
        {activites ? (
          <button className="nu" onClick={versActivites}>
            {activites} à faire
          </button>
        ) : (
          <span className="sous">Aucune</span>
        )}
      </div>
    </nav>
  );
}
