# Refonte de l'interface (étape 1) — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ramener l'application à deux sections (Secrétaire de direction, CRM), avec un CRM hiérarchisé et trois types de fiches reliées.

**Architecture:** serveur, base et connecteurs conservés. On ajoute des lectures (une fonction pure par règle, des assembleurs par écran) et deux écritures HubSpot ; les écrans sont réécrits. L'application reste utilisable à la fin de chaque tâche : les anciens écrans vivent sous les nouvelles rubriques jusqu'à leur remplacement.

**Tech Stack:** celle des lots précédents (Node 24, TypeScript, Fastify, Drizzle, PostgreSQL, React, Vite, Vitest). Aucune nouvelle dépendance. Aucune migration.

**Spec:** `docs/superpowers/specs/2026-12-01-refonte-interface-design.md` (complète `2026-11-30-crm-eausee-design.md`)

## Global Constraints

- Dépôt **public** : `CLAUDE.md` et `docs/REGLES-CONFIDENTIALITE.md` s'appliquent. Données fictives (`@example.com`, `06 39 98 xx xx`) ; jamais `--no-verify` ; tout ajout à `.confidentiality-allowlist` est signalé.
- HubSpot reste la source de vérité. Toute écriture passe par `executer` (double verrou) ; verrou fermé : simulation annoncée, rien n'est écrit.
- Aucun envoi de mail, aucune invitation, aucun rendez-vous créé, aucune suppression.
- Vocabulaire à l'écran : « opportunité », « entreprise », « activité ». Jamais « affaire », « organisation », « client » ni « prospect » dans un texte affiché par les écrans réécrits. Les noms du code et de la base ne changent pas.
- Rien de l'étape 2 ou 3 à l'écran : pas de Radar, de priorité de scoring, d'apporteur, de contributions, de doublons de prospects, d'enregistrement, d'onglet Mails, ni de bouton inactif qui les annonce.
- Charte actuelle (`web/src/theme.css`), thème clair. Utilisable à partir de 1280 px ; pas de défilement horizontal de page en dessous, colonnes du cycle exceptées.
- Fuseau `Europe/Paris` ; horloge injectée côté serveur. Aucun fichier `*.sql`. Aucun fichier copié d'un autre dépôt (la maquette est une référence visuelle, son code n'est pas repris).
- Branche `feat/refonte-interface` ; chaque tâche finit par `npm run verify` vert puis un commit au message technique.

## Review Focus

1. Entreprise avec plusieurs contacts et opportunités : la position montre l'opportunité ouverte la plus avancée, la chaîne dit « + n » et toutes restent accessibles (tâches 1 et 6).
2. Opportunité d'étape inconnue, hors pipeline, sans entreprise ou sans contact : aucun écran ne casse ; « Autres », « Hors du pipeline » ou « Aucun » s'affiche (tâches 1, 2, 6 et 8).
3. Création verrou fermé ou refusée par HubSpot : la saisie reste, rien n'est écrit localement, le message le dit (tâches 4 et 9).
4. Création réussie dans HubSpot mais rattachement refusé, ou double appui : la fiche créée est gardée, le message dit ce qui manque, un second envoi n'est pas possible pendant le premier (tâches 4 et 9).
5. Ancienne adresse, identifiant inconnu ou fiche disparue après une synchro : vue équivalente ou « Fiche inconnue. », jamais un écran blanc (tâches 5 et 6).

## Décisions de ce plan (à corriger si besoin)

- Ordre : règles et lectures (1 à 3), écritures (4), coquille (5), puis un écran par tâche (6 à 11), nettoyage (12).
- La liste des contacts, des opportunités et la recherche se filtrent côté serveur pour la recherche, dans le navigateur pour le reste.
- Aucune pagination (un seul utilisateur, quelques milliers de lignes).
- « Domaine de messagerie grand public » : liste générique en constante (`gmail.com`, `outlook.com`, `hotmail.com`, `live.com`, `yahoo.com`, `yahoo.fr`, `icloud.com`, `me.com`, `orange.fr`, `wanadoo.fr`, `free.fr`, `sfr.fr`, `laposte.net`, `proton.me`, `protonmail.com`).
- La fiche est un panneau ouvert sur l'adresse `#/crm/<vue>/<id>` ; fermer revient à `#/crm/<vue>`.

## Structure

```
src/crm/{cycle,priorites,doublons}.ts                      règles pures
src/crm/{fiches,accueil,recherche,rendezvous,activites}.ts lectures
src/api/crm.ts                                             routes ajoutées
src/connecteurs/hubspot/write.ts                           entreprise.creer, affaire.creer
web/src/route.ts
web/src/shell/{Barre,Etat,Crm}.tsx
web/src/pages/fiche/{Panneau,Chaine,FriseFiche,Vue,Activites,Reunions,Liens,Details}.tsx
web/src/pages/listes/{Entreprises,Contacts,Opportunites,Activites,Table}.tsx
web/src/pages/cycle/{Cycle,Frise,Colonnes,Carte}.tsx
web/src/pages/accueil/{Accueil,Indicateurs,ATraiter,Prochains}.tsx
web/src/pages/crm/{Recherche,Creer}.tsx
web/src/pages/agenda/ · web/src/pages/rendezvous/{RendezVous,Detail}.tsx
web/src/pages/secretaire/{Secretaire,EnTete,Maintenant,Suite,Ventes,Attention}.tsx
```

---

### Task 1: Règles du cycle, des priorités et des doublons

**Files:** Create: `src/crm/cycle.ts`, `src/crm/priorites.ts`, `src/crm/doublons.ts` · Test: un `*.test.ts` à côté de chacun

**Interfaces — Produces:**

```ts
// cycle.ts
type Affaire = { id: string; etape: string; clos: 'gagne' | 'perdu' | null; horsPipeline: boolean; montant: number | null };
type Etape = { id: string; label: string; ordre: number; clos: boolean; probabilite: number };
export type Position =
  | { genre: 'etape'; etapeId: string; label: string }
  | { genre: 'gagnee' } | { genre: 'perdue' } | { genre: 'aucune' };
export function principale<T extends Affaire>(affaires: T[], etapes: Etape[]): T | null;
export function positionCycle(affaires: Affaire[], etapes: Etape[]): Position;
export function totaux(affaires: Affaire[], etapes: Etape[]): { nombre: number; montant: number; pondere: number };

// priorites.ts
export type Cible = { type: 'entreprise' | 'affaire'; id: string; nom: string; entrepriseId: string | null };
export type Priorite = { motif: 'retard' | 'jour' | 'sans_activite' | 'refroidit'; cible: Cible; texte: string; date: string | null };
export function priorites(e: {
  retards: { cible: Cible; texte: string; date: string }[];
  duJour: { cible: Cible; texte: string; date: string }[];
  sansActivite: { cible: Cible; montant: number | null }[];
  refroidissent: { cible: Cible; jours: number }[];
}, max?: number): Priorite[];   // max = 5

// doublons.ts
export const sansAccents: (t: string) => string;            // minuscules, sans accents, espaces réduits
export function domaineDe(adresseOuSite: string): string | null; // « https://www.example.com/x » et « a@example.com » → « example.com » ; null si grand public
export const adresseCommeNom: (nom: string) => boolean;
```

- [ ] **Step 0:** créer la branche `feat/refonte-interface` et y commiter la spec et ce plan (`docs: conception et plan de la refonte de l'interface`).
- [ ] **Step 1: Tests**
  - `principale` : parmi les ouvertes d'étape connue et dans le pipeline, `ordre` le plus grand ; à égalité, montant le plus grand ; à défaut une ouverte d'étape inconnue ; `null` s'il n'y en a pas.
  - `positionCycle` : ouverte étape inconnue → `{genre:'etape', label:'Autres'}` ; une gagnée et une perdue → `gagnee` ; perdue seule → `perdue` ; uniquement hors pipeline → `aucune` ; liste vide → `aucune`.
  - `totaux` : ouvertes dans le pipeline seulement ; montants 1000 à 20 % et `null` → `{nombre:2, montant:1000, pondere:200}` ; étape inconnue : comptée, pondérée à 0.
  - `priorites` : ordre retard (date la plus ancienne d'abord), jour, sans activité (montant décroissant, `null` en dernier), refroidit (jours décroissants) ; une seule ligne par `entrepriseId` (à défaut par `type`+`id`), la mieux classée ; textes « Aucune activité prévue » et « Sans échange depuis N jours » ; 5 au plus.
  - `domaineDe` d'une adresse `@gmail.com` → `null` ; `domaineDe('')` → `null` ; `adresseCommeNom('a@example.com')` → vrai ; `sansAccents('  Étude  Démo ')` → `'etude demo'`.
- [ ] **Step 2:** `npx vitest run src/crm/cycle.test.ts src/crm/priorites.test.ts src/crm/doublons.test.ts` → échec (modules absents).
- [ ] **Step 3:** écrire les trois modules, sans base ni horloge.
- [ ] **Step 4:** même commande → succès ; `npm run verify`.
- [ ] **Step 5:** commit `crm: règles du cycle, des priorités et des doublons`.

### Task 2: Lectures des fiches

**Files:** Create: `src/crm/fiches.ts`, `src/api/crm.ts` · Modify: `src/api/routes.ts` (enregistrer `registerCrm`), `src/crm/lectures.ts` · Test: `src/api/crm.test.ts` (reprend le montage de `routes.test.ts`, déplacé dans `test/montage-crm.ts`)

**Interfaces — Consumes:** `positionCycle`, `principale` ; `charger`, `autour` de `lectures.ts`.

**Interfaces — Produces:** `registerCrm(app, deps)` et

```ts
export type Ref = { id: string; nom: string };
export type LigneEntreprise = LigneOrganisation & { position: Position; contacts: Ref[]; opportunites: number }; // ouvertes
export type LigneContact = { id: string; nom: string; fonction: string | null; email: string | null; telephone: string | null;
  entreprise: Ref | null; position: Position; dernierEchange: string | null; incomplet: boolean };
export type LigneOpportunite = { id: string; titre: string; entreprise: Ref | null; contact: Ref | null; etape: string;
  position: Position; horsPipeline: boolean; clos: 'gagne' | 'perdu' | null; montant: number | null; echeance: string | null;
  prochaineAction: Prochaine; enRetard: boolean };
export type Maillon = { principal: Ref | null; autres: number };
export type FicheCommune = {
  type: 'entreprise' | 'contact' | 'affaire'; id: string; nom: string; position: Position;
  chaine: { entreprise: Maillon; contact: Maillon; opportunite: Maillon; activites: number };
  liens: { entreprises: Ref[]; contacts: Ref[]; opportunites: (Ref & { position: Position })[] };
  activites: TacheVue[];                       // ouvertes, échéance croissante
  reunions: { id: string; titre: string; debut: string; compteRendu: boolean }[]; // plus récente d'abord
  historique: Fiche['historique']; engagements: EngagementVue[];
};
export type FicheDetail = FicheCommune & (
  | { type: 'entreprise'; entreprise: Fiche['organisation'] }
  | { type: 'contact'; contact: LigneContact & { baseLegale: string | null; prochaineAction: string | null; domaineRelation: string | null; rythmeContactJours: number | null } }
  | { type: 'affaire'; opportunite: LigneOpportunite & { motif: string | null; prochaineEtape: string | null } });
```

Routes : `GET /api/entreprises`, `/api/entreprises/:id`, `/api/contacts`, `/api/contacts/:id`, `/api/opportunites` (clôturées et hors pipeline comprises), `/api/opportunites/:id`, `GET /api/etapes`. Les routes existantes restent.

- [ ] **Step 1: Tests** (données du montage, complétées : second contact principal de la même entreprise, seconde opportunité à une étape plus avancée, une hors pipeline, un contact sans entreprise nommé `lou@example.com`)
  - entreprise : `chaine.contact` = contact principal (`contactEntreprises.principal`), `autres: 1` ; `chaine.opportunite.principal` = la plus avancée ; `position` identique dans la liste et la fiche.
  - contact : opportunités par `opportunites.contactId` **ou** `affaireContacts` ; `incomplet` vrai sans entreprise ou si `adresseCommeNom`.
  - opportunité sans entreprise ni contact : 200, maillons `{principal:null, autres:0}`.
  - opportunité hors pipeline : `horsPipeline: true`, `position.genre: 'aucune'`.
  - fiche contact et opportunité : historique, activités et réunions limités à ce qui la concerne (colonnes principales et `rattachements`).
  - identifiant inconnu → 404 `{error:'Fiche inconnue.'}` ; identifiant mal formé → 404.
- [ ] **Step 2:** `npx vitest run src/api/crm.test.ts` → échec 404.
- [ ] **Step 3:** assembleurs en mémoire sur `charger` (ajouter à `charger` : `contactLiens`, `affaireContacts`, `rdv*`, `etapes`).
- [ ] **Step 4:** succès ; `npm run verify`.
- [ ] **Step 5:** commit `crm: lectures des fiches entreprise, contact et opportunité`.

### Task 3: Lectures de l'accueil, de la recherche, des activités et des rendez-vous

**Files:** Create: `src/crm/{accueil,recherche,rendezvous,activites}.ts` · Modify: `src/api/crm.ts`, `src/crm/agenda.ts` · Test: `src/api/crm.test.ts`

**Interfaces — Consumes:** tâches 1 et 2.

**Interfaces — Produces:**

```ts
export type Accueil = {
  indicateurs: { ouvertes: number; montant: number; pondere: number; rdvSept: number; prochainRdv: string | null; retards: number };
  frise: { id: string; label: string; nombre: number; montant: number }[];  // étapes ouvertes, puis « autres » si besoin
  issues: { gagnees: number; perdues: number };
  priorites: Priorite[];
  prochains: { id: string; titre: string; debut: string; organisation: string | null }[]; // 3 au plus
};
export type Resultat = { type: 'entreprise' | 'contact' | 'affaire'; id: string; nom: string; detail: string };
export type Activites = { enRetard: TacheVue[]; duJour: TacheVue[]; aVenir: TacheVue[] }; // tâches ouvertes
export type RendezVousLigne = { id: string; titre: string; debut: string; fin: string; lie: boolean; compteRendu: boolean };
export type RendezVousDetail = RendezVousLigne & { lieu: string | null; lienVisio: string | null;
  entreprises: Ref[]; contacts: Ref[]; opportunites: Ref[]; dernierEchange: Contexte; engagements: EngagementVue[] };
// agenda.ts : Semaine.rdv[i] gagne `lie: boolean`
```

Routes : `GET /api/crm/accueil`, `/api/recherche?q=`, `/api/activites`, `/api/rendez-vous` (de J−30 à J+30), `/api/rendez-vous/:id`.

- [ ] **Step 1: Tests** (horloge `2026-12-01T12:00:00Z`)
  - `rdvSept` compte les rendez-vous non annulés ni refusés qui commencent entre maintenant et maintenant + 7 jours ; `retards` = tâches ouvertes d'échéance antérieure au jour de Paris.
  - `frise` suit `etapes.ordre`, sans les étapes closes ; une opportunité hors pipeline n'y est pas comptée.
  - recherche : moins de 2 caractères → `[]` ; `q=etude` trouve « Étude » ; adresse d'un contact trouvée ; 8 au plus ; ordre entreprises, contacts, opportunités.
  - rendez-vous : liés par `rdv_contacts`, `rdv_entreprises` ou `rdv_affaires` → `lie: true` ; rendez-vous annulé absent ; détail inconnu → 404.
- [ ] **Step 2:** `npx vitest run src/api/crm.test.ts` → échec.
- [ ] **Step 3:** écrire les assembleurs ; l'accueil alimente `priorites` avec les tâches, les opportunités ouvertes sans tâche ouverte et `listeOrganisations(...).refroidit`.
- [ ] **Step 4:** succès ; `npm run verify`.
- [ ] **Step 5:** commit `crm: accueil, recherche, activités et rendez-vous`.

### Task 4: Créer une entreprise et une opportunité

**Files:** Modify: `src/connecteurs/hubspot/write.ts`, `src/api/routes.ts`, `src/api/crm.ts`, `docs/EXPLOITATION.md` · Test: `src/connecteurs/hubspot/write.test.ts`, `src/api/crm.test.ts`

**Interfaces — Produces:**

```ts
| { op: 'entreprise.creer'; nom: string; site?: string | undefined }
| { op: 'affaire.creer'; titre: string; entrepriseId: string; contactId?: string | undefined; etape: string; montant?: number | undefined; echeance?: string | undefined }
// Contexte gagne : pipelineId: string
export function doublonsPossibles(db: Db, e: { type: 'entreprise' | 'contact' | 'affaire'; nom?: string; site?: string; email?: string }): Promise<Resultat[]>;
export function entreprisePourAdresse(db: Db, email: string): Promise<{ entreprise: Ref | null; domaine: string | null }>;
```

Routes : `POST /api/entreprises`, `POST /api/opportunites`, `POST /api/doublons`, `GET /api/entreprise-pour-adresse?email=` ; `POST /api/taches` accepte `opportuniteId`.

HubSpot : entreprise `{name, domain}` sur `companies` (`domain` = `domaineDe(site)`, omis si nul) ; opportunité `{dealname, dealstage, pipeline, amount, closedate, hubspot_owner_id}` sur `deals`, propriétés vides omises, puis associations `deals→companies` et `deals→contacts`. En local : `enregistrer`, puis `affaire_entreprises` et `affaire_contacts` avec `principal: true`.

- [ ] **Step 1: Tests**
  - verrou fermé : `{simulation:true}`, aucun appel `POST` à HubSpot, aucune ligne locale (les deux opérations).
  - verrou ouvert : propriétés envoyées exactes ; opportunité visible dans la fiche de l'entreprise et du contact.
  - nom ou titre vide → 400 ; étape inconnue ou close → 400 ; montant négatif → 400 ; entreprise inconnue → 404.
  - association refusée (`faux.echouerQuand` sur `/crm/v4/`) : l'opportunité est gardée en local sans le lien manquant, erreur « Opportunité créée mais non rattachée. … ».
  - création refusée par HubSpot → 502, rien en local.
  - doublons : même nom sans accents ni casse, même domaine de site, même adresse (principale ou secondaire).
  - `entreprisePourAdresse` : domaine connu → l'entreprise ; inconnu → `{entreprise:null, domaine:'exemple.org'}` ; grand public → les deux nuls.
  - tâche avec `opportuniteId` : associée à l'affaire.
- [ ] **Step 2:** `npx vitest run src/connecteurs/hubspot/write.test.ts src/api/crm.test.ts` → échec.
- [ ] **Step 3:** ajouter les deux opérations sur le modèle de `contact.creer` ; documenter dans `EXPLOITATION.md` les droits de création et ce qui reste à vérifier sur le portail réel (propriété `pipeline`, droits d'écriture des affaires).
- [ ] **Step 4:** succès ; `npm run verify`.
- [ ] **Step 5:** commit `hubspot: créer une entreprise et une opportunité`.

### Task 5: Coquille et adresses

**Files:** Create: `web/src/route.ts`, `web/src/shell/Crm.tsx` · Modify: `web/src/App.tsx`, `web/src/shell/{Barre,Etat}.tsx`, `web/src/theme.css` · Test: `web/src/route.test.ts`, `web/src/shell/shell.test.tsx`

**Interfaces — Produces:**

```ts
export type Vue = 'accueil' | 'cycle' | 'entreprises' | 'contacts' | 'opportunites' | 'activites' | 'agenda' | 'rendez-vous';
export type Route = { section: 'secretaire' } | { section: 'crm'; vue: Vue; id: string | null };
export function lireRoute(hash: string): Route;     // défaut : secrétaire ; « #/crm » → accueil
export function adresse(vue: Vue, id?: string): string;   // '#/crm/opportunites/ID' ; accueil → '#/crm'
export function Crm({ route }: { route: Extract<Route, { section: 'crm' }> }): JSX.Element; // titre, emplacement recherche et « Créer », rubriques, vue
```

Rubriques : « Vue d'ensemble » (`accueil`), « Cycle de vente » (`cycle`), « Fiches » (les quatre listes), « Agenda » (`agenda`, `rendez-vous`). En attendant leurs tâches, `entreprises` montre `Organisations`/`Fiche`, `cycle` montre `Pipeline`, `agenda` montre `Agenda` ; les vues pas encore écrites (`accueil`, `contacts`, `opportunites`, `activites`, `rendez-vous`) ne figurent pas encore dans la navigation, et la vue par défaut du CRM reste `entreprises` jusqu'à la tâche 9.

- [ ] **Step 1: Tests**
  - barre : exactement « Secrétaire de direction » et « CRM », la courante `aria-current="page"`.
  - anciennes adresses : `#/organisations`, `#/clients` → entreprises ; `#/organisations/ID` → entreprises, id ; `#/pipeline` → cycle ; `#/agenda` → agenda.
  - adresse inconnue → secrétaire ; `#/crm` et `#/crm/xyz` → `lireRoute` rend `accueil`.
  - état : une erreur HubSpot reste `role="alert"` sur les deux sections ; la case des écritures est présente sur les deux.
- [ ] **Step 2:** `npx vitest run web/src/route.test.ts web/src/shell` → échec.
- [ ] **Step 3:** implémenter ; état sur une ligne discrète (classe `etat`), onglet actif sur fond vert clair.
- [ ] **Step 4:** succès ; `npm run verify`.
- [ ] **Step 5:** commit `web: deux sections et rubriques du CRM`.

### Task 6: Fiche commune

**Files:** Create: `web/src/pages/fiche/{Panneau,Chaine,FriseFiche,Vue,Activites,Reunions,Liens,Details}.tsx`, `web/src/pages/crm/FormulaireActivite.tsx` (formulaire de l'agenda, déplacé) · Modify: `web/src/pages/agenda/Agenda.tsx`, `web/src/shell/Crm.tsx`, `web/src/pages/fiche/{Champs,Historique,Personnes}.tsx` · Delete: `web/src/pages/Fiche.tsx` · Test: `web/src/pages/fiche.test.tsx` (réécrit)

**Interfaces — Consumes:** `FicheDetail` (tâche 2), `adresse` (tâche 5).

**Interfaces — Produces:** `FormulaireActivite({ jour, cibles, apres, annuler }: { jour: string; cibles: { entrepriseId?: string; contactId?: string; opportuniteId?: string }; apres(): void; annuler(): void })` ; `Panneau({ type, id, fermer }: { type: 'entreprise'|'contact'|'affaire'; id: string; fermer(): void })` ; ouvrir une fiche = lien `adresse(vue, id)` avec `vue` = liste du type. `Historique` reçoit `cible: CibleNote` au lieu de `entrepriseId`.

Contenu et ordre : spec § 6.4. Notes sur la cible de la fiche. « Ajouter un compte rendu » : `nouveau = { type: 'compte_rendu', entrepriseId }` (contact : `contactId` en plus ; opportunité sans entreprise : bouton absent).

- [ ] **Step 1: Tests**
  - ordre des blocs ; détails absents tant que « Afficher les détails » (`aria-expanded="false"`) n'est pas activé.
  - chaîne : « + 1 » ouvre l'onglet Liens ; maillon vide « Aucun ».
  - opportunité : « Gagnée » envoie `POST /api/affaires/ID/etape` avec l'étape close gagnante de plus petit `ordre` ; « Perdue » de même ; bouton absent si aucune étape ne convient ou hors pipeline ; la petite frise change l'étape.
  - simulation : message « Simulation : rien n'a été écrit dans HubSpot. », note conservée.
  - champs modifiables des entreprises et contacts envoyés comme aujourd'hui ; contexte de l'entreprise dans les détails ; opportunité en lecture seule.
  - « Planifier une activité » envoie `POST /api/taches` avec les identifiants de la fiche (`opportuniteId` pour une opportunité).
  - Échap et « Fermer » appellent `fermer` ; Échap ne ferme pas si le panneau de compte rendu est ouvert.
  - 404 : « Fiche inconnue. » et « Fermer » disponible.
- [ ] **Step 2:** `npx vitest run web/src/pages/fiche.test.tsx` → échec.
- [ ] **Step 3:** panneau `role="dialog"` `aria-modal="true"`, focus placé à l'ouverture et rendu à la fermeture.
- [ ] **Step 4:** succès ; `npm run verify`.
- [ ] **Step 5:** commit `web: fiche commune aux trois types`.

### Task 7: Listes des fiches

**Files:** Create: `web/src/pages/listes/{Table,Entreprises,Contacts,Opportunites,Activites}.tsx` · Modify: `web/src/shell/Crm.tsx` · Delete: `web/src/pages/{Clients,Organisations}.tsx` · Test: `web/src/pages/listes.test.tsx` (réécrit)

**Interfaces — Consumes:** lignes des tâches 2 et 3 ; `Panneau`.

Colonnes : spec § 6.3, dans cet ordre. Sélecteur des quatre listes avec leurs nombres, relié par un trait (`aria-label="Objets liés"`). Libellé de position : nom d'étape, « Gagnée », « Perdue », « Hors du pipeline » ou « — ».

- [ ] **Step 1: Tests** : colonnes exactes de chaque liste ; ligne cliquable et activable à Entrée ; contacts « N fiches à compléter » avec filtre ; entreprises : filtres domaine et « refroidit » repliés derrière « Filtres » ; activités : trois groupes, « Fait » → `POST /api/taches/ID/fait`, report avec date choisie → `.../reporter` `{echeance}` ; aucun texte « client » ni « Organisation » dans les quatre listes.
- [ ] **Step 2:** `npx vitest run web/src/pages/listes.test.tsx` → échec.
- [ ] **Step 3:** `Table` générique (`colonnes`, `lignes`, `ouvrir`).
- [ ] **Step 4:** succès ; `npm run verify`.
- [ ] **Step 5:** commit `web: listes des fiches`.

### Task 8: Cycle de vente

**Files:** Create: `web/src/pages/cycle/{Cycle,Frise,Colonnes,Carte}.tsx` · Modify: `web/src/shell/Crm.tsx` · Delete: `web/src/pages/Pipeline.tsx` · Test: `web/src/pages/pipeline.test.tsx` (réécrit)

**Interfaces — Consumes:** `GET /api/opportunites`, `GET /api/etapes`, `GET /api/crm/accueil` (frise et issues), `Panneau`.

**Interfaces — Produces:** `Frise({ cases, issues, choisie, choisir }: { cases: Accueil['frise']; issues: Accueil['issues']; choisie: string | null; choisir(id: string): void })`.

- [ ] **Step 1: Tests**
  - une colonne par étape ouverte, « Autres » si besoin ; hors pipeline absente des colonnes et de la frise, « Hors du pipeline » en liste.
  - carte : montant, titre, entreprise (ou « — »), prochaine activité avec « En retard », « Aujourd'hui », date ou « Aucune activité prévue ».
  - clic sur une case de la frise : colonne marquée `aria-current="true"`.
  - « Filtres » replié ; « En retard », « Sans activité », « Clôturées ».
  - zones « gagnée »/« perdue » absentes hors glissement, présentes après `dragStart`, retirées après `dragEnd` ; dépôt → route d'étape ; échec → alerte, carte à sa place.
  - total et pondéré affichés.
- [ ] **Step 2:** `npx vitest run web/src/pages/pipeline.test.tsx` → échec.
- [ ] **Step 3:** implémenter ; pas de menu « Déplacer » sur la carte (la fiche l'offre au clavier).
- [ ] **Step 4:** succès ; `npm run verify`.
- [ ] **Step 5:** commit `web: cycle de vente`.

### Task 9: Accueil, recherche et création

**Files:** Create: `web/src/pages/accueil/{Accueil,Indicateurs,ATraiter,Prochains}.tsx`, `web/src/pages/crm/{Recherche,Creer}.tsx` · Modify: `web/src/shell/Crm.tsx` · Test: `web/src/pages/{accueil,recherche,creer}.test.tsx`

**Interfaces — Consumes:** `Accueil`, `Resultat`, `Frise`, routes de la tâche 4.

- [ ] **Step 1: Tests**
  - accueil : dans l'ordre quatre indicateurs, frise, « À traiter en priorité », « Prochains rendez-vous » ; ni tableau ni colonnes ; chaque indicateur et case mène à sa vue (cycle, cycle, agenda, activités) ; listes vides : « Rien d'urgent. » et « Aucun rendez-vous à venir. ».
  - recherche : rien sous 2 caractères ; résultats en liste d'options navigable aux flèches et Entrée ; Échap ferme ; une réponse ancienne n'écrase pas une plus récente.
  - créer : menu des quatre choix ; contact → entreprise trouvée par l'adresse préremplie ; domaine inconnu → « Créer aussi l'entreprise … » non coché, rien créé sans le cocher ; domaine grand public → aucune proposition.
  - doublons montrés avant l'envoi, « Créer quand même » nécessaire.
  - bouton désactivé pendant l'envoi ; simulation ou erreur : formulaire intact et message ; succès : fiche créée ouverte.
- [ ] **Step 2:** `npx vitest run web/src/pages/accueil.test.tsx web/src/pages/recherche.test.tsx web/src/pages/creer.test.tsx` → échec.
- [ ] **Step 3:** implémenter ; si l'entreprise est créée puis le contact refusé, le dire et présélectionner l'entreprise créée. L'activité utilise `FormulaireActivite` (tâche 6). La vue par défaut du CRM devient l'accueil.
- [ ] **Step 4:** succès ; `npm run verify`.
- [ ] **Step 5:** commit `web: accueil du CRM, recherche et création`.

### Task 10: Agenda et rendez-vous

**Files:** Create: `web/src/pages/rendezvous/{RendezVous,Detail}.tsx` · Modify: `web/src/pages/agenda/{Agenda,Grille,Actions,LigneTache,commun}.tsx`, `web/src/shell/Crm.tsx` · Delete: `web/src/pages/agenda/{Liste,Tableau}.tsx` · Test: `web/src/pages/agenda.test.tsx`, `web/src/pages/rendezvous.test.tsx`

**Interfaces — Consumes:** `Semaine` (avec `lie`), `RendezVousDetail`, `Panneau` de `captures` (compte rendu).

- [ ] **Step 1: Tests** : vues « Jour » et « Semaine » seulement ; aucun bloc ni tâche dans la grille même si `data.blocs` n'est pas vide ; rendez-vous lié = lien vers `adresse('rendez-vous', id)`, non lié = texte ; actions : retard, jours, « fait », report à une date choisie, « Tout reporter à aujourd'hui » (confirmation dans la page, sans `confirm()`) ; détail : onglets Préparation, Compte rendu, Liens ; Compte rendu ouvre le parcours existant avec les notes déjà prises ; identifiant inconnu → « Fiche inconnue. ».
- [ ] **Step 2:** `npx vitest run web/src/pages/agenda.test.tsx web/src/pages/rendezvous.test.tsx` → échec.
- [ ] **Step 3:** implémenter ; retirer `draggable` et `zone`.
- [ ] **Step 4:** succès ; `compte-rendu.test.tsx` toujours vert ; `npm run verify`.
- [ ] **Step 5:** commit `web: agenda des rendez-vous et détail`.

### Task 11: Secrétaire de direction

**Files:** Create: `web/src/pages/secretaire/{Suite,Ventes,Attention}.tsx` · Modify: `web/src/pages/secretaire/{Secretaire,EnTete,Maintenant}.tsx`, `src/crm/journee.ts` · Delete: `web/src/pages/secretaire/{Frise,Colonne}.tsx` · Test: `src/crm/journee.test.ts`, `web/src/pages/{secretaire,relances,sequence,captures}.test.tsx`

**Interfaces — Consumes:** `GET /api/crm/accueil`, champ `indicateurs` (« Mes ventes »).

**Interfaces — Produces:** `Journee` gagne `sansActivite: { id: string; titre: string; organisation: string | null }[]` (opportunités ouvertes sans tâche ouverte) et `aCompteRendu: { id: string; titre: string }[]` (rendez-vous du jour terminés, liés à une fiche, sans compte rendu). `aVenir` reste (utilisé par le mode « terminée »).

Disposition : spec § 7 ; deux colonnes. « Enchaîner les relances » = `Lancer` du `Bandeau` ; « Ventiler le surplus » = `Ventilation` ; la file reste dépliable. « Voir l'agenda » → `adresse('agenda')`.

- [ ] **Step 1: Tests**
  - les deux nouveaux champs de la journée (rendez-vous annulé ou déjà rendu exclu).
  - « La suite de ma journée » : ordre chronologique, sans l'élément courant ; « Fait » et « Reporter » sur les activités ; « Préparer » sur un rendez-vous ; « Ne rentre pas aujourd'hui » et « Fait aujourd'hui » repliés.
  - ni frise horaire, ni « Ensuite », ni « Les 7 prochains jours ».
  - chaque mode existant garde ses actions ; en rendez-vous et après : file, relances et ventilation masquées ; en plage protégée : lancement désactivé.
  - Espace et R inchangés ; « Ouvrir la fiche » mène à `adresse('entreprises', id)`.
- [ ] **Step 2:** `npx vitest run src/crm/journee.test.ts web/src/pages/secretaire.test.tsx` → échec.
- [ ] **Step 3:** implémenter ; adapter les tests des relances, de la séquence et des captures aux nouveaux emplacements sans retirer de cas.
- [ ] **Step 4:** succès ; `npm run verify`.
- [ ] **Step 5:** commit `web: secrétaire de direction réorganisée`.

### Task 12: Démonstration, nettoyage et vérification

**Files:** Modify: `src/demo.ts`, `src/demo.test.ts`, `web/src/theme.css`, `src/api/routes.ts`, `src/crm/lectures.ts`, `README.md`, `docs/EXPLOITATION.md`

- [ ] **Step 1: Tests** de la démonstration : au moins une entreprise avec deux contacts et deux opportunités ; une opportunité gagnée, une perdue ; un contact sans entreprise ; des probabilités d'étape non nulles ; un rendez-vous lié.
- [ ] **Step 2:** `npx vitest run src/demo.test.ts` → échec ; compléter `demo.ts` ; succès.
- [ ] **Step 3:** passer le panneau de compte rendu de `/api/organisations` à `/api/entreprises`, puis supprimer les routes `/api/pipeline` et `/api/organisations` (lectures), la fonction `pipeline`, le filtre `client` et les styles morts. `listeOrganisations` reste : la journée et l'accueil l'utilisent. Les écritures `PATCH /api/organisations/:id` restent.
- [ ] **Step 4:** `grep -rniE "\b(clients?|organisations?|affaires?|prospects?)\b" web/src --include=*.tsx` : aucun texte affiché ne reste (identifiants et routes admis).
- [ ] **Step 5:** `npm run verify` vert.
- [ ] **Step 6:** démonstration sur une base vide (projet compose distinct, fichier d'environnement factice, sans lire `.env`) ; dans le navigateur, dérouler le « Terminé quand » de la spec § 10 à 1440 px puis 1280 px, et une largeur de 400 px pour le défilement. Noter dans la description de la PR ce qui n'a pas été essayé (HubSpot et Google réels).
- [ ] **Step 7:** commit `démonstration et documentation de la nouvelle interface`.
