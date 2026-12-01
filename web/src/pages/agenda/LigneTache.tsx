import type { TacheVue } from '../../../../src/crm/taches.js';
import { couleur, heure } from '../secretaire/temps.js';
import { prendre, TYPES, type Gestes } from './commun.js';

export function LigneTache({ t, gestes }: { t: TacheVue; gestes: Gestes }) {
  return (
    <div className="tache" draggable={!t.fait} onDragStart={prendre(t)}>
      <input
        type="checkbox"
        aria-label={`Marquer faite : ${t.titre}`}
        checked={t.fait}
        disabled={t.fait}
        onChange={() => gestes.fait(t)}
      />
      <span className="pastille" style={{ background: couleur(t.domaine) }} />
      <span className={t.fait ? 'tache-texte faite' : 'tache-texte'}>
        <strong>{t.titre}</strong>
        <span className="sous">
          {[TYPES[t.type], t.contact?.nom, t.organisation?.nom].filter(Boolean).join(' · ')}
        </span>
      </span>
      {t.echeance && <span className="date">{heure(t.echeance)}</span>}
    </div>
  );
}
