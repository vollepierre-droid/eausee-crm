import type { Semaine } from '../../../../src/crm/agenda.js';
import { adresse } from '../../route.js';
import { court, instantParis, jourParis, minutesParis, plusJours } from './dates.js';
import { placer } from './placer.js';

const DEBUT = 8 * 60;
const FIN = 19 * 60;
const PX = 1.2; // per minute
const heure = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;

// Only meetings: a linked one opens on its detail.
export function Grille({ jours, data }: { jours: string[]; data: Semaine }) {
  const colonne = (jour: string) => {
    const borne = (iso: string) => {
      const j = jourParis(new Date(iso));
      return j < jour ? 0 : j > jour ? 24 * 60 : minutesParis(new Date(iso));
    };
    const items = [
      ...data.rdv
        .filter((r) => !r.journeeEntiere)
        .map((r) => ({ cle: r.id, titre: r.titre, lie: r.lie, debut: r.debut, fin: r.fin })),
    ]
      .map((i) => ({ ...i, de: borne(i.debut), a: borne(i.fin) }))
      .filter((i) => i.a > DEBUT && i.de < FIN);
    const places = placer(items.map((i) => ({ cle: i.cle, debut: i.de, fin: i.a })));
    return items.map((i) => {
      const p = places.get(i.cle)!;
      const de = Math.max(i.de, DEBUT);
      const proprietes = {
        className: 'gr-element rdv',
        style: {
          top: (de - DEBUT) * PX,
          height: Math.max(16, (Math.min(i.a, FIN) - de) * PX - 1),
          left: `${(p.colonne / p.colonnes) * 100}%`,
          width: `${100 / p.colonnes}%`,
        },
        title: `${heure(i.de)} – ${heure(i.a)} · ${i.titre}`,
      };
      const texte = `${heure(i.de)} ${i.titre}`;
      return i.lie ? (
        <a key={i.cle} href={adresse('rendez-vous', i.cle)} {...proprietes}>
          {texte}
        </a>
      ) : (
        <div key={i.cle} {...proprietes}>
          {texte}
        </div>
      );
    });
  };
  const journee = (jour: string) =>
    data.rdv.filter(
      (r) =>
        r.journeeEntiere &&
        new Date(r.debut) < instantParis(plusJours(jour, 1), 0) &&
        new Date(r.fin) > instantParis(jour, 0),
    );
  return (
    <section className="carte gr" aria-label="Rendez-vous">
      <div
        className="gr-grille"
        style={{ gridTemplateColumns: `44px repeat(${jours.length}, minmax(0, 1fr))` }}
      >
        <div />
        {jours.map((j) => (
          <strong key={j}>{court(j)}</strong>
        ))}
        <span className="date">Journée</span>
        {jours.map((j) => (
          <div key={j} className="gr-journee">
            {journee(j).map((r) =>
              r.lie ? (
                <a key={r.id} className="badge" href={adresse('rendez-vous', r.id)}>
                  {r.titre}
                </a>
              ) : (
                <span key={r.id} className="badge">
                  {r.titre}
                </span>
              ),
            )}
          </div>
        ))}
        <div className="gr-heures" style={{ height: (FIN - DEBUT) * PX }}>
          {Array.from({ length: (FIN - DEBUT) / 60 }, (_, i) => (
            <span key={i} className="date" style={{ top: i * 60 * PX }}>
              {DEBUT / 60 + i} h
            </span>
          ))}
        </div>
        {jours.map((j) => (
          <div key={j} className="gr-colonne" style={{ height: (FIN - DEBUT) * PX }}>
            {colonne(j)}
          </div>
        ))}
      </div>
    </section>
  );
}
