# Radar, priorité et attribution (étape 2) — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ajouter le Radar, la priorité saisie à la main, l'apporteur et le gestionnaire, l'auteur des passages d'étape, « Mes ventes comptées » et une rubrique Contributions.

**Architecture:** une migration (trois tables locales), des règles pures, des lectures ajoutées aux assembleurs de l'étape 1, des écritures locales sans HubSpot ; l'écriture d'étape HubSpot enregistre en plus son auteur. L'interface reprend les composants de l'étape 1.

**Tech Stack:** celle de l'étape 1. Aucune nouvelle dépendance.

**Spec:** `docs/superpowers/specs/2026-12-01-radar-attribution-design.md`

## Global Constraints

- Dépôt **public** : `CLAUDE.md` et `docs/REGLES-CONFIDENTIALITE.md` s'appliquent. Aucun nom de personne, aucun objectif de ventes dans le code ni les tests : noms fictifs, `OBJECTIF_VENTES` lu de l'environnement (valeur factice dans `.env.example`).
- Rien de nouveau n'est écrit dans HubSpot ; le changement d'étape garde son double verrou et n'enregistre un passage que si l'écriture est réelle.
- Migration en TypeScript (`src/db/migrations/0006_*.ts`), jamais de fichier `*.sql`.
- Vocabulaire à l'écran : « opportunité », « entreprise », « activité », « Radar », « apporteur », « gestionnaire ». Jamais « client » ni « prospect ».
- Charte actuelle, utilisable dès 1280 px sans défilement horizontal de page.
- Branche `feat/radar-attribution` ; chaque tâche finit par `npm run verify` vert puis un commit au message technique.

## Review Focus

1. Fiche sans profil, profil désactivé ou supprimé : apporteur et gestionnaire s'affichent « Non attribué », aucun écran ne casse (tâches 3, 6).
2. Vente gagnée dont le profil est apporteur **et** gestionnaire : comptée une seule fois ; apporteur seul ou gestionnaire seul : comptée (tâches 2, 4).
3. Entreprise ou contact au Radar qui reçoit un rendez-vous lié : passe dans le pipeline sans action (tâches 2, 4).
4. Écriture d'étape refusée ou simulée : aucun passage enregistré (tâche 3).
5. Priorité ou étiquette posée sur une fiche inconnue ou d'un type inconnu : 404 / 400, rien d'écrit (tâche 3).

## Structure

```
src/db/migrations/0006_radar.ts · src/db/schema.ts
src/crm/{radar,attribution}.ts    règles pures
src/crm/suivis.ts                 lectures et écritures locales (profils, suivis, passages)
src/api/crm.ts                    routes ajoutées
web/src/pages/radar/{Profil,Suivi,Priorite,Contributions}.tsx
web/src/pages/cycle/{Frise,Colonnes,Cycle}.tsx
```

---

### Task 1: Migration, schéma, objectif

**Files:** Create: `src/db/migrations/0006_radar.ts` · Modify: `src/db/migrations/index.ts`, `src/db/schema.ts`, `src/config.ts`, `.env.example`, `compose.yaml` · Test: `src/db/db.test.ts`, `src/config.test.ts`

**Interfaces — Produces:** tables `profils (id uuid, nom text, actif boolean, created_at)`, `suivis (cible text, cible_id uuid, etape_radar text null, priorite text null, apporteur_id uuid null, gestionnaire_id uuid null, PRIMARY KEY (cible, cible_id))`, `passages (id uuid, opportunite_id uuid, etape text, auteur_id uuid null, at timestamptz)` ; `Config.objectifVentes: number | null`.

- [ ] **Step 1: Tests** : le test existant « schéma et migrations s'accordent » couvre les nouvelles tables ; `loadConfig({..., OBJECTIF_VENTES: '10'}).objectifVentes` vaut `10`, vide ou absent → `null`, `'abc'` → erreur « Configuration invalide ».
- [ ] **Step 2:** `npx vitest run src/db/db.test.ts src/config.test.ts` → échec.
- [ ] **Step 3:** écrire la migration (contraintes `CHECK` sur `cible`, `etape_radar` ∈ `a_enrichir|pret|contacte|repondu`, `priorite` ∈ `haute|moyenne|basse`), le schéma Drizzle, la variable (aussi dans `compose.yaml` et `.env.example` avec la valeur factice `10`).
- [ ] **Step 4:** succès ; `npm run verify`.
- [ ] **Step 5:** commit `db: profils, suivis et passages d'étape`.

### Task 2: Règles du Radar et de l'attribution

**Files:** Create: `src/crm/radar.ts`, `src/crm/attribution.ts` · Test: un `*.test.ts` à côté de chacun

**Interfaces — Produces:**

```ts
// radar.ts
export type EtapeRadar = 'a_enrichir' | 'pret' | 'contacte' | 'repondu';
export const SOUS_ETAPES: { id: EtapeRadar; label: string }[];   // À enrichir, Prêts à contacter, Contactés, Ont répondu
export function auRadar(f: { clos: 'gagne' | 'perdu' | null; horsPipeline: boolean; aRendezVous: boolean } | { type: 'entreprise' | 'contact'; aRendezVous: boolean; aGagne: boolean }): boolean;
export const etapeRadarDe: (valeur: EtapeRadar | null) => EtapeRadar;   // nul → 'a_enrichir'
// attribution.ts
export type Attribution = { apporteur: string | null; gestionnaire: string | null; herite: boolean };
export function attribution(f: { propre: { apporteur: string | null; gestionnaire: string | null }; contact?: string | null; entreprise?: string | null }): Attribution; // apporteur : propre, sinon contact, sinon entreprise ; gestionnaire jamais hérité
export function venteComptee(e: { clos: 'gagne' | 'perdu' | null; apporteur: string | null; gestionnaire: string | null }, profil: string): boolean;
```

- [ ] **Step 1: Tests** : opportunité ouverte sans rendez-vous → Radar ; avec rendez-vous, clôturée ou hors pipeline → non ; entreprise sans rendez-vous ni gain → Radar, avec gain → non ; `etapeRadarDe(null)` → `'a_enrichir'` ; héritage de l'apporteur (propre > contact > entreprise), gestionnaire non hérité, `herite` vrai quand l'apporteur vient du contact ou de l'entreprise ; `venteComptee` : gagnée + apporteur seul → vrai, gestionnaire seul → vrai, les deux → vrai, autre profil → faux, perdue → faux, `profil` vide → faux.
- [ ] **Step 2:** `npx vitest run src/crm/radar.test.ts src/crm/attribution.test.ts` → échec.
- [ ] **Step 3:** modules purs, sans base.
- [ ] **Step 4:** succès ; `npm run verify`.
- [ ] **Step 5:** commit `crm: règles du Radar et de l'attribution`.

### Task 3: Profils, suivis et passages côté serveur

**Files:** Create: `src/crm/suivis.ts` · Modify: `src/api/crm.ts`, `src/api/routes.ts` (route d'étape), `src/crm/fiches.ts` · Test: `src/api/crm.test.ts`

**Interfaces — Consumes:** tâches 1 et 2. **Produces:**

```ts
export type Profil = { id: string; nom: string; actif: boolean };
export type SuiviVue = { etapeRadar: EtapeRadar | null; priorite: 'haute'|'moyenne'|'basse'|null;
  apporteur: Profil | null; gestionnaire: Profil | null; apporteurHerite: boolean; auRadar: boolean };
// FicheCommune gagne `suivi: SuiviVue` ; LigneEntreprise/LigneContact/LigneOpportunite gagnent `priorite` et `auRadar`.
```

Routes : `GET /api/profils`, `POST /api/profils {nom}`, `PATCH /api/profils/:id {nom?, actif?}`, `PUT /api/suivis/:type/:id {etapeRadar?, priorite?, apporteurId?, gestionnaireId?}` (`null` efface) ; `POST /api/affaires/:id/etape` accepte `auteurId` facultatif (profil existant, sinon 400) et, **seulement si l'écriture HubSpot est réelle**, ajoute une ligne à `passages`.

- [ ] **Step 1: Tests**
  - profil : création (nom vide → 400, doublon de nom insensible à la casse → 409), désactivation ; un profil désactivé reste affiché sur les fiches qui l'ont.
  - `PUT /api/suivis` : type inconnu → 400, fiche inconnue → 404, profil inconnu → 400, valeur `null` efface, réponse = `SuiviVue`.
  - fiche d'opportunité : apporteur hérité du contact puis de l'entreprise (`apporteurHerite: true`), propre l'emporte.
  - fiche sans suivi : `{etapeRadar: null, priorite: null, apporteur: null, gestionnaire: null, auRadar}`.
  - `auRadar` vrai pour une opportunité ouverte sans rendez-vous lié à elle, à son entreprise ou à son contact ; devient faux dès qu'un rendez-vous est lié (via `rdv_affaires`, `rdv_entreprises` ou `rdv_contacts`).
  - passage : verrou fermé → aucune ligne ; verrou ouvert → une ligne avec `auteurId` ; écriture refusée par HubSpot (502) → aucune ligne ; `auteurId` inconnu → 400, aucun appel HubSpot.
- [ ] **Step 2:** `npx vitest run src/api/crm.test.ts` → échec.
- [ ] **Step 3:** implémenter `suivis.ts` (lectures sur `charger`, écritures `onConflictDoUpdate`) et brancher les champs dans les assembleurs.
- [ ] **Step 4:** succès ; `npm run verify`.
- [ ] **Step 5:** commit `crm: profils, suivis et passages d'étape`.

### Task 4: Accueil, cycle et contributions côté serveur

**Files:** Modify: `src/crm/accueil.ts`, `src/api/crm.ts` · Create: `src/crm/contributions.ts` · Test: `src/api/crm.test.ts`

**Interfaces — Produces:** `Accueil` gagne `radar: { total: number; sousEtapes: { id: EtapeRadar; label: string; nombre: number }[] }` et `indicateurs.ventesComptees: { comptees: number; objectif: number | null } | null` (nul sans profil) ; `GET /api/crm/accueil?profil=<id>` ; `GET /api/contributions` → `{ profil: Profil; apportees: number; gerees: number; ventes: number; passages: number }[]`.

- [ ] **Step 1: Tests**
  - `radar.total` compte les fiches au Radar (opportunités, entreprises et contacts sans rendez-vous, sans doublon entre une opportunité et son entreprise : une entreprise qui a une opportunité ouverte n'est pas comptée à part) ; `sousEtapes` en suit l'ordre et range les fiches sans étiquette dans « À enrichir ».
  - `ventesComptees` : gagnée apportée seule, gérée seule, les deux (1), perdue (0), autre profil (0) ; `objectif` vient de la configuration, `null` s'il est absent ; sans `profil` → `null`.
  - contributions : une ligne par profil actif, y compris à zéro ; `passages` compte les lignes de `passages` du profil.
- [ ] **Step 2:** échec ; **Step 3:** implémenter ; **Step 4:** `npm run verify` ; **Step 5:** commit `crm: Radar, ventes comptées et contributions`.

### Task 5: Frise et cycle avec le Radar

**Files:** Modify: `web/src/pages/cycle/{Frise,Colonnes,Cycle}.tsx`, `web/src/pages/accueil/{Accueil,Indicateurs}.tsx`, `web/src/theme.css` · Test: `web/src/pages/{pipeline,accueil}.test.tsx`

- [ ] **Step 1: Tests** : la frise montre « Radar · n sans rendez-vous » à gauche avec ses quatre sous-étapes et leur nombre, puis « 1er rendez-vous », le pipeline et l'issue ; un clic sur une sous-étape la marque ; le cycle affiche les colonnes du Radar avant celles du pipeline (fond bleu clair) ; déposer une carte sur une sous-étape appelle `PUT /api/suivis/…` ; indicateurs de l'accueil : pipeline ouvert, prévision pondérée, « Mes ventes comptées n / objectif » (« n / — » sans objectif, « — » sans profil), « Radar n ont répondu ».
- [ ] **Step 2–5:** échec, implémenter, `npm run verify`, commit `web: le Radar dans la frise et le cycle`.

### Task 6: Profil courant, fiche et priorité

**Files:** Create: `web/src/pages/radar/{Profil,Suivi,Priorite}.tsx` · Modify: `web/src/shell/Crm.tsx`, `web/src/pages/fiche/Vue.tsx`, `web/src/pages/cycle/Carte.tsx`, `web/src/pages/listes/*.tsx`, `web/src/pages/accueil/ATraiter.tsx`, `web/src/api.ts` · Test: `web/src/pages/radar.test.tsx`

**Interfaces — Produces:** `useProfil(): { courant: string | null; choisir(id: string | null): void }` (stocké dans le navigateur, tolère un stockage absent) ; `Priorite({ valeur })` (barres et mot).

- [ ] **Step 1: Tests** : sélecteur « Je suis » dans l'en-tête (profils actifs, « Aucun »), choix gardé au rechargement, stockage indisponible sans erreur ; création d'un profil depuis le sélecteur (nom vide refusé) ; bloc Suivi de la fiche : priorité, étiquette Radar (fiches au Radar seulement), apporteur et gestionnaire, « Non attribué », mention « hérité » ; chaque champ envoie `PUT /api/suivis/<type>/<id>` et un message d'erreur laisse la saisie ; un changement d'étape envoie `auteurId` du profil courant ; barres de priorité sur cartes, listes et lignes de « À traiter » (aucune barre sans priorité).
- [ ] **Step 2–5:** échec, implémenter, `npm run verify`, commit `web: profils, priorité et attribution sur les fiches`.

### Task 7: Contributions

**Files:** Create: `web/src/pages/radar/Contributions.tsx` · Modify: `web/src/route.ts`, `web/src/shell/Crm.tsx` · Test: `web/src/pages/contributions.test.tsx`, `web/src/route.test.ts`

- [ ] **Step 1: Tests** : `lireRoute('#/crm/contributions')` → vue `contributions` ; rubrique « Contributions » dans les onglets ; le tableau liste un profil par ligne (apportées, gérées, ventes comptées, passages) ; liste vide : « Aucun profil. Créez-en depuis « Je suis ». ».
- [ ] **Step 2–5:** échec, implémenter, `npm run verify`, commit `web: contributions`.

### Task 8: Démonstration, documentation, vérification

**Files:** Modify: `src/demo.ts`, `src/demo.test.ts`, `README.md`, `docs/EXPLOITATION.md`

- [ ] **Step 1: Tests** de la démonstration : au moins deux profils fictifs ; une fiche à chaque sous-étape du Radar ; des priorités variées ; une vente apportée seulement et une gérée seulement ; un rendez-vous lié sort une fiche du Radar.
- [ ] **Step 2:** échec ; compléter `demo.ts` (noms fictifs, `@example.com`) ; succès.
- [ ] **Step 3:** documenter `OBJECTIF_VENTES` et les profils dans `EXPLOITATION.md` ; `grep` du vocabulaire (« client », « prospect ») sur `web/src` : aucun texte affiché.
- [ ] **Step 4:** `npm run verify` vert.
- [ ] **Step 5:** démonstration sur une base vide (projet compose distinct, fichier d'environnement factice) ; dérouler le « Terminé quand » de la spec § 8 ; noter ce qui n'a pas été essayé dans la PR.
- [ ] **Step 6:** commit `démonstration et documentation du Radar et de l'attribution`.
