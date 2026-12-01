import type { FicheDetail } from '../../../../src/crm/fiches.js';
import { useDonnees } from '../../api.js';
import { date, montant, ou } from '../../format.js';
import type { EtatApp } from '../../shell/Etat.js';
import { Champs } from './Champs.js';
import type { Ecrire } from './ecriture.js';

const Lignes = ({ lignes }: { lignes: [string, string][] }) => (
  <dl>
    {lignes.map(([nom, valeur]) => (
      <div key={nom}>
        <dt className="surtitre">{nom}</dt>
        <dd className="texte-libre">{valeur}</dd>
      </div>
    ))}
  </dl>
);

export function Details({
  fiche,
  ecrire,
  signaler,
}: {
  fiche: FicheDetail;
  ecrire: Ecrire;
  signaler(texte: string): void;
}) {
  const domaines = useDonnees<EtatApp>('/api/etat').donnees?.domaines ?? [];
  const commun = { domaines, ecrire, signaler };
  if (fiche.type === 'entreprise') {
    const e = fiche.entreprise;
    return (
      <div className="page">
        <Champs
          {...commun}
          chemin={`/api/organisations/${fiche.id}`}
          suggestion={e.prochaineAction.texte ?? ''}
          serveur={{
            domaine: e.domaine ?? '',
            rythme: e.rythmeJours?.toString() ?? '',
            action: e.prochaineActionSaisie ?? '',
          }}
        />
        <Lignes
          lignes={[
            ['Contexte', e.contexte ?? 'Aucun contexte renseigné.'],
            ['Secteur', ou(e.secteur)],
            ['Ville', ou(e.ville)],
            ['Site', ou(e.site)],
            ['Prochaine échéance', date(e.prochaineAction.date)],
          ]}
        />
      </div>
    );
  }
  if (fiche.type === 'contact') {
    const c = fiche.contact;
    return (
      <div className="page">
        <Champs
          {...commun}
          chemin={`/api/contacts/${fiche.id}`}
          suggestion=""
          serveur={{
            fonction: c.fonction ?? '',
            email: c.email ?? '',
            telephone: c.telephone ?? '',
            domaine: c.domaineRelation ?? '',
            rythme: c.rythmeContactJours?.toString() ?? '',
            action: c.prochaineAction ?? '',
          }}
        />
        <Lignes lignes={[['Base légale', ou(c.baseLegale)]]} />
      </div>
    );
  }
  const o = fiche.opportunite;
  return (
    <Lignes
      lignes={[
        ['Montant', montant(o.montant)],
        ['Échéance', date(o.echeance)],
        ['Prochaine étape', ou(o.prochaineEtape)],
        ['Motif de clôture', ou(o.motif)],
      ]}
    />
  );
}
