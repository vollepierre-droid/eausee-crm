import { useState } from 'react';
import type { EtatSource } from '../../../src/api/routes.js';
import type { Verrous } from '../../../src/crm/verrou.js';
import { api } from '../api.js';
import { dateHeure } from '../format.js';

export type EtatApp = { sources: EtatSource[]; ecritures: Verrous; domaines: string[] };

function consigne(message: string | null): string {
  if (message?.includes(' 401')) return 'Vérifiez HUBSPOT_ACCESS_TOKEN dans .env, puis relancez.';
  if (message?.includes(' 403'))
    return 'Ajoutez les droits manquants à l’application privée HubSpot.';
  if (message?.includes('injoignable')) return 'Vérifiez la connexion Internet.';
  return 'La lecture reprendra au prochain passage.';
}

function Bandeau({ s }: { s: EtatSource }) {
  const succes = s.dernierSucces
    ? `Dernière lecture réussie le ${dateHeure(s.dernierSucces)}.`
    : 'Aucune lecture réussie.';
  if (!s.connecte) return <p className="bandeau">{s.message}</p>;
  if (s.etat === 'erreur') {
    return (
      <p className="bandeau erreur" role="alert">
        <strong>HubSpot en erreur.</strong> {s.message} {succes} {consigne(s.message)}
      </p>
    );
  }
  if (s.etat === 'jamais')
    return <p className="bandeau">Première lecture de HubSpot en attente.</p>;
  return (
    <p className="bandeau discret">
      HubSpot à jour. {succes} {s.message}
    </p>
  );
}

export function Etat({ etat, relire }: { etat: EtatApp; relire(): void }) {
  const [erreur, setErreur] = useState<string | null>(null);
  const { serveur, reglage, reelles } = etat.ecritures;
  const regler = (actif: boolean) =>
    api('/api/reglages/ecritures', { method: 'PUT', body: { actif } }).then(
      () => {
        setErreur(null);
        relire();
      },
      (e: Error) => setErreur(e.message),
    );
  return (
    <div className="etat">
      {etat.sources.map((s) => (
        <Bandeau key={s.source} s={s} />
      ))}
      <label className="verrou">
        <input
          type="checkbox"
          checked={reglage}
          disabled={!serveur}
          onChange={(e) => void regler(e.target.checked)}
        />
        Écritures dans HubSpot
        <span>{!serveur ? 'fermées par le serveur' : reelles ? 'réelles' : 'simulées'}</span>
      </label>
      {erreur && <p role="alert">{erreur}</p>}
    </div>
  );
}
