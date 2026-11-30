# Lot 1 « Socle et CRM » — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** une application locale qui copie HubSpot, affiche Organisations, Clients, fiches et Pipeline, et écrit une modification dans HubSpot sous double verrou.

**Architecture:** un serveur Fastify sur PostgreSQL, une interface React servie par ce serveur, un connecteur HubSpot (lecture complète périodique, écriture immédiate). Les règles métier sont des fonctions pures. Tout est réécrit : aucun fichier copié d'un autre dépôt.

**Tech Stack:** Node 24, TypeScript `~6.0.3`, Fastify `^5.12.5`, `@fastify/static ^10.1.5`, drizzle-orm `^0.45.4`, pg `^8.23.1`, zod `^4.6.5`, React `^19.3.0`, Vite `^8.3.4`, Vitest `^5.0.3`, `@testcontainers/postgresql ^12.2.0`, Testing Library, ESLint `^10.12.0`, Prettier `^3.9.9`, tsx.

**Spec:** `docs/superpowers/specs/2026-11-30-crm-eausee-design.md`

## Global Constraints

- Dépôt **public** : `CLAUDE.md` et `docs/REGLES-CONFIDENTIALITE.md` s'appliquent. Données de test : `@example.com`, `06 39 98 xx xx`, noms fictifs. Montants de test : `1000`, `2000`.
- Jamais `--no-verify`. Tout ajout à `.confidentiality-allowlist` est justifié dans la PR.
- Aucun fichier `*.sql` : migrations en TypeScript.
- Aucun envoi de mail ni d'invitation. Le lot 1 n'appelle aucune API Google.
- HubSpot est la source de vérité ; la synchro n'efface jamais une fiche.
- Écriture réelle seulement si `REAL_WRITES=on` **et** réglage `ecritures_reelles` vrai ; sinon simulation annoncée.
- Écoute sur `127.0.0.1` ; requêtes d'une autre origine refusées.
- Fuseau `Europe/Paris` partout. Interface en français.
- Thème clair : Marine `#0A2A4F`, Vert `#089C83` (texte `#077A67`), Bleu `#0E91D8` (liens `#0B6EA8`), Écume `#F4F8FA`, Brume `#DCE8EE`, Ardoise `#4A5F70`, erreur `#C8333A` ; Nunito (titres, boutons), Nunito Sans (texte), JetBrains Mono ; cartes blanches à filet Brume, rayon 20 ; boutons en pilule ; sans emoji.
- Variables : `DATABASE_URL`, `HOST` (défaut `127.0.0.1`), `APP_PORT` (4600), `REAL_WRITES` (`off`), `HUBSPOT_ACCESS_TOKEN` (vide), `HUBSPOT_PIPELINE_ID` (`default`), `HUBSPOT_BASE_LEGALE`, `SYNC_INTERVAL_SECONDS` (300), `DOMAINES` (`Commercial,Financement,R&D,Communication,Administratif,Personnel`).
- Chaque tâche finit par `npm run verify` vert, puis un commit sur la branche `feat/lot-1-socle-crm`, message technique.

## Review Focus

1. Fiche HubSpot sans nom (société sans `name`, contact sans prénom ni nom) : affichée avec un nom de repli, la synchro continue (tâches 4 et 5).
2. HubSpot échoue au milieu d'une lecture (429 répété, 500 en page 2) : données précédentes intactes, source « en erreur » avec l'heure du dernier succès (tâche 5).
3. Écriture verrous fermés : aucun appel, copie locale inchangée, l'écran dit « simulation » (tâches 6 et 11).
4. Champ vidé dans HubSpot : vidé localement ; champ absent de la réponse : inchangé (tâches 4 et 5).
5. Organisation avec rythme mais sans aucune activité, ou activité à cheval sur minuit à Paris : le refroidissement se compte depuis la création, en jours calendaires parisiens (tâche 8).

## Écarts avec la maquette (décisions de ce plan)

- Clients : pas de colonne « Unités » (absente du modèle) ; elle est remplacée par le nombre d'affaires gagnées.
- Fiche : « Contexte » vient d'un champ ajouté `entreprises.contexte`, copié de la description HubSpot. Les engagements arrivent au lot 3.
- « Secrétaire de direction » et « Agenda » affichent « Bientôt ». Les tables des rendez-vous arrivent au lot 2.

## Structure

```
src/config.ts · app.ts · server.ts · origin-guard.ts · admin.ts
src/db/{index,schema,migrate}.ts · src/db/migrations/{index,0001_socle}.ts
src/connecteurs/hubspot/{client,mapping,sync,planificateur,write,proprietes}.ts
src/crm/{regles,lectures,verrou}.ts
src/api/routes.ts
test/{postgres,faux-hubspot}.ts
web/src/{main,App}.tsx · api.ts · theme.css · shell/ · pages/
```

---

### Task 1: Socle du projet

**Files:**
- Create: `package.json`, `package-lock.json`, `tsconfig.json`, `tsconfig.build.json`, `eslint.config.js`, `.prettierrc.json`, `.prettierignore`, `vitest.config.ts`, `.nvmrc`, `src/{config,app,server,origin-guard}.ts`, `.github/workflows/verify.yml`
- Modify: `.env.example` (retirer les variables `SMTP_*` et `MAIL_FROM`, ajouter celles des contraintes), `README.md`
- Test: `src/config.test.ts`, `src/app.test.ts`

**Interfaces — Produces:**
- `type Config = { databaseUrl: string; host: string; port: number; realWrites: boolean; hubspot: { token: string | null; pipelineId: string; baseLegale: string | null }; syncIntervalSec: number; domaines: string[] }`
- `loadConfig(env: Record<string, string | undefined>): Config`
- `type AppDeps = { config: Config }` (les tâches suivantes ajoutent `db: Db`, `hubspot: HubspotClient | null`, `synchro: Planificateur | null`)
- `buildApp(deps: AppDeps): FastifyInstance` ; `registerOriginGuard(app: FastifyInstance): void`
- Scripts npm : `dev`, `build`, `start`, `test`, `lint`, `typecheck`, `format:check`, `verify` (les cinq précédents), `admin`

- [ ] **Step 1:** `./scripts/setup-dev.sh` puis `git checkout -b feat/lot-1-socle-crm` ; committer les documents de `docs/superpowers/`.
- [ ] **Step 2:** créer la configuration du projet (TypeScript strict avec `noUncheckedIndexedAccess`, modules `nodenext`, Vitest avec délais de 60 s), puis les tests :

```ts
it('applique les valeurs par défaut', () => {
  const c = loadConfig({ DATABASE_URL: 'postgresql://localhost/test' });
  expect(c).toMatchObject({ host: '127.0.0.1', port: 4600, realWrites: false, syncIntervalSec: 300 });
  expect(c.hubspot.token).toBeNull();
  expect(c.domaines).toHaveLength(6);
});
it.each(['', 'true', '1', 'ON '])('REAL_WRITES=%j reste fermé', (v) => /* realWrites false */);
it('nomme la variable manquante', () => expect(() => loadConfig({})).toThrow('DATABASE_URL'));
// app.test.ts
it('GET /health répond 200 sur localhost');
it('refuse un Host étranger (403)');
it('refuse un POST avec Origin étrangère ou sec-fetch-site cross-site (403)');
```

- [ ] **Step 3:** `npm test` — attendu : échec (modules absents).
- [ ] **Step 4:** implémenter les quatre fichiers `src/`.
- [ ] **Step 5:** `verify.yml` : sur `push` vers `main` et sur PR, Node 24, `npm ci`, `npm run verify`.
- [ ] **Step 6:** `git add -A && python3 scripts/check_confidentiality.py`. Si le fichier de verrouillage npm est signalé (métadonnées publiques de paquets ressemblant à des e-mails), ajouter à la liste d'exceptions un motif **limité aux chaînes signalées** et le justifier dans la PR.
- [ ] **Step 7:** `npm run verify` vert ; commit `socle: application, configuration et garde d'origine`.

### Task 2: Base de données

**Files:** Create: `src/db/{index,schema,migrate}.ts`, `src/db/migrations/{index,0001_socle}.ts`, `test/postgres.ts` · Modify: `src/server.ts` (migrer au démarrage), `vitest.config.ts` · Test: `src/db/db.test.ts`

**Interfaces — Produces:**
- `type Migration = { id: string; sql: string }` ; `migrations: Migration[]`
- `migrate(pool: pg.Pool, liste?: Migration[]): Promise<string[]>` (identifiants appliqués, une transaction par migration, journal `migrations_appliquees`)
- `createDb(url: string): { db: Db; pool: pg.Pool; close(): Promise<void> }`
- `createTestDb()` : même forme, base neuve et migrée dans un PostgreSQL jetable
- Tables Drizzle exportées de `schema.ts` en `camelCase`

**Schéma** (colonnes communes `id uuid`, `source text` défaut `'natif'`, `source_id text`, `created_at`, `updated_at` ; unique (`source`,`source_id`)) :

| Table | Colonnes propres |
|---|---|
| `entreprises` | nom*, secteur, ville, taille int, domaine, siren, contexte, domaine_relation, rythme_contact_jours int, prochaine_action, cree_source_le |
| `contacts` | entreprise_id, nom*, fonction, email, telephone, role, domaine_relation, rythme_contact_jours, prochaine_action, base_legale, cree_source_le |
| `contact_emails` | contact_id*, email*, principal bool |
| `opportunites` | entreprise_id, contact_id, titre*, etape*, montant int, echeance date, clos (`gagne`,`perdu`), motif, proprietaire, origine, prochaine_etape, derniere_activite, etapes_dates jsonb `{}` |
| `taches` | opportunite_id, contact_id, entreprise_id, titre*, canal (`email`,`appel`,`tache`), type défaut `tache`, echeance, echeance_choisie, avec_heure, duree_minutes, occupe, prepare, notes, fait_at, priorite (`haute`,`moyenne`,`basse`) |
| `activites` | type*, contact_id, entreprise_id, opportunite_id, titre, at*, resume |
| `affaire_contacts`, `affaire_entreprises`, `contact_entreprises` | les deux identifiants*, principal bool ; unique sur la paire |

Sans colonnes communes : `etapes(id text, label, ordre, clos, gagne, probabilite)`, `suppressions(id, objet, fiche_id, supprimee_le)`, `reglages(cle text, valeur jsonb)`, `etats_sources(source text, derniere_tentative, dernier_succes, erreur)`.

**Déclencheurs :** (a) `updated_at = now()` seulement si la ligne change réellement ; (b) toute suppression dans les cinq tables partagées ajoute une ligne à `suppressions` (`objet` : `entreprise`, `contact`, `affaire`, `tache`, `activite`) ; (c) ajouter ou retirer une liaison ou une adresse touche `updated_at` de la fiche propriétaire.

- [ ] **Step 1:** tests
  - `rejoue sans effet` : second `migrate` renvoie `[]`.
  - `le schéma Drizzle correspond aux colonnes réelles` : mêmes noms par table, d'après `information_schema.columns`.
  - `une mise à jour identique ne change pas updated_at` ; `une mise à jour réelle l'avance`.
  - `une suppression est tracée` : `suppressions` contient `{ objet: 'contact', fiche_id }`.
  - `une liaison ajoutée touche le contact`.
  - `refuse un doublon source/source_id`.
- [ ] **Step 2:** `npm test -- src/db` — attendu : échec.
- [ ] **Step 3:** implémenter.
- [ ] **Step 4:** `npm run verify` vert ; commit `base: schéma du socle et migrations`.

### Task 3: Client HubSpot et faux serveur

**Files:** Create: `src/connecteurs/hubspot/client.ts`, `test/faux-hubspot.ts` · Test: `src/connecteurs/hubspot/client.test.ts`

**Interfaces — Produces:**
- `type HsObject = { id: string; properties: Record<string, string | null | undefined>; associations?: Record<string, { results: { id: string; type: string }[] }> }`
- `class HubspotError extends Error { status: number }`
- `type HubspotClient = { request<T>(method: string, path: string, body?: unknown): Promise<T>; list(type: string, proprietes: string[], associations?: string[]): Promise<HsObject[]> }`
- `createHubspotClient(token: string, opts?: { fetch?: typeof fetch; sleep?: (ms: number) => Promise<void>; baseUrl?: string; retries?: number }): HubspotClient` (défauts `https://api.hubapi.com`, 4 reprises)
- `fauxHubspot(donnees?): { fetch: typeof fetch; appels: { method: string; path: string; body: unknown }[]; objets(type: string): HsObject[]; echouer(prefixe: string, statut: number, fois?: number): void }`

- [ ] **Step 1:** tests
  - jeton envoyé en `Authorization: Bearer` ;
  - `list` suit `paging.next.after` (pages de 100) : 250 objets → 3 appels, 250 résultats ;
  - 429 avec `Retry-After: 1` repris, `sleep` appelé avec `1000` ;
  - 500 repris avec attente croissante, puis `HubspotError` statut 500 ;
  - 401 sans reprise ; le message ne contient pas le jeton ;
  - panne réseau → statut `0`, message commençant par `HubSpot injoignable`.
- [ ] **Step 2:** voir échouer. **Step 3:** implémenter sur `GET /crm/v3/objects/{type}`. **Step 4:** `npm run verify` ; commit `hubspot: client et faux serveur de test`.

### Task 4: Correspondance des champs

**Files:** Create: `src/connecteurs/hubspot/mapping.ts` · Test: `mapping.test.ts`

**Interfaces — Produces:**
- `PROPRIETES: Record<'companies'|'contacts'|'deals'|'tasks'|'notes'|'calls'|'meetings'|'emails', string[]>`
- `mapEntreprise(o)`, `mapContact(o)`, `mapAffaire(o, etapes)`, `mapTache(o)`, `mapActivite(type, o)` : objet partiel aux noms de colonnes Drizzle, avec `sourceId`
- `type Etape = { id: string; label: string; ordre: number; clos: boolean; gagne: boolean; probabilite: number }` ; `mapEtapes(pipeline): Etape[]`
- `nomDeRepli(type: 'entreprise'|'contact'|'affaire'|'tache', o: HsObject): string`

**Correspondances :**
- Société : `name`, `industry`, `city`, `numberofemployees`, `domain`, `description`→contexte, `createdate`, `eausee_domaine`, `eausee_rythme_contact`, `eausee_prochaine_action`.
- Contact : `firstname`+`lastname`, `jobtitle`, `email`, `hs_additional_emails` (séparées par `;`), `phone`, `hs_buying_role`→role, `hs_legal_basis`, `createdate`, les trois champs ajoutés.
- Affaire : `dealname`, `dealstage`, `pipeline`, `amount`, `closedate`, `hubspot_owner_id`, `closed_lost_reason`, `hs_next_step`, `notes_last_updated`, `hs_is_closed`, `hs_is_closed_won`, dates d'entrée d'étape (`hs_v2_date_entered_<id>`, à défaut `hs_date_entered_<id>`).
- Tâche : `hs_task_subject`, `hs_task_body`, `hs_task_type` (`CALL`→appel, `EMAIL`→email, `TODO`→tache), `hs_task_priority` (`HIGH`/`MEDIUM`/`LOW`→haute/moyenne/basse, `NONE`→null), `hs_timestamp`→echeance, `hs_task_status`, `hs_task_completion_date`→faitAt si `COMPLETED`.
- Historique : titre et date ; corps pour notes et appels, balises HTML retirées ; **jamais** le corps d'un mail.

**Règles :** clé absente → champ absent ; `null` ou `''` → `null` ; `amount` arrondi, invalide → `null` ; rythme : entier positif sinon `null` ; `clos` : gagnée si `hs_is_closed_won = 'true'`, sinon perdue si `hs_is_closed = 'true'` ; probabilité = `metadata.probability` × 100 arrondi.

- [ ] **Step 1:** tests

```ts
it('laisse intact un champ absent', () => expect(mapEntreprise({ id: '1', properties: { name: 'Camping des Tests' } })).not.toHaveProperty('ville'));
it('vide un champ vide', () => expect(mapEntreprise({ id: '1', properties: { city: '' } }).ville).toBeNull());
it('nomme un contact sans nom par son adresse', () => expect(nomDeRepli('contact', { id: '7', properties: { email: 'x@example.com' } })).toBe('x@example.com'));
it('nomme une société sans rien', () => expect(nomDeRepli('entreprise', { id: '7', properties: {} })).toBe('Sans nom (7)'));
it.each([['1000.6', 1001], ['abc', null], ['', null]])('montant %s', /* … */);
it.each([['45', 45], ['0', null], ['-3', null], ['1.5', null]])('rythme %s', /* … */);
```
  plus un test par ligne de « Correspondances » sur le type, la priorité, l'achèvement, `clos`, la probabilité (`'0.4'` → 40) et l'absence de corps de mail.
- [ ] **Step 2–4:** échec, implémentation, `npm run verify`, commit `hubspot: correspondance des champs`.

### Task 5: Synchronisation

**Files:** Create: `src/connecteurs/hubspot/{sync,planificateur}.ts` · Modify: `src/{app,server}.ts` · Test: `sync.test.ts`, `planificateur.test.ts`

**Interfaces — Produces:**
- `type SyncReport = { lus: number; crees: number; maj: number; erreurs: string[] }`
- `syncHubspot(db: Db, client: HubspotClient, opts: { pipelineId: string; now?: () => Date }): Promise<SyncReport>`
- `type Planificateur = { maintenant(): Promise<void>; arreter(): void }` ; `demarrerPlanificateur(intervalSec: number, executer: () => Promise<unknown>): Planificateur`

**Règles :** ordre étapes → sociétés → contacts → affaires → tâches → historique. Pour chaque type : lire toutes les pages, **puis** appliquer dans une transaction. Une lecture en échec laisse ce type intact et s'arrête là ; `etats_sources` reçoit l'erreur sans toucher à `dernier_succes`. Une fiche illisible est notée dans `erreurs`, les autres passent. Insertion par (`source='hubspot'`, `source_id`) avec `nomDeRepli` si besoin. Les liaisons d'origine `hubspot` d'une fiche sont remplacées ; les autres restent. La liste d'options de `eausee_domaine` est copiée dans le réglage `domaines`.

- [ ] **Step 1:** tests : `première synchro : fiches et liaisons créées` ; `seconde synchro identique : aucun updated_at ne bouge` ; `champ vidé / champ absent` ; `fiche disparue de HubSpot conservée` ; `fiche locale (source natif) intacte` ; `société sans nom importée` ; `500 en page 2 des contacts : contacts inchangés, erreur notée, dernier succès conservé` ; `429 répété : même issue` ; planificateur : `aucun passage ne chevauche le précédent`, `une exception n'arrête pas le suivant`.
- [ ] **Step 2–4:** échec, implémentation, brancher le planificateur dans `server.ts` (absent sans jeton), `npm run verify`, commit `hubspot: synchronisation`.

### Task 6: Écritures et double verrou

**Files:** Create: `src/crm/verrou.ts`, `src/connecteurs/hubspot/write.ts` · Test: `write.test.ts`

**Interfaces — Produces:**
- `ecrituresReelles(db: Db, config: Config): Promise<{ serveur: boolean; reglage: boolean; reelles: boolean }>` ; `reglerEcritures(db: Db, actif: boolean): Promise<void>`
- `type ChampsFiche = { domaineRelation?: string | null; rythmeContactJours?: number | null; prochaineAction?: string | null }`
- `type ChampsContact = ChampsFiche & { fonction?: string | null; email?: string | null; telephone?: string | null }`
- `type Operation = { op: 'entreprise.modifier'; id: string; champs: ChampsFiche } | { op: 'contact.modifier'; id: string; champs: ChampsContact } | { op: 'contact.creer'; entrepriseId: string; prenom: string; nom: string; champs: ChampsContact } | { op: 'affaire.etape'; id: string; etape: string } | { op: 'note.creer'; cible: { type: 'entreprise' | 'contact' | 'affaire'; id: string }; texte: string }`
- `executer(ctx: { db: Db; client: HubspotClient; reel: boolean; baseLegale: string | null }, operation: Operation): Promise<{ simulation: true } | { simulation: false; id: string }>`

**Règles :** valider (fiche connue, étape présente dans `etapes`, texte non vide) avant tout appel. Écrire dans HubSpot, puis appliquer **la réponse** à la copie locale avec la tâche 4. `null` est envoyé comme `''`. La création de contact envoie `hs_legal_basis` et échoue sans base légale réglée. Une note est associée à sa cible (`PUT /crm/v4/objects/notes/{id}/associations/default/{type}/{cibleId}`) et ajoutée à `activites`.

- [ ] **Step 1:** tests : `fermé côté serveur, côté réglage, ou les deux : zéro appel, base inchangée, simulation` (3 cas) ; `ouvert : PATCH avec les noms eausee_*` ; `erreur 400 de HubSpot : exception, base inchangée` ; `création : hs_legal_basis envoyée` ; `sans base légale : refus avant appel` ; `étape inconnue refusée avant appel` ; `valeur null envoyée vide` ; `note : création, association, activité locale`.
- [ ] **Step 2–4:** échec, implémentation, `npm run verify`, commit `hubspot: écritures sous double verrou`.

### Task 7: Préparation des champs HubSpot

**Files:** Create: `src/connecteurs/hubspot/proprietes.ts`, `src/admin.ts` · Test: `proprietes.test.ts`

**Interfaces — Produces:** `preparerProprietes(client: HubspotClient, opts: { domaines: string[]; baseLegale: string | null; reel: boolean }): Promise<{ aCreer: string[]; creees: string[]; presentes: string[] }>` · commande `npm run admin -- hubspot:proprietes`

**Règles :** sur `companies` et `contacts` : `eausee_domaine` (liste déroulante), `eausee_rythme_contact` (nombre, en jours), `eausee_prochaine_action` (texte) ; libellés « Domaine », « Rythme de contact (jours) », « Prochaine action ». Une propriété existante n'est jamais modifiée. Si `baseLegale` n'est pas une option de `hs_legal_basis`, échec avec la liste des options. `reel` faux : rien n'est créé, la liste est affichée. La commande passe `reel = ecrituresReelles(db, config).reelles`.

- [ ] **Step 1:** tests : `à blanc : aucune écriture, six propriétés listées` ; `réel : six créations` ; `seconde exécution : zéro création` ; `base légale inconnue : erreur citant les options`.
- [ ] **Step 2–4:** échec, implémentation, `npm run verify`, commit `hubspot: préparation des champs`.

### Task 8: Règles, lectures et API

**Files:** Create: `src/crm/{regles,lectures}.ts`, `src/api/routes.ts` · Modify: `src/app.ts` · Test: `regles.test.ts`, `routes.test.ts`

**Interfaces — Produces:**
- `estClient(affaires: { clos: 'gagne' | 'perdu' | null }[]): boolean`
- `refroidissement(e: { rythmeJours: number | null; derniereActivite: Date | null; creeLe: Date | null; maintenant: Date }): { refroidit: boolean; jours: number | null }`
- `prochaineAction(e: { texte: string | null; taches: { titre: string; echeance: Date | null; faitAt: Date | null }[] }): { texte: string | null; date: string | null }`
- `type LigneOrganisation = { id; nom; secteur; ville; domaine: string | null; nbPersonnes: number; dernierEchange: string | null; rythmeJours: number | null; refroidit: boolean; joursSansEchange: number | null; prochaineAction: { texte; date }; client: boolean; affairesGagnees: number }`
- `type Fiche = { organisation: LigneOrganisation & { contexte: string | null; site: string | null }; personnes: { id; nom; fonction; email; telephone; baseLegale; prochaineAction: string | null }[]; historique: { id; type; titre; at; resume; personne: string | null }[]; affaires: { id; titre; etape; montant; echeance }[] }`
- `type Pipeline = { etapes: Etape[]; affaires: { id; titre; entrepriseId; organisation; etape; montant: number | null; prochaineAction: { texte; date }; enRetard: boolean }[] }`
- Routes : `GET /api/organisations?domaine=&refroidit=1&client=1&q=` · `GET /api/organisations/:id` · `GET /api/pipeline` (affaires ouvertes) · `PATCH /api/organisations/:id` · `POST /api/contacts` · `PATCH /api/contacts/:id` · `POST /api/affaires/:id/etape` · `POST /api/notes` · `GET /api/etat` → `{ sources: [{ source: 'hubspot'; etat: 'a_jour' | 'erreur' | 'jamais'; dernierSucces; message }]; ecritures; domaines }` · `PUT /api/reglages/ecritures` · `POST /api/synchro`
- Réponses d'écriture : celles de `executer` ; erreurs `{ error: string }` en 400 (demande), 404, 502 (HubSpot), 503 (aucun jeton)

**Règles :** refroidit si les jours calendaires parisiens depuis `derniereActivite ?? creeLe` dépassent le rythme ; sans rythme ou sans aucune date : non. Dernier échange = activité la plus récente de l'organisation ou de ses personnes. Prochaine action : date de la plus proche tâche ouverte ; texte saisi, sinon titre de cette tâche. `domaines` : réglage copié de HubSpot, sinon configuration.

- [ ] **Step 1:** tests

```ts
const le = (s: string) => new Date(s);
it('compte les jours à Paris', () => // 23 h 30 puis 0 h 30 à Paris : 1 jour
  expect(refroidissement({ rythmeJours: 30, derniereActivite: le('2026-11-01T22:30:00Z'), creeLe: null, maintenant: le('2026-11-01T23:30:00Z') }).jours).toBe(1));
it('au rythme exact : ne refroidit pas ; un jour de plus : refroidit');
it('sans activité, compte depuis la création');
it('sans rythme ou sans date : jamais');
it('client dès une affaire gagnée, pas avec des perdues');
it('ignore les tâches faites pour la prochaine action');
```
  `routes.test.ts` : filtres combinés ; fiche complète avec activités des personnes ; 404 ; écriture verrous fermés → `{ simulation: true }` ; rythme `-1` → 400 ; HubSpot en erreur → 502 ; sans jeton → 503 et `etat: 'jamais'`.
- [ ] **Step 2–4:** échec, implémentation, `npm run verify`, commit `crm: règles, lectures et API`.

### Task 9: Coquille de l'interface

**Files:** Create: `vite.config.ts`, `web/index.html`, `web/tsconfig.json`, `web/src/{main,App}.tsx`, `web/src/{api.ts,theme.css}`, `web/src/shell/{Barre,Etat}.tsx`, `web/public/{logo-couleur,logo-blanc}.png` (logos officiels fournis avec la charte) · Modify: `src/app.ts` (sert `dist/web`) · Test: `web/src/shell/shell.test.tsx`

**Interfaces — Produces:**
- Routes par fragment : `#/secretaire`, `#/clients`, `#/organisations`, `#/organisations/:id`, `#/pipeline`, `#/agenda` (défaut `#/organisations`)
- `api<T>(chemin: string, init?: { method?: string; body?: unknown }): Promise<T>` (lève `Error` avec le message du serveur)
- `useDonnees<T>(chemin: string): { donnees: T | null; erreur: string | null; relire(): void }` (garde les dernières données en cas d'erreur)
- `annonceEcriture(r: { simulation: boolean }): string` → `Simulation : rien n’a été écrit dans HubSpot.` ou `Enregistré dans HubSpot.`

- [ ] **Step 1:** tests : cinq entrées dans l'ordre des routes, l'active marquée `aria-current` ; Secrétaire et Agenda affichent `Bientôt` ; source en erreur : bandeau avec le message et l'heure du dernier succès ; sans jeton : `HubSpot n’est pas connecté` ; réglage des écritures affiché et modifiable, désactivé si le serveur est fermé ; une relecture en échec laisse les données affichées ; les deux textes d'`annonceEcriture`.
- [ ] **Step 2–4:** échec, implémentation (filet dégradé 6 px, barre blanche, logo 28 px), `npm run verify`, contrôle dans le navigateur, commit `web: coquille et thème`.

### Task 10: Organisations et Clients

**Files:** Create: `web/src/pages/{Organisations,Clients}.tsx` · Test: `web/src/pages/listes.test.tsx`

**Interfaces — Consumes:** `LigneOrganisation`, `useDonnees`.

- [ ] **Step 1:** tests : colonnes Organisation, Domaine, Personnes, Dernier échange, Rythme, Prochaine action ; filtre par domaine (valeurs de `/api/etat`) et bouton `Relations qui refroidissent`, combinables ; ligne refroidie marquée `Refroidit · N j` ; valeurs absentes affichées `—` ; liste vide : `Aucune organisation pour ces filtres.` ; Clients n'appelle que `client=1`, a une recherche, la colonne `Affaires gagnées`, et un panneau des personnes de la ligne choisie avec `Ouvrir la fiche`.
- [ ] **Step 2–4:** échec, implémentation, `npm run verify`, contrôle navigateur à 1440 px et 375 px sans défilement horizontal de la page, commit `web: organisations et clients`.

### Task 11: Fiche

**Files:** Create: `web/src/pages/Fiche.tsx`, `web/src/pages/fiche/{Champs,Personnes,Historique}.tsx` · Test: `web/src/pages/fiche.test.tsx`

**Interfaces — Consumes:** `Fiche`, `api`, `annonceEcriture`.

- [ ] **Step 1:** tests : les trois champs modifiables et envoyés par `PATCH` ; après une simulation, le message s'affiche et la valeur revient à celle du serveur ; après une erreur, le texte saisi est conservé et le message affiché ; personne sélectionnable avec e-mail, téléphone, base légale ; ajout d'une personne ; ajout d'une note, vide refusée ; historique du plus récent au plus ancien ; texte d'une note contenant des balises affiché comme texte.
- [ ] **Step 2–4:** échec, implémentation, `npm run verify`, contrôle navigateur, commit `web: fiche organisation`.

### Task 12: Pipeline

**Files:** Create: `web/src/pages/Pipeline.tsx` · Test: `web/src/pages/pipeline.test.tsx`

**Interfaces — Consumes:** `Pipeline`, `POST /api/affaires/:id/etape`.

- [ ] **Step 1:** tests : une colonne par étape non close, dans l'ordre ; carte avec titre, organisation, montant formaté en euros (`—` si absent) et prochaine action ; `Aucune action planifiée` et retard mis en évidence ; bascule `Étapes` / `Liste` ; changement d'étape par liste déroulante `Déplacer` ; simulation : la carte reste à sa place et le message s'affiche ; affaire d'une étape inconnue rangée dans `Autres`.
- [ ] **Step 2–4:** échec, implémentation, `npm run verify`, contrôle navigateur, commit `web: pipeline`.

### Task 13: Lancement et recette

**Files:** Create: `Dockerfile`, `compose.yaml`, `.dockerignore`, `docs/EXPLOITATION.md` · Modify: `README.md`

- [ ] **Step 1:** Compose : PostgreSQL 18 avec volume, application ; ports publiés sur `127.0.0.1` seulement ; `HOST=0.0.0.0` dans le conteneur ; mots de passe obligatoires depuis `.env`.
- [ ] **Step 2:** `EXPLOITATION.md` : jeton d'application privée HubSpot et droits (lecture et écriture des sociétés, contacts, affaires ; schémas sociétés et contacts), préparation des champs, ouverture des verrous, mise en garde contre `docker compose down -v`.
- [ ] **Step 3:** `docker compose up -d --build` ; attendu : `GET /health` 200, l'écran s'ouvre, « HubSpot n’est pas connecté » sans jeton.
- [ ] **Step 4:** `npm run verify` ; commit `exploitation: conteneurs et documentation` ; pousser la branche et ouvrir la PR (checklist de confidentialité remplie), **après accord**.
- [ ] **Step 5 (avec le pilote, sur son poste, jamais en CI) :** jeton réel, première synchro, comparaison de quelques fiches ; `hubspot:proprietes` à blanc puis réel ; verrous ouverts, modifier une prochaine action et la retrouver dans HubSpot. Chaque écriture réelle est confirmée par le pilote avant d'être lancée.
