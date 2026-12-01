# Lot 2 « Agenda et Secrétaire de direction » — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** afficher la journée complète, avec les tâches placées entre les rendez-vous, « Fait » et « Reporter » vers HubSpot, les blocs écrits dans un agenda Google séparé, et la section Agenda.

**Architecture:** l'application du lot 1 reçoit un connecteur Google Agenda (lecture de l'agenda principal, écriture dans un agenda créé par elle), un module de planification fait de fonctions pures, deux lectures d'API et deux écrans. Aucune nouvelle dépendance.

**Tech Stack:** celle du lot 1 (Node 24, TypeScript, Fastify, drizzle-orm, React, Vitest, PostgreSQL jetable).

**Spec:** `docs/superpowers/specs/2026-11-30-crm-eausee-design.md` (§ 6 à 11)

## Global Constraints

- Dépôt **public** : `CLAUDE.md` et `docs/REGLES-CONFIDENTIALITE.md` s'appliquent. Données fictives ; jamais `--no-verify` ; tout ajout à `.confidentiality-allowlist` est justifié dans la PR.
- Aucun fichier `*.sql`. Aucun appel d'envoi de mail. **Aucune invitation** : un événement écrit n'a jamais d'invités.
- Droits Google demandés, et eux seuls : `https://www.googleapis.com/auth/calendar.readonly` et `https://www.googleapis.com/auth/calendar.app.created`. L'agenda principal est en lecture seule.
- Écritures réelles (HubSpot **et** Google) sous le double verrou du lot 1 ; fermé : simulation annoncée, rien n'est écrit.
- Les plages, durées et heures viennent d'un fichier privé `config/local/planning.json` (ignoré par Git). Les valeurs du dépôt sont des **exemples**.
- Fuseau `Europe/Paris`. Toute règle reçoit l'heure en paramètre (horloge injectée).
- Priorités de placement, dans cet ordre : retard, priorité (haute, moyenne, basse, aucune), échéance, identifiant.
- Aucun bloc dans une plage protégée, la pause ou le bilan.
- Écran Secrétaire en 1920 × 1080 sans défilement de page ; thème du lot 1.
- Nouvelles variables, ajoutées à `.env.example` avec des valeurs factices : `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `CLE_CHIFFREMENT`, `AGENDA_SECONDAIRE_NOM` (`Secrétaire`), `AGENDA_INTERVAL_SECONDS` (180), `PLANNING_FICHIER`.
- Branche `feat/lot-2-agenda-secretaire` ; chaque tâche finit par `npm run verify` vert puis un commit technique.

## Hors de ce lot

Sons, voix, capture et dictée, comptes rendus structurés, « À faire maintenant » et ventilation, brouillons Gmail, résumé du matin, revue de semaine, démarrage automatique (lots 3 et 4). Les raccourcis actifs sont `Espace` (fait) et `R` (reporter).

## Review Focus

1. Événement sur la journée, à cheval sur minuit, refusé ou « disponible » : il ne bloque pas à tort le plan (tâches 3 et 6).
2. Changement d'heure : un bloc placé à 9 h reste à 9 h à Paris (tâche 1).
3. Accès Google expiré ou révoqué : message « reconnecter », derniers rendez-vous affichés avec leur heure, plan toujours calculé (tâches 5, 6 et 9).
4. Rendez-vous ajouté pendant un bloc : le plan se recalcule et l'agenda séparé suit, sans doublon (tâches 2 et 8).
5. « Fait » verrous fermés, HubSpot en panne, ou synchro en cours au même moment : la tâche reste ouverte avec un message dans les deux premiers cas, et ne réapparaît pas dans le troisième (tâche 7).

## Décisions de ce plan (à corriger si besoin)

- Jours ouvrés : lundi à vendredi ; les jours fériés ne sont pas gérés.
- L'application **crée** l'agenda séparé (le droit demandé ne permet d'écrire que dans les siens). Un agenda de même nom créé à la main n'est pas réutilisé.
- Le jeton Google est chiffré en base (AES-256-GCM, clé `CLE_CHIFFREMENT`).
- Seuls les blocs du jour sont écrits dans Google.
- Un seul réglage à l'écran, renommé « Écritures réelles », ouvre HubSpot et Google.

## Structure

```
src/planification/{temps,reglage,placement,mode}.ts
src/connecteurs/google/{oauth,jetons,client,agenda,ecriture}.ts
src/crm/{journee,agenda}.ts · src/db/migrations/0003_agenda.ts · src/demo.ts
web/src/pages/secretaire/{Secretaire,EnTete,Frise,Maintenant,Colonne}.tsx
web/src/pages/agenda/{Agenda,Grille,Actions,Liste,Tableau}.tsx
config/planning.exemple.json
```

---

### Task 1: Heure de Paris et réglage de la journée

**Files:** Create: `src/planification/{temps,reglage}.ts`, `config/planning.exemple.json` · Modify: `src/config.ts`, `.env.example` · Test: `temps.test.ts`, `reglage.test.ts`

**Interfaces — Produces:**
- `type Minutes = number` (minutes depuis minuit à Paris) ; `type Plage = { debut: Minutes; fin: Minutes }`
- `minutesParis(d: Date): Minutes` ; `instantParis(jour: string, m: Minutes): Date` ; `plusJours(jour: string, n: number): string` ; `estOuvre(jour: string): boolean` ; `prochainOuvre(jour: string): string` (strictement après)
- `type Reglage = { plages: Plage[]; protegees: Plage[]; pause: Plage; bilan: Plage; durees: { appel: number; email: number; tache: number }; margeApresRdv: number; heureReport: Minutes; finDeRdv: number; sons: Plage }`
- `lireReglage(brut: unknown): Reglage` (heures écrites `"HH:MM"`) ; `chargerReglage(chemin: string | null): Reglage` (sans chemin : l'exemple ; fichier illisible ou invalide : erreur nommant le champ)
- `Config` gagne `google: { clientId: string | null; clientSecret: string | null; agendaNom: string; intervalSec: number }`, `cleChiffrement: string | null`, `planningFichier: string | null`

- [ ] **Step 1: tests**

```ts
it('garde 9 h à Paris de part et d’autre du changement d’heure', () => {
  expect(instantParis('2027-03-26', 540).toISOString()).toBe('2027-03-26T08:00:00.000Z');
  expect(instantParis('2027-03-29', 540).toISOString()).toBe('2027-03-29T07:00:00.000Z');
  expect(minutesParis(new Date('2027-03-29T07:00:00Z'))).toBe(540);
});
it('saute le week-end', () => expect(prochainOuvre('2026-12-04')).toBe('2026-12-07'));
it('refuse une plage inversée en la nommant', () => expect(() => lireReglage({ ...exemple, pause: ['13:30', '13:00'] })).toThrow('pause'));
it('lit le fichier d’exemple');
```
  Exemple : plages `09:00–12:30` et `13:30–17:30`, protégée `09:00–09:30`, pause `12:30–13:30`, bilan `17:15–17:30`, durées 20/15/30, marge 5, report `09:30`, fin de rendez-vous 10, sons `08:45–18:30`.
- [ ] **Step 2–4:** échec, implémentation, `npm run verify`, commit `planification: heure de Paris et réglage`.

### Task 2: Placement des tâches

**Files:** Create: `src/planification/placement.ts` · Test: `placement.test.ts`

**Interfaces — Consumes:** `Reglage`, `Plage`. **Produces:**
- `type Element = { id: string; titre: string; type: 'appel' | 'email' | 'tache'; priorite: 'haute' | 'moyenne' | 'basse' | null; echeanceJour: string | null; dureeMinutes: number | null }`
- `type Bloc = { tacheId: string; debut: Minutes; fin: Minutes }`
- `planifier(e: { jour: string; depuis: Minutes; rdv: Plage[]; elements: Element[]; reglage: Reglage; figes: Bloc[] }): { blocs: Bloc[]; nonPlaces: Element[] }`

**Règles :** temps libre = plages moins protégées, pause, bilan, rendez-vous prolongés de la marge, blocs figés, et tout ce qui précède `depuis`. Chaque élément, dans l'ordre des priorités, prend le premier intervalle assez long (durée propre, sinon celle du type) ; sinon il est non placé. Un jour non ouvré ne place rien. Les blocs figés sont rendus tels quels.

- [ ] **Step 1: tests** : ordre retard → priorité → échéance → identifiant ; rien dans protégée, pause, bilan ; marge de 5 min après un rendez-vous ; rendez-vous qui se chevauchent fusionnés ; un élément trop long est non placé et un plus court prend l'intervalle ; rien avant `depuis` ; bloc figé conservé et jamais recouvert ; durée propre prioritaire ; week-end : tout non placé ; rendez-vous ajouté sur un bloc futur : le bloc est déplacé.
- [ ] **Step 2–4:** échec, implémentation, `npm run verify`, commit `planification: placement`.

### Task 3: Mode de l'écran et report

**Files:** Create: `src/planification/mode.ts` · Test: `mode.test.ts`

**Interfaces — Produces:**
- `type Mode = 'avant' | 'fond' | 'bloc' | 'rdv' | 'fin' | 'libre' | 'pause' | 'bilan' | 'terminee'`
- `type Rdv = { id: string; titre: string; debut: Minutes; fin: Minutes }`
- `modeEcran(e: { maintenant: Minutes; rdv: Rdv[]; blocs: Bloc[]; reglage: Reglage }): { mode: Mode; courant: { genre: 'rdv' | 'bloc' | 'plage'; id: string | null; fin: Minutes } | null }`
- `dateReport(jour: string, reglage: Reglage): Date` (prochain jour ouvré à l'heure de report)
- `bornesDuJour(rdv: { debut: Date; fin: Date; journeeEntiere: boolean; refuse: boolean; disponible: boolean }[], jour: string): Plage[]`

**Priorité des modes :** avant la première plage `avant` ; après la dernière `terminee` ; puis `rdv`, `fin` (jusqu'à `finDeRdv` minutes après un rendez-vous), `bilan`, `pause`, `fond`, `bloc`, `libre`. Un rendez-vous hors plages reste un `rdv`.

- [ ] **Step 1: tests** : un cas par mode et par bascule exacte (début inclus, fin exclue) ; rendez-vous enchaînés : `rdv` l'emporte sur `fin` ; `dateReport('2026-12-04', …)` = lundi 7 à 9 h 30 de Paris ; `bornesDuJour` ignore journée entière, refusé et disponible, et coupe un événement à cheval sur minuit aux bornes du jour.
- [ ] **Step 2–4:** échec, implémentation, `npm run verify`, commit `planification: modes et report`.

### Task 4: Tables de l'agenda

**Files:** Create: `src/db/migrations/0003_agenda.ts` · Modify: `src/db/{schema.ts,migrations/index.ts}`, `src/db/db.test.ts`

**Interfaces — Produces:** tables
- `rendezVous` (colonnes communes ; event_id* unique, titre, debut, fin, journee_entiere, refuse, disponible, lieu, lien_visio, participants jsonb, statut (`a_venir`, `annule`), tri, compte_rendu, compte_rendu_at)
- `rdvContacts`, `rdvEntreprises`, `rdvAffaires`, `rdvLiens` (liaisons du modèle partagé)
- `blocsPlan` (tache_id*, jour*, debut*, fin*, event_id) unique (tache_id, jour)
- `jetons` (fournisseur clé, secret chiffré, compte, maj_le)
- Déclencheurs : mêmes règles que le lot 1 ; les suppressions de `rendez_vous` sont tracées (`objet` = `rendez_vous`).

- [ ] **Step 1: tests** : le test schéma/colonnes passe de 14 à 21 tables ; `une suppression de rendez-vous est tracée` ; `une liaison de rendez-vous touche le rendez-vous` ; migration rejouable sur une base du lot 1.
- [ ] **Step 2–4:** échec, implémentation, `npm run verify`, commit `base: tables de l'agenda`.

### Task 5: Connexion Google

**Files:** Create: `src/connecteurs/google/{oauth,jetons,client}.ts`, `test/faux-google.ts` · Modify: `src/api/routes.ts`, `src/app.ts` · Test: `google.test.ts`

**Interfaces — Produces:**
- `PORTEES: string[]` (les deux droits des contraintes)
- `adresseAutorisation(e: { clientId: string; retour: string; etat: string; defi: string }): string` (`access_type=offline`, `prompt=consent`, PKCE S256)
- `chiffrer(texte: string, cle: string): string` ; `dechiffrer(secret: string, cle: string): string` ; `lireJeton(db, cle)`, `ecrireJeton(db, cle, jeton)`
- `class GoogleError extends Error { status: number; reconnexion: boolean }`
- `type GoogleClient = { request<T>(method: string, url: string, body?: unknown): Promise<T> }` ; `createGoogleClient(e: { clientId; clientSecret; lireRafraichissement: () => Promise<string | null>; fetch?; now? }): GoogleClient`
- `fauxGoogle(donnees?)` : `{ fetch, appels, evenements(agendaId), echouer(prefixe, statut), revoquer() }`
- Routes : `GET /api/google/connexion` (redirige), `GET /api/google/retour` (vérifie l'état, échange le code, enregistre)

**Règles :** `retour` = `http://localhost:<port>/api/google/retour`. L'état est à usage unique et expire après 10 minutes. Jeton d'accès gardé en mémoire et renouvelé avant expiration ; `invalid_grant` → `reconnexion: true`. Aucun secret dans un message ou un journal.

- [ ] **Step 1: tests** : adresse avec les deux droits exactement ; chiffrement réversible, deux chiffrés différents, clé fausse refusée ; clé absente : connexion refusée avec un message ; état inconnu, rejoué ou expiré → 400 sans appel ; retour valide : jeton chiffré en base ; accès renouvelé une seule fois pour deux requêtes ; `invalid_grant` → `reconnexion` ; message sans secret.
- [ ] **Step 2–4:** échec, implémentation, `npm run verify`, commit `google: connexion`.

### Task 6: Lecture de l'agenda

**Files:** Create: `src/connecteurs/google/agenda.ts` · Modify: `src/server.ts`, `src/api/routes.ts` · Test: `agenda.test.ts`, `src/api/routes.test.ts`

**Interfaces — Produces:**
- `syncAgenda(db: Db, client: GoogleClient, opts: { now?: () => Date }): Promise<{ lus: number; erreurs: string[] }>`
- `EtatSource.source` devient `'hubspot' | 'google'` ; `/api/etat` renvoie les deux, **chacune lue par son nom** (le lot 1 lit la première ligne de la table).

**Règles :** agenda `primary`, de J−7 à J+21, `singleEvents=true`, pagination par `nextPageToken`. Un événement disparu ou annulé dans la fenêtre passe `annule` (jamais supprimé). `refuse` si la réponse du compte est `declined` ; `disponible` si `transparency = transparent`. Participants rapprochés par adresse (`contact_emails`) → `rdv_contacts`, `rdv_entreprises` ; les liaisons `rdv_liens` posées à la main restent. Échec : rien ne change, état `google` en erreur, dernier succès conservé.

- [ ] **Step 1: tests** : création, mise à jour, seconde lecture sans changement ; deux pages ; annulation ; journée entière, refusé, disponible marqués ; rapprochement par adresse sans casse ; liaison manuelle conservée ; 500 en page 2 : base intacte ; accès révoqué : message contenant `Reconnectez Google` ; état HubSpot inchangé par une erreur Google.
- [ ] **Step 2–4:** échec, implémentation (second planificateur), `npm run verify`, commit `google: lecture de l'agenda`.

### Task 7: Écritures des tâches

**Files:** Modify: `src/connecteurs/hubspot/{write,sync}.ts`, `src/api/routes.ts` · Test: `write.test.ts`, `sync.test.ts`, `routes.test.ts`

**Interfaces — Produces:** opérations ajoutées à `Operation` :
- `{ op: 'tache.terminer'; id: string }` → `hs_task_status = COMPLETED`
- `{ op: 'tache.planifier'; id: string; echeance: string }` → `hs_timestamp`
- `{ op: 'tache.creer'; titre: string; type: 'appel' | 'email' | 'tache'; echeance: string; entrepriseId?: string; contactId?: string }`
- Routes `POST /api/taches`, `POST /api/taches/:id/fait`, `POST /api/taches/:id/reporter` (corps `{ echeance? }` ; sans lui, `dateReport`)

**Règles :** comme au lot 1 (validation, verrou, écriture, copie locale). **Concurrence :** la synchro ne réécrit pas une fiche dont `updated_at` est postérieur au début de sa lecture.

- [ ] **Step 1: tests** : trois opérations (propriétés envoyées, copie locale, associations à la création) ; verrous fermés : zéro appel ; HubSpot 500 : tâche toujours ouverte ; titre vide ou date invalide refusés ; `reporter` sans date un vendredi → lundi à l'heure de report ; `une écriture pendant une synchro n'est pas annulée` (écrire entre la lecture et l'application, via le faux serveur).
- [ ] **Step 2–4:** échec, implémentation, `npm run verify`, commit `hubspot: écritures des tâches`.

### Task 8: Blocs dans l'agenda séparé

**Files:** Create: `src/connecteurs/google/ecriture.ts` · Test: `ecriture.test.ts`

**Interfaces — Consumes:** `Bloc`, `GoogleClient`, `blocsPlan`, `ecrituresReelles`. **Produces:**
- `agendaSecondaire(db, client, nom): Promise<string>` (identifiant mémorisé dans `reglages` ; recréé s'il a disparu)
- `ecrireBlocs(db, client, e: { jour: string; blocs: (Bloc & { titre: string })[]; nom: string; reel: boolean }): Promise<{ simulation: boolean; crees: number; modifies: number; retires: number }>`

**Règles :** événement identifié par `extendedProperties.private.tacheId` ; seules les différences sont envoyées ; jamais d'invités ni de notification ; jamais d'écriture dans `primary` ; un bloc passé n'est ni déplacé ni retiré.

- [ ] **Step 1: tests** : création puis second passage sans appel ; bloc déplacé : une seule modification ; tâche sortie du plan : événement retiré ; agenda supprimé : recréé ; verrous fermés : zéro écriture ; aucun corps ne contient `attendees` ; aucune écriture vers `primary` ; échec à mi-chemin puis nouveau passage : aucun doublon.
- [ ] **Step 2–4:** échec, implémentation (appelée après chaque calcul du plan, au plus une fois par minute), `npm run verify`, commit `google: blocs du plan`.

### Task 9: Lectures « journée » et « agenda »

**Files:** Create: `src/crm/{journee,agenda}.ts` · Modify: `src/api/routes.ts` · Test: `journee.test.ts`, `routes.test.ts`

**Interfaces — Produces:**
- `type TacheVue = { id; titre; type; priorite; domaine: string | null; echeance: string | null; fait: boolean; organisation: { id; nom } | null; contact: { nom; telephone; email } | null; contexte: { date: string; texte: string } | null }`
- `type Journee = { jour; maintenant: string; mode: Mode; reperes: { rdv; taches; retard }; prochain: { titre; debut: string } | null; elements: { genre: 'rdv' | 'bloc' | 'plage'; id: string | null; titre; debut: string; fin: string; domaine: string | null }[]; courant: { genre; id; titre; fin: string; tache: TacheVue | null; personnes: string[]; contexte } | null; suivants: Journee['elements']; relances: TacheVue[]; nonPlaces: TacheVue[]; aVenir: { jour; titres: string[] }[]; refroidissent: { id; nom; jours; rythme }[] }`
- `journee(db, e: { maintenant: Date; reglage: Reglage }): Promise<Journee>` · `semaine(db, e: { du: string; au: string; maintenant: Date }): Promise<{ rdv; taches: TacheVue[]; enRetard: TacheVue[]; blocs }>`
- Routes `GET /api/journee`, `GET /api/agenda?du=&au=`

**Règles :** entrent dans le plan les tâches ouvertes échues ce jour ou avant. `contexte` = dernière activité passée de l'organisation ou du contact. `suivants` = 4 éléments après maintenant. `aVenir` = 7 jours. Un bloc commencé et non terminé est figé (`blocsPlan`) ; une tâche faite libère son bloc. `domaine` = celui de l'organisation.

- [ ] **Step 1: tests** : journée complète sur un jeu fictif (modes, ordre, quatre suivants) ; rien en plage protégée ; bloc en cours conservé après ajout d'un rendez-vous ailleurs ; contexte joint à la relance ; tâche faite absente ; source Google en erreur : plan calculé avec les derniers rendez-vous ; `du` > `au` ou plus de 62 jours : 400.
- [ ] **Step 2–4:** échec, implémentation, `npm run verify`, commit `crm: journée et agenda`.

### Task 10: Écran Secrétaire

**Files:** Create: `web/src/pages/secretaire/*.tsx` · Modify: `web/src/App.tsx`, `theme.css`, `shell/Etat.tsx` · Test: `secretaire.test.tsx`, `shell.test.tsx`

**Interfaces — Consumes:** `Journee`, routes des tâches, `useDonnees`.

**Contenu :** en-tête (heure, date, prochain rendez-vous avec compte à rebours, repères, sources) ; frise ; « Maintenant » et « Ensuite » ; colonne relances, non placés, 7 jours, relations qui refroidissent. Relecture toutes les 30 s, heure mise à jour chaque seconde. En `rdv`, les colonnes latérales sont atténuées et la fiche est au centre. En `fin`, lien vers la fiche pour la note. En `bilan`, liste de ce qui glisse et `Confirmer les reports`. Section choisie par défaut : `secretaire`. Libellé du réglage : `Écritures réelles`. Bouton `Connecter Google` quand la source n'est pas connectée.

- [ ] **Step 1: tests** : un rendu par mode (titre attendu) ; compte à rebours ; `Fait` et `Reporter` appellent leur route, affichent `annonceEcriture` et relisent ; `Espace` et `R` agissent sur la tâche courante, sans effet dans un champ de saisie ni en répétition ; deux appuis rapides : un seul appel ; erreur : tâche conservée ; confirmation des reports : un appel par tâche, échecs comptés ; Google en erreur : message et heure.
- [ ] **Step 2–4:** échec, implémentation, `npm run verify`, contrôle navigateur à 1920 × 1080 sans défilement de page, commit `web: secrétaire de direction`.

### Task 11: Écran Agenda

**Files:** Create: `web/src/pages/agenda/*.tsx` · Modify: `web/src/App.tsx` · Test: `agenda.test.tsx`

**Contenu :** barre (précédent, suivant, `Aujourd’hui`, titre de semaine ISO, vues `Jour`, `Semaine`, `Liste`, `Tableau`, `Nouvelle tâche`) ; grille 8 h – 19 h des rendez-vous avec bande « Journée » et blocs masquables ; panneau `Mes actions` (retards, `Tout reporter à aujourd’hui` avec confirmation, groupes par jour, glisser-déposer).

- [ ] **Step 1: tests** : quatre vues ; navigation change `du`/`au` ; événements qui se chevauchent côte à côte ; blocs masquables ; glisser une tâche sur un jour appelle `reporter` avec la même heure ; même jour : aucun appel ; tout reporter demande confirmation ; création avec titre, type, jour ; simulation : rien ne bouge et le message s'affiche ; filtres du tableau.
- [ ] **Step 2–4:** échec, implémentation, `npm run verify`, contrôle navigateur à 1440 px et 375 px, commit `web: agenda`.

### Task 12: Démonstration, exploitation et recette

**Files:** Create: `src/demo.ts` · Modify: `package.json`, `compose.yaml`, `docs/EXPLOITATION.md`, `README.md` · Test: `demo.test.ts`

**Interfaces — Produces:** `chargerDemo(db: Db, jour: string): Promise<void>` ; commande `npm run demo:seed` (et `node dist/demo.js` dans le conteneur).

**Règles :** données fictives datées autour de `jour` (organisations, contacts, activités, affaires, tâches, rendez-vous). Refuse toute base non vide ou déjà synchronisée.

- [ ] **Step 1: tests** : la journée chargée contient au moins un rendez-vous, un bloc, une relance et un retard ; refus sur base non vide ; adresses `@example.com` et téléphones `06 39 98` uniquement.
- [ ] **Step 2–4:** échec, implémentation, `npm run verify`.
- [ ] **Step 5:** Compose : nouvelles variables, `./config/local` monté en lecture seule. `EXPLOITATION.md` : projet Google (application **interne** si le compte est Google Workspace ; en mode « test » externe l'accès expire après 7 jours), adresse de retour, clé `openssl rand -hex 32`, fichier de réglage, vérifications au premier branchement.
- [ ] **Step 6:** reconstruire la démonstration (`-p eausee-demo`, fichier de variables séparé), contrôler les écrans ; commit ; pousser et ouvrir la PR **après accord**.
- [ ] **Step 7 (avec le pilote, sur son poste) :** connexion Google réelle, comparaison d'une journée avec son agenda, puis, verrous ouverts, un « Fait », un « Reporter » et les blocs sur téléphone. Chaque écriture réelle est confirmée avant d'être lancée. Critère : à l'ouverture, la journée complète s'affiche, rien en plage protégée.
