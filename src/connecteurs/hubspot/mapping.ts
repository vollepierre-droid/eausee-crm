import type { activites, contacts, entreprises, opportunites, taches } from '../../db/schema.js';
import type { HsObject } from './client.js';

const AJOUTES = ['eausee_domaine', 'eausee_rythme_contact', 'eausee_prochaine_action'];

export const PROPRIETES = {
  companies: [
    'name',
    'industry',
    'city',
    'numberofemployees',
    'domain',
    'description',
    'createdate',
    ...AJOUTES,
  ],
  contacts: [
    'firstname',
    'lastname',
    'jobtitle',
    'email',
    'hs_additional_emails',
    'phone',
    'hs_buying_role',
    'hs_legal_basis',
    'createdate',
    ...AJOUTES,
  ],
  deals: [
    'dealname',
    'dealstage',
    'pipeline',
    'amount',
    'closedate',
    'hubspot_owner_id',
    'closed_lost_reason',
    'hs_next_step',
    'notes_last_updated',
    'hs_is_closed',
    'hs_is_closed_won',
  ],
  tasks: [
    'hs_task_subject',
    'hs_task_body',
    'hs_task_type',
    'hs_task_priority',
    'hs_timestamp',
    'hs_task_status',
    'hs_task_completion_date',
    'hubspot_owner_id',
  ],
  notes: ['hs_note_body', 'hs_timestamp'],
  calls: ['hs_call_title', 'hs_call_body', 'hs_timestamp'],
  meetings: ['hs_meeting_title', 'hs_meeting_start_time', 'hs_timestamp'],
  // Mail bodies are never copied: the subject is enough for the history.
  emails: ['hs_email_subject', 'hs_timestamp'],
};

export type Etape = {
  id: string;
  label: string;
  ordre: number;
  clos: boolean;
  gagne: boolean;
  probabilite: number;
};
export type HsPipeline = {
  id?: string;
  stages: {
    id: string;
    label: string;
    displayOrder: number;
    metadata?: { isClosed?: string; probability?: string };
  }[];
};
export type TypeFiche = 'entreprise' | 'contact' | 'affaire' | 'tache';
export type TypeHistorique = 'notes' | 'calls' | 'meetings' | 'emails';

type Valeurs<T> = Partial<T> & { sourceId: string };

const texte = (v: string | null | undefined) => (v?.trim() ? v.trim() : null);
const nombre = (v: string | null | undefined) => {
  const n = texte(v) === null ? NaN : Number(v);
  return Number.isFinite(n) ? n : null;
};
const entierPositif = (v: string | null | undefined) => {
  const n = nombre(v);
  return n !== null && Number.isInteger(n) && n > 0 ? n : null;
};
const instant = (v: string | null | undefined) => {
  const t = texte(v);
  if (t === null) return null;
  const d = new Date(/^\d+$/.test(t) ? Number(t) : t);
  return Number.isNaN(d.getTime()) ? null : d;
};
function sansBalises(v: string | null | undefined): string | null {
  if (v == null) return null;
  const net = v
    .replace(/<br\s*\/?>|<\/(p|div|li)>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\n{2,}/g, '\n');
  return texte(net);
}

// Only the keys present in the answer are written: an absent property leaves the local value.
function lire(o: HsObject) {
  const valeurs: Record<string, unknown> = {};
  return {
    valeurs,
    champ(
      cle: string,
      propriete: string,
      convertir: (v: string | null | undefined) => unknown = texte,
    ) {
      if (Object.hasOwn(o.properties, propriete)) valeurs[cle] = convertir(o.properties[propriete]);
    },
  };
}

const nomComplet = (o: HsObject) =>
  [texte(o.properties.firstname), texte(o.properties.lastname)].filter(Boolean).join(' ');

export function nomDeRepli(type: TypeFiche, o: HsObject): string {
  const p = o.properties;
  const candidat =
    type === 'contact'
      ? nomComplet(o) || texte(p.email)
      : type === 'entreprise'
        ? texte(p.domain)
        : null;
  return candidat || `Sans nom (${o.id})`;
}

const relation = (champ: ReturnType<typeof lire>['champ']) => {
  champ('creeSourceLe', 'createdate', instant);
  champ('domaineRelation', 'eausee_domaine');
  champ('rythmeContactJours', 'eausee_rythme_contact', entierPositif);
  champ('prochaineAction', 'eausee_prochaine_action');
};

export function mapEntreprise(o: HsObject): Valeurs<typeof entreprises.$inferInsert> {
  const { valeurs, champ } = lire(o);
  champ('nom', 'name', (v) => texte(v) ?? nomDeRepli('entreprise', o));
  champ('secteur', 'industry');
  champ('ville', 'city');
  champ('taille', 'numberofemployees', entierPositif);
  champ('domaine', 'domain');
  champ('contexte', 'description', sansBalises);
  relation(champ);
  return { ...valeurs, sourceId: o.id };
}

export function mapContact(
  o: HsObject,
): Valeurs<typeof contacts.$inferInsert> & { adresses?: string[] } {
  const { valeurs, champ } = lire(o);
  if ('firstname' in o.properties || 'lastname' in o.properties) {
    valeurs.nom = nomDeRepli('contact', o);
  }
  champ('fonction', 'jobtitle');
  champ('email', 'email');
  champ('telephone', 'phone');
  champ('role', 'hs_buying_role');
  champ('baseLegale', 'hs_legal_basis');
  relation(champ);
  if ('email' in o.properties || 'hs_additional_emails' in o.properties) {
    const autres = (o.properties.hs_additional_emails ?? '').split(';');
    valeurs.adresses = [
      ...new Set([o.properties.email, ...autres].map(texte).filter((a): a is string => a !== null)),
    ];
  }
  return { ...valeurs, sourceId: o.id };
}

export function mapAffaire(
  o: HsObject,
  etapes: Etape[],
): Valeurs<typeof opportunites.$inferInsert> {
  const { valeurs, champ } = lire(o);
  champ('titre', 'dealname', (v) => texte(v) ?? nomDeRepli('affaire', o));
  champ('etape', 'dealstage', (v) => texte(v) ?? 'inconnue');
  champ('montant', 'amount', (v) => {
    const n = nombre(v);
    return n === null ? null : Math.round(n);
  });
  champ('echeance', 'closedate', (v) => instant(v)?.toISOString().slice(0, 10) ?? null);
  champ('proprietaire', 'hubspot_owner_id');
  champ('motif', 'closed_lost_reason');
  champ('prochaineEtape', 'hs_next_step');
  champ('derniereActivite', 'notes_last_updated', instant);
  const p = o.properties;
  if ('hs_is_closed' in p || 'hs_is_closed_won' in p) {
    valeurs.clos =
      p.hs_is_closed_won === 'true' ? 'gagne' : p.hs_is_closed === 'true' ? 'perdu' : null;
  }
  const dates: Record<string, string> = {};
  for (const e of etapes) {
    const d = instant(p[`hs_v2_date_entered_${e.id}`] ?? p[`hs_date_entered_${e.id}`]);
    if (d) dates[e.id] = d.toISOString();
  }
  if (Object.keys(dates).length) valeurs.etapesDates = dates;
  return { ...valeurs, sourceId: o.id };
}

const TYPES = { CALL: 'appel', EMAIL: 'email', TODO: 'tache' } as const;
const PRIORITES = { HIGH: 'haute', MEDIUM: 'moyenne', LOW: 'basse' } as const;

export function mapTache(o: HsObject): Valeurs<typeof taches.$inferInsert> {
  const { valeurs, champ } = lire(o);
  champ('titre', 'hs_task_subject', (v) => texte(v) ?? nomDeRepli('tache', o));
  champ('notes', 'hs_task_body', sansBalises);
  champ('echeance', 'hs_timestamp', instant);
  champ('proprietaire', 'hubspot_owner_id', texte);
  champ('priorite', 'hs_task_priority', (v) => PRIORITES[v as keyof typeof PRIORITES] ?? null);
  const p = o.properties;
  if ('hs_task_type' in p) {
    const type = TYPES[p.hs_task_type as keyof typeof TYPES] ?? 'tache';
    valeurs.type = type;
    valeurs.canal = type;
  }
  if ('hs_task_status' in p) {
    valeurs.faitAt =
      p.hs_task_status === 'COMPLETED'
        ? (instant(p.hs_task_completion_date) ?? instant(p.hs_timestamp) ?? new Date(0))
        : null;
  }
  return { ...valeurs, sourceId: o.id };
}

const HISTORIQUE = {
  notes: { type: 'note', titre: null, corps: 'hs_note_body', date: 'hs_timestamp' },
  calls: { type: 'appel', titre: 'hs_call_title', corps: 'hs_call_body', date: 'hs_timestamp' },
  meetings: {
    type: 'reunion',
    titre: 'hs_meeting_title',
    corps: null,
    date: 'hs_meeting_start_time',
  },
  emails: { type: 'email', titre: 'hs_email_subject', corps: null, date: 'hs_timestamp' },
} as const;

export function mapActivite(
  genre: TypeHistorique,
  o: HsObject,
): Valeurs<typeof activites.$inferInsert> {
  const regle = HISTORIQUE[genre];
  const p = o.properties;
  const at = instant(p[regle.date]) ?? instant(p.hs_timestamp);
  return {
    sourceId: `${genre}:${o.id}`,
    type: regle.type,
    titre: regle.titre ? texte(p[regle.titre]) : null,
    resume: regle.corps ? sansBalises(p[regle.corps]) : null,
    ...(at ? { at } : {}),
  };
}

export function mapEtapes(pipeline: HsPipeline): Etape[] {
  return pipeline.stages
    .map((s) => {
      const clos = s.metadata?.isClosed === 'true';
      const probabilite = Math.round(Number(s.metadata?.probability ?? 0) * 100) || 0;
      return {
        id: s.id,
        label: s.label,
        ordre: s.displayOrder,
        clos,
        gagne: clos && probabilite === 100,
        probabilite,
      };
    })
    .sort((a, b) => a.ordre - b.ordre);
}
