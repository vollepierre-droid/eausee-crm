import { useState } from 'react';
import type { ActionPreparee, Relances } from '../../../../../src/crm/relances.js';
import type { Annulation, Ventilation as Resultat } from '../../../../../src/crm/ventiler.js';
import { annonceEcriture, api } from '../../../api.js';
import { useActions } from '../ecriture.js';
import { jourLong } from '../temps.js';

export function Ventilation({
  actions,
  dernierLot,
  relire,
}: {
  actions: ActionPreparee[];
  dernierLot: Relances['dernierLot'];
  relire: () => void;
}) {
  const { seul, message } = useActions(relire);
  // The preview keeps the actions it was computed on.
  const [apercu, setApercu] = useState<{
    r: Resultat;
    cles: string[];
    noms: Map<string, string>;
  } | null>(null);
  const envoyer = (body: unknown) =>
    api<Resultat>('/api/relances/ventiler', { method: 'POST', body });

  const preparer = () =>
    seul(async () => {
      const cles = actions.map((a) => a.cle);
      const r = await envoyer({ cles, apercu: true });
      setApercu({ r, cles, noms: new Map(actions.map((a) => [a.cle, a.organisation])) });
      return null;
    });
  const confirmer = () =>
    seul(async () => {
      const { cles, r: vu } = apercu!;
      setApercu(null);
      const { taches, repartition } = vu;
      const r = await envoyer({ cles, apercu: false, taches, repartition });
      if (r.simulation) return { texte: annonceEcriture(r), erreur: false };
      return {
        texte: [`${r.deplacees} tâche(s) déplacée(s).`, ...r.echecs].join(' '),
        erreur: r.echecs.length > 0,
      };
    });
  const annuler = () =>
    seul(async () => {
      const r = await api<Annulation>('/api/relances/ventiler/annuler', {
        method: 'POST',
        body: { lot: dernierLot!.id },
      });
      if (r.simulation) return { texte: annonceEcriture(r), erreur: false };
      const laissees = r.ignorees ? `, ${r.ignorees} laissée(s) : modifiées depuis` : '';
      return {
        texte: [`${r.remises} tâche(s) remise(s)${laissees}.`, ...r.echecs].join(' '),
        erreur: r.echecs.length > 0,
      };
    });
  const noms = (cles: string[]) => cles.map((c) => apercu!.noms.get(c) ?? c).join(', ');

  return (
    <>
      <button
        disabled={!actions.length}
        title="Étale les tâches des actions affichées sur les jours ouvrés suivants."
        onClick={() => void preparer()}
      >
        Ventiler le surplus
      </button>
      {dernierLot && <button onClick={() => void annuler()}>Annuler la ventilation</button>}
      {apercu && (
        <div className="sec-apercu">
          <ul className="liste">
            {apercu.r.repartition.map((j) => (
              <li key={j.jour}>
                <strong>{jourLong(j.jour)}</strong> : {noms(j.cles)}
              </li>
            ))}
          </ul>
          {apercu.r.sansTache.length > 0 && (
            <p>Sans tâche à déplacer : {noms(apercu.r.sansTache)}</p>
          )}
          {apercu.r.sansPlace.length > 0 && <p>Sans place : {noms(apercu.r.sansPlace)}</p>}
          <div className="ligne">
            <button
              className="principal"
              disabled={!apercu.r.repartition.length}
              onClick={() => void confirmer()}
            >
              Confirmer
            </button>
            <button onClick={() => setApercu(null)}>Ne pas ventiler</button>
          </div>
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
    </>
  );
}
