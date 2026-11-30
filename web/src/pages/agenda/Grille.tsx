import type { Semaine } from '../../../../src/crm/agenda.js';
import { zone, type Gestes } from './commun.js';
import { court, instantParis, jourParis, minutesParis, plusJours } from './dates.js';
import { placer } from './placer.js';

const DEBUT = 8 * 60;
const FIN = 19 * 60;
const PX = 1.2; // per minute
const heure = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;

export function Grille({
  jours,
  data,
  blocs,
  gestes,
}: {
  jours: string[];
  data: Semaine;
  blocs: boolean;
  gestes: Gestes;
}) {
  const colonne = (jour: string) => {
    const borne = (iso: string) => {
      const j = jourParis(new Date(iso));
      return j < jour ? 0 : j > jour ? 24 * 60 : minutesParis(new Date(iso));
    };
    const items = [
      ...data.rdv
        .filter((r) => !r.journeeEntiere)
        .map((r) => ({ cle: r.id, titre: r.titre, genre: 'rdv', debut: r.debut, fin: r.fin })),
      ...(blocs ? data.blocs : []).map((b) => ({
        cle: `b-${b.tacheId}`,
        titre: b.titre,
        genre: 'bloc',
        debut: b.debut,
        fin: b.fin,
      })),
    ]
      .map((i) => ({ ...i, de: borne(i.debut), a: borne(i.fin) }))
      .filter((i) => i.a > DEBUT && i.de < FIN);
    const places = placer(items.map((i) => ({ cle: i.cle, debut: i.de, fin: i.a })));
    return items.map((i) => {
      const p = places.get(i.cle)!;
      const de = Math.max(i.de, DEBUT);
      return (
        <div
          key={i.cle}
          className={`gr-element ${i.genre}`}
          style={{
            top: (de - DEBUT) * PX,
            height: Math.max(16, (Math.min(i.a, FIN) - de) * PX - 1),
            left: `${(p.colonne / p.colonnes) * 100}%`,
            width: `${100 / p.colonnes}%`,
          }}
          title={`${heure(i.de)} – ${heure(i.a)} · ${i.genre === 'bloc' ? 'Bloc · ' : ''}${i.titre}`}
        >
          {i.genre === 'rdv' ? `${heure(i.de)} ` : ''}
          {i.titre}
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
          <div key={j} className="gr-journee" {...zone(j, gestes)}>
            {journee(j).map((r) => (
              <span key={r.id} className="badge">
                {r.titre}
              </span>
            ))}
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
          <div
            key={j}
            className="gr-colonne"
            style={{ height: (FIN - DEBUT) * PX }}
            {...zone(j, gestes)}
          >
            {colonne(j)}
          </div>
        ))}
      </div>
    </section>
  );
}
