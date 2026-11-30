import { HubspotError, type HubspotClient } from './client.js';

type Definition = {
  name: string;
  label: string;
  type: 'enumeration' | 'number' | 'string';
  fieldType: 'select' | 'number' | 'text';
  options?: { label: string; value: string; displayOrder: number }[];
};

const GROUPES = { companies: 'companyinformation', contacts: 'contactinformation' } as const;

const definitions = (domaines: string[]): Definition[] => [
  {
    name: 'eausee_domaine',
    label: 'Domaine',
    type: 'enumeration',
    fieldType: 'select',
    options: domaines.map((d, i) => ({ label: d, value: d, displayOrder: i })),
  },
  {
    name: 'eausee_rythme_contact',
    label: 'Rythme de contact (jours)',
    type: 'number',
    fieldType: 'number',
  },
  { name: 'eausee_prochaine_action', label: 'Prochaine action', type: 'string', fieldType: 'text' },
];

async function lire<T>(client: HubspotClient, chemin: string): Promise<T | null> {
  try {
    return await client.request<T>('GET', chemin);
  } catch (error) {
    if (error instanceof HubspotError && error.status === 404) return null;
    throw error;
  }
}

// Creates the three added fields once; an existing property is never modified.
export async function preparerProprietes(
  client: HubspotClient,
  opts: { domaines: string[]; baseLegale: string | null; reel: boolean },
): Promise<{ aCreer: string[]; creees: string[]; presentes: string[] }> {
  if (opts.baseLegale) {
    const base = await lire<{ options?: { value: string; label: string }[] }>(
      client,
      '/crm/v3/properties/contacts/hs_legal_basis',
    );
    const options = base?.options ?? [];
    if (!options.some((o) => o.value === opts.baseLegale)) {
      const liste = options.map((o) => `« ${o.value} »`).join(', ') || 'aucune';
      throw new Error(`Base légale inconnue de HubSpot. Valeurs possibles : ${liste}`);
    }
  }
  const resultat = { aCreer: [] as string[], creees: [] as string[], presentes: [] as string[] };
  for (const [objet, groupName] of Object.entries(GROUPES)) {
    for (const definition of definitions(opts.domaines)) {
      const nom = `${objet}.${definition.name}`;
      if (await lire(client, `/crm/v3/properties/${objet}/${definition.name}`)) {
        resultat.presentes.push(nom);
        continue;
      }
      resultat.aCreer.push(nom);
      if (!opts.reel) continue;
      await client.request('POST', `/crm/v3/properties/${objet}`, { ...definition, groupName });
      resultat.creees.push(nom);
    }
  }
  return resultat;
}
