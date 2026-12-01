import { useState } from 'react';
import type { Profil, SuiviVue } from '../../../../src/crm/suivis.js';
import { SOUS_ETAPES } from '../../../../src/crm/radar.js';
import { api, useDonnees } from '../../api.js';
import { Priorite } from './Priorite.js';

const PRIORITES = [
  ['haute', 'Haute'],
  ['moyenne', 'Moyenne'],
  ['basse', 'Basse'],
] as const;

// Priority, Radar sub-stage, who brought it and who manages it. Written to the application
// alone, never to HubSpot.
export function Suivi({
  type,
  id,
  suivi,
  relire,
}: {
  type: 'entreprise' | 'contact' | 'affaire';
  id: string;
  suivi: SuiviVue;
  relire(): void;
}) {
  const profils = useDonnees<Profil[]>('/api/profils').donnees ?? [];
  const [erreur, setErreur] = useState<string | null>(null);
  const regler = async (corps: Record<string, string | null>) => {
    setErreur(null);
    try {
      await api(`/api/suivis/${type}/${id}`, { method: 'PUT', body: corps });
      relire();
    } catch (e) {
      setErreur((e as Error).message);
    }
  };
  const personne = (nom: string, cle: 'apporteur' | 'gestionnaire') => {
    const actuel = suivi[cle];
    const choix = profils.filter((p) => p.actif || p.id === actuel?.id);
    return (
      <div className="champ">
        <label className="champ">
          {nom}
          <select
            value={actuel?.id ?? ''}
            onChange={(e) => void regler({ [`${cle}Id`]: e.target.value || null })}
          >
            <option value="">Non attribué</option>
            {actuel && !choix.some((p) => p.id === actuel.id) && (
              <option value={actuel.id}>{actuel.nom}</option>
            )}
            {choix.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nom}
              </option>
            ))}
          </select>
        </label>
        {cle === 'apporteur' && suivi.apporteurHerite && (
          <span className="sous">hérité du contact ou de l’entreprise</span>
        )}
      </div>
    );
  };
  return (
    <section className="carte page" aria-label="Suivi">
      <div className="entete">
        <h3>Suivi</h3>
        <Priorite valeur={suivi.priorite} />
      </div>
      <div className="trois">
        <label className="champ">
          Priorité
          <select
            value={suivi.priorite ?? ''}
            onChange={(e) => void regler({ priorite: e.target.value || null })}
          >
            <option value="">Aucune</option>
            {PRIORITES.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
        {suivi.auRadar && (
          <label className="champ">
            Étape du Radar
            <select
              value={suivi.etapeRadar ?? 'a_enrichir'}
              onChange={(e) => void regler({ etapeRadar: e.target.value })}
            >
              {SOUS_ETAPES.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.label}
                </option>
              ))}
            </select>
          </label>
        )}
        {personne('Apporteur', 'apporteur')}
        {personne('Gestionnaire', 'gestionnaire')}
      </div>
      {erreur && (
        <p className="bandeau erreur" role="alert">
          {erreur}
        </p>
      )}
    </section>
  );
}
