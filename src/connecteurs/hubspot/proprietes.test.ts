import { describe, expect, it } from 'vitest';
import { fauxHubspot } from '../../../test/faux-hubspot.js';
import { createHubspotClient } from './client.js';
import { preparerProprietes } from './proprietes.js';

const BASE = 'Base de test';
const monter = () => {
  const faux = fauxHubspot({
    proprietes: {
      contacts: {
        hs_legal_basis: { name: 'hs_legal_basis', options: [{ value: BASE, label: BASE }] },
      },
    },
  });
  const client = createHubspotClient('change-me', { fetch: faux.fetch, sleep: async () => {} });
  const preparer = (reel: boolean, baseLegale: string | null = BASE) =>
    preparerProprietes(client, { domaines: ['Commercial', 'R&D'], baseLegale, reel });
  return { faux, preparer };
};
const posts = (faux: ReturnType<typeof fauxHubspot>) =>
  faux.appels.filter((a) => a.method !== 'GET');

describe('préparation des champs HubSpot', () => {
  it('à blanc : liste les six champs sans écrire', async () => {
    const { faux, preparer } = monter();
    const r = await preparer(false);
    expect(r.aCreer).toHaveLength(6);
    expect(r.creees).toEqual([]);
    expect(posts(faux)).toEqual([]);
  });

  it('crée les six champs avec leurs types', async () => {
    const { faux, preparer } = monter();
    const r = await preparer(true);
    expect(r.creees).toHaveLength(6);
    expect(posts(faux)).toHaveLength(6);
    expect(faux.proprietes.companies!.eausee_domaine).toMatchObject({
      label: 'Domaine',
      type: 'enumeration',
      fieldType: 'select',
      groupName: 'companyinformation',
      options: [
        { label: 'Commercial', value: 'Commercial', displayOrder: 0 },
        { label: 'R&D', value: 'R&D', displayOrder: 1 },
      ],
    });
    expect(faux.proprietes.contacts!.eausee_rythme_contact).toMatchObject({
      label: 'Rythme de contact (jours)',
      type: 'number',
      groupName: 'contactinformation',
    });
  });

  it('ne crée rien la seconde fois', async () => {
    const { preparer } = monter();
    await preparer(true);
    const r = await preparer(true);
    expect(r).toMatchObject({ aCreer: [], creees: [] });
    expect(r.presentes).toHaveLength(6);
  });

  it('refuse une base légale inconnue en citant les options', async () => {
    const { faux, preparer } = monter();
    await expect(preparer(true, 'Autre')).rejects.toThrow(BASE);
    expect(posts(faux)).toEqual([]);
  });
});
