import type { Journee } from '../../../../src/crm/journee.js';
import { couleur, heure } from './temps.js';

const minutes = (v: string | Date) => {
  const [h, m] = heure(v).split(':').map(Number) as [number, number];
  return h * 60 + m;
};

export function Frise({ j, maintenant }: { j: Journee; maintenant: Date }) {
  const bornes = j.elements.flatMap((e) => [minutes(e.debut), minutes(e.fin)]);
  const debut = Math.floor(Math.min(8 * 60 + 30, ...bornes) / 60) * 60;
  const fin = Math.ceil(Math.max(18 * 60 + 30, ...bornes) / 60) * 60;
  const place = (m: number) => `${((m - debut) / (fin - debut)) * 100}%`;
  const heures = Array.from({ length: (fin - debut) / 60 + 1 }, (_, i) => debut + i * 60);
  return (
    <section className="carte sec-frise" aria-label="Ma journée">
      <div className="surtitre">Ma journée</div>
      <div className="sec-piste">
        {heures.map((h) => (
          <span key={h} className="sec-graduation" style={{ top: place(h) }}>
            {h / 60} h
          </span>
        ))}
        {j.elements.map((e, i) => (
          <div
            key={`${e.genre}-${e.id ?? i}`}
            className={`sec-bloc ${e.genre}${Date.parse(e.fin) <= maintenant.getTime() ? ' passe' : ''}`}
            style={{
              top: place(minutes(e.debut)),
              height: `calc(${((minutes(e.fin) - minutes(e.debut)) / (fin - debut)) * 100}% - 1px)`,
              ...(e.genre === 'bloc' ? { borderLeftColor: couleur(e.domaine) } : {}),
            }}
            title={`${heure(e.debut)} – ${heure(e.fin)} · ${e.titre}`}
          >
            {e.titre}
          </div>
        ))}
        <div className="sec-maintenant" style={{ top: place(minutes(maintenant)) }} />
      </div>
    </section>
  );
}
