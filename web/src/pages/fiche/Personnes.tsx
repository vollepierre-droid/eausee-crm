import { useState, type FormEvent } from 'react';
import type { Fiche } from '../../../../src/crm/lectures.js';
import { ou } from '../../format.js';
import type { Ecrire } from './ecriture.js';

const VIDE = { prenom: '', nom: '', email: '' };

export function Personnes({
  entrepriseId,
  personnes,
  ecrire,
}: {
  entrepriseId: string;
  personnes: Fiche['personnes'];
  ecrire: Ecrire;
}) {
  const [choisie, setChoisie] = useState<string | null>(null);
  const [ajout, setAjout] = useState<typeof VIDE | null>(null);
  const p = personnes.find((x) => x.id === choisie) ?? personnes[0];
  const creer = async (e: FormEvent) => {
    e.preventDefault();
    if (!ajout) return;
    const fait = await ecrire('/api/contacts', 'POST', {
      entrepriseId,
      prenom: ajout.prenom,
      nom: ajout.nom,
      champs: ajout.email ? { email: ajout.email } : {},
    });
    if (fait) setAjout(null);
  };
  const champ = (cle: keyof typeof VIDE, libelle: string) => (
    <label className="champ">
      {libelle}
      <input
        type={cle === 'email' ? 'email' : 'text'}
        value={ajout![cle]}
        onChange={(e) => setAjout({ ...ajout!, [cle]: e.target.value })}
      />
    </label>
  );
  return (
    <section className="carte page">
      <h2>Personnes</h2>
      <ul className="liste">
        {personnes.map((x) => (
          <li key={x.id}>
            <button className="nu" aria-pressed={x.id === p?.id} onClick={() => setChoisie(x.id)}>
              {x.nom}
              {x.fonction ? ` · ${x.fonction}` : ''}
            </button>
          </li>
        ))}
      </ul>
      {p ? (
        <dl>
          <dt className="surtitre">E-mail</dt>
          <dd>{ou(p.email)}</dd>
          <dt className="surtitre">Téléphone</dt>
          <dd>{ou(p.telephone)}</dd>
          <dt className="surtitre">Base légale</dt>
          <dd>{ou(p.baseLegale)}</dd>
          <dt className="surtitre">Prochaine action</dt>
          <dd>{ou(p.prochaineAction)}</dd>
        </dl>
      ) : (
        <p>Aucune personne.</p>
      )}
      {ajout ? (
        <form className="page" onSubmit={(e) => void creer(e)}>
          {champ('prenom', 'Prénom')}
          {champ('nom', 'Nom')}
          {champ('email', 'E-mail')}
          <div className="ligne">
            <button
              type="submit"
              className="principal"
              disabled={!`${ajout.prenom}${ajout.nom}`.trim()}
            >
              Créer le contact
            </button>
            <button type="button" onClick={() => setAjout(null)}>
              Annuler
            </button>
          </div>
        </form>
      ) : (
        <button onClick={() => setAjout(VIDE)}>Ajouter une personne</button>
      )}
    </section>
  );
}
