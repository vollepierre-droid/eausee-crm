import type { EngagementVue } from '../../../../src/crm/engagements.js';
import { annonceEcriture, api } from '../../api.js';
import { date } from '../../format.js';
import { useActions } from '../secretaire/ecriture.js';

export function Engagements({
  engagements,
  relire,
}: {
  engagements: EngagementVue[];
  relire: () => void;
}) {
  const actions = useActions(relire);
  const cocher = (e: EngagementVue) =>
    actions.seul(async () => {
      const r = await api<{ simulation: boolean }>(`/api/engagements/${e.id}/fait`, {
        method: 'POST',
        body: { fait: !e.fait },
      });
      // Without a task behind it, ticking stays in the application: nothing to announce.
      return r.simulation || e.tache ? { texte: annonceEcriture(r), erreur: false } : null;
    });
  const bloc = (sens: EngagementVue['sens'], titre: string) => {
    const liste = engagements.filter((e) => e.sens === sens);
    return (
      <section className="carte" aria-label={titre}>
        <h2>{titre}</h2>
        <ul className="liste">
          {liste.map((e) => (
            <li key={e.id}>
              <label className="cap-case">
                <input
                  type="checkbox"
                  aria-label={e.texte}
                  checked={e.fait}
                  onChange={() => void cocher(e)}
                />
                <span className={e.fait ? 'tache-texte faite' : 'tache-texte'}>{e.texte}</span>
              </label>
              {e.echeance && <span className="sous">avant le {date(e.echeance)}</span>}
              {e.enRetard && <span className="badge alerte">En retard</span>}
              {e.tache && <span className="sous">Cocher termine la tâche.</span>}
            </li>
          ))}
        </ul>
        {liste.length === 0 && <p>Aucun.</p>}
      </section>
    );
  };
  return (
    <>
      {actions.message && (
        <p
          className={actions.message.erreur ? 'bandeau erreur' : 'bandeau'}
          role={actions.message.erreur ? 'alert' : 'status'}
        >
          {actions.message.texte}
        </p>
      )}
      {bloc('nous', 'Nos engagements')}
      {bloc('eux', 'Leurs engagements')}
    </>
  );
}
