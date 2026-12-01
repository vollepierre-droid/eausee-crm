import { afterEach, describe, expect, it } from 'vitest';
import { fermer, le, monter } from '../../test/montage-relances.js';

afterEach(fermer);

describe('lecture de la file', () => {
  it('renvoie les textes remplis pour chaque action', async () => {
    const m = await monter();
    const e = await m.organisation('Cave Fictive');
    const c = await m.contact('M. MAQUETTE Lou', { entrepriseId: e.id, email: 'lou@example.com' });
    await m.activite(le('2026-11-03'), { contactId: c.id });
    await m.tache('Rappeler', { contactId: c.id, canal: 'email', echeance: le('2026-12-01') });
    const { statut, corps } = await m.get('/api/relances');
    expect(statut).toBe(200);
    expect(corps).toMatchObject({ reportsJours: [1, 3, 7], dernierLot: null });
    const [a] = corps.actions;
    expect(a.mail.corps).toContain('Bonjour Lou,');
    expect(a.mail.corps).toContain('notre échange du 3 novembre');
    expect(a.appel.ouverture).toContain('Bonjour Lou,');
    expect(a.suites.email[0].titre).toBe('Relancer M. MAQUETTE Lou · Cave Fictive');
  });

  it('applique le propriétaire configuré', async () => {
    const m = await monter({ env: { HUBSPOT_PROPRIETAIRE_ID: '1' } });
    await m.tache('Autre', { echeance: le('2026-12-01'), proprietaire: '2' });
    expect((await m.get('/api/relances')).corps.actions).toEqual([]);
  });
});
