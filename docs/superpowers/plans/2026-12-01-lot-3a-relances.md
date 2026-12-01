# Lot 3a « Relances » — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ajouter « À faire maintenant » à la Secrétaire : file de relances, traitement action par action avec mail préparé ou fiche d'appel, suite et report, ventilation annulable, brouillons Gmail.

**Architecture:** la file et la ventilation sont des fonctions pures sur les données déjà copiées de HubSpot ; les écritures passent par `executer` (double verrou du lot 1). Les textes viennent d'un fichier privé de modèles. Un connecteur Gmail lit les derniers échanges et crée des brouillons.

**Tech Stack:** celle des lots 1 et 2 (Node 24, TypeScript, Fastify, drizzle-orm, React, Vitest, PostgreSQL jetable). Aucune nouvelle dépendance.

**Spec:** `docs/superpowers/specs/2026-11-30-crm-eausee-design.md` (§ 5 à 10)

## Global Constraints

- Dépôt **public** : `CLAUDE.md` et `docs/REGLES-CONFIDENTIALITE.md` s'appliquent. Données fictives ; jamais `--no-verify` ; tout ajout à `.confidentiality-allowlist` est justifié dans la PR.
- Textes, délais et seuils commerciaux : lus du fichier privé `config/local/relances.json`. Le dépôt ne contient que des **exemples** fictifs.
- **Aucun appel d'envoi de mail**, aucune invitation. Un test le vérifie.
- Droits Google, et eux seuls : `calendar.readonly`, `calendar.app.created`, `gmail.readonly`, `gmail.compose`.
- Toute écriture HubSpot ou Gmail est sous le double verrou ; fermé : simulation annoncée, rien n'est écrit, rien n'est enregistré comme fait.
- Aucune suppression dans HubSpot. La synchro n'efface jamais une fiche.
- Fuseau `Europe/Paris` ; toute règle reçoit l'heure en paramètre. Aucun fichier `*.sql`.
- Mails Gmail lus à la demande, jamais enregistrés en base ni journalisés.
- Branche `feat/lot-3a-relances` ; chaque tâche finit par `npm run verify` vert puis un commit au message technique.

## Review Focus

1. Rendez-vous qui commence pendant une séquence ouverte : elle se masque sans perdre le texte saisi, et `Espace` / `R` n'agissent jamais sur la tâche cachée derrière (tâche 8).
2. File modifiée entre l'affichage et le clic (tâche faite ailleurs, synchro) : message, et aucune écriture sur une tâche que le pilote n'a pas vue (tâche 4).
3. Échec au milieu d'une conclusion (suite créée, clôture refusée) : un nouvel essai ne crée ni seconde tâche ni seconde note, et aucune relance ne disparaît (tâche 4).
4. Annulation d'une ventilation après qu'une tâche a été déplacée ou terminée dans HubSpot : elle n'est pas touchée, et c'est dit (tâche 5).
5. Contact sans adresse, adresse mal formée, retour à la ligne dans l'objet : pas de brouillon, aucun en-tête injecté (tâche 6).

## Décisions de ce plan (à corriger si besoin)

- **File** : une ligne par organisation. Quatre origines : `En retard`, `Relance du jour`, `Relation qui refroidit`, `Affaire sans activité`. Les deux dernières ne concernent que les organisations sans aucune tâche ouverte.
- **Ordre** : retards récents (le plus ancien d'abord), tâches du jour (par priorité), relations qui refroidissent, affaires sans activité, puis retards anciens (seuil réglable).
- Les tâches de tout type entrent dans la file (comme dans l'OS d'origine).
- Avec `HUBSPOT_PROPRIETAIRE_ID`, la file écarte les tâches d'un autre utilisateur du portail ; les tâches sans propriétaire restent. La Secrétaire et l'Agenda ne changent pas.
- **Pas pertinent** reste dans l'application et vise l'état présent : une nouvelle tâche ou un nouvel échange fait revenir l'organisation. Rien ne change dans HubSpot.
- **Passer** ne s'enregistre pas.
- Un appel **joint** écrit une note `Appel : échange fait` ; `Pas de réponse` et `Message laissé` n'écrivent pas de note.
- La suite est créée **avant** la clôture des tâches.
- **Reporter** une action sans tâche en crée une à la date choisie.
- **Ventiler** ne déplace que des tâches existantes (une création ne serait pas annulable sans suppression). Un aperçu est confirmé avant écriture. Seule la dernière ventilation est annulable.
- Les rendez-vous ne sont connus que sur 21 jours : au-delà, la ventilation ne compte que les tâches.
- Brouillon : nouveau message au contact, texte brut, sans réponse dans un fil ni signature Gmail (la formule finale est dans le modèle).

## Hors de ce lot

Capture, dictée, comptes rendus, engagements, IA (lot 3b) ; réponse dans un fil ; créneaux proposés dans le mail ; sons et rituels (lot 4) ; relais d'échange.

## Structure

```
src/relances/{reglage,textes,file,ventilation}.ts        règles pures
src/crm/{relances,conclure,ventiler}.ts                  lectures et écritures
src/connecteurs/google/gmail.ts
src/api/relances.ts                                      routes /api/relances/*
src/db/migrations/0004_relances.ts
config/relances.exemple.json
web/src/pages/secretaire/relances/{Bandeau,File,Ventilation,Sequence,VueMail,VueAppel,VueSuite}.tsx
```

---

### Task 1: Réglage des relances et textes préparés

**Files:** Create: `src/relances/{reglage,textes}.ts`, `config/relances.exemple.json` · Modify: `src/config.ts`, `src/server.ts`, `src/app.ts`, `.env.example`, `compose.yaml` (et `Dockerfile` si l'exemple de planning y est copié nommément) · Test: `src/relances/{reglage,textes}.test.ts`, `src/config.test.ts`

**Interfaces — Produces:**
- `type Source = 'retard' | 'jour' | 'froide' | 'affaire'`
- `type Suite = { libelle: string; type: 'appel' | 'email' | null; jours: number; titre: string }`
- `type ReglageRelances = { parJour: number; inactiviteJours: number; retardAncienJours: number; reportsJours: number[]; mails: Record<Source, { objet: string; corps: string }>; appels: Record<Source, { objectif: string; ouverture: string; questions: string[] }>; suites: { email: Suite[]; joint: Suite[]; sansReponse: Suite[] } }`
- `lireRelances(brut: unknown): ReglageRelances` ; `chargerRelances(chemin: string | null): ReglageRelances` (sans chemin : l'exemple ; fichier invalide : erreur nommant le champ)
- `prenomDe(nom: string | null): string` ; `remplir(modele: string, v: Variables): string` avec `type Variables = { prenom: string; contact: string; organisation: string; sujet: string; dernierEchange: string }`
- `Config.relancesFichier: string | null` (variable `RELANCES_FICHIER`) ; `AppDeps.relances` / `ApiDeps.relances: ReglageRelances`

**Règles :** variables écrites `{prenom}`. Un passage `[[…]]` disparaît si une de ses variables est vide. Hors passage, une variable vide est remplacée par rien et l'espace avant la virgule est retiré. Une variable inconnue ou un `[[` non fermé est refusé au chargement. `prenomDe` écarte les civilités et les mots tout en majuscules. Chaque jeu de suites a au moins une entrée ; `type: null` signifie « aucune suite ».

Exemple : `parJour` 5, `inactiviteJours` 30, `retardAncienJours` 30, `reportsJours` [1, 3, 7] ; suites mail : relancer dans 7 jours, appeler dans 3 jours, aucune ; joint : envoyer le compte rendu demain, rappeler dans 7 jours, aucune ; sans réponse : rappeler demain, écrire demain, rappeler dans 3 jours.

- [ ] **Step 1: tests**

```ts
it('retire un passage dont la variable manque', () =>
  expect(remplir('Bonjour {prenom},[[ suite à notre échange du {dernierEchange}.]]', vide)).toBe('Bonjour,'));
it('garde le prénom seul', () => {
  expect(prenomDe('Mme DUPONT Camille')).toBe('Camille');
  expect(prenomDe('Camille Exemple')).toBe('Camille');
  expect(prenomDe(null)).toBe('');
});
it('refuse une variable inconnue en nommant le champ', () =>
  expect(() => lireRelances(avecObjet('retard', '{montant}'))).toThrow('mails.retard.objet'));
it('refuse un passage non fermé');
it('lit le fichier d’exemple');
```

- [ ] **Step 2–4:** échec, implémentation (zod, comme `planification/reglage.ts`), `npm run verify`, commit `relances: réglage et textes`.

### Task 2: Base et propriétaire des tâches

**Files:** Create: `src/db/migrations/0004_relances.ts` · Modify: `src/db/{schema.ts,migrations/index.ts}`, `src/connecteurs/hubspot/mapping.ts` · Test: `src/db/db.test.ts`, `mapping.test.ts`

**Interfaces — Produces:**
- `taches.proprietaire: string | null` (propriété HubSpot `hubspot_owner_id`)
- table `ecarts` : `empreinte` text clé primaire, `ecarteLe` instant
- table `reports` : `id`, `lot` uuid, `tacheId` uuid (suppression en cascade), `action` text, `ancienne` instant, `nouvelle` instant, `creeLe`, `annuleLe` nullable

- [ ] **Step 1: tests** : schéma = colonnes, 23 tables ; migration appliquée sur une base du lot 2 ; `mapTache` lit le propriétaire, le vide, et ne touche pas le champ si la propriété est absente de la réponse.
- [ ] **Step 2–4:** échec, implémentation, `npm run verify`, commit `base: tables des relances`.

### Task 3: File des relances

**Files:** Create: `src/relances/file.ts`, `src/crm/relances.ts`, `src/api/relances.ts` · Modify: `src/api/routes.ts` (enregistrement) · Test: `file.test.ts`, `src/api/relances.test.ts`

**Interfaces — Consumes:** `ReglageRelances`, `remplir`, `prochaineAction` et `refroidissement` (`crm/regles.ts`), `listeOrganisations`.
**Produces:**
- `type Raison = { source: Source; empreinte: string; tacheId: string | null; jours: number | null; texte: string }`
- `type Action = { cle: string; entrepriseId: string | null; contactId: string | null; opportuniteId: string | null; organisation: string; contact: { nom: string; email: string | null; telephone: string | null } | null; canal: 'email' | 'appel'; source: Source; raisons: Raison[]; taches: string[]; dernierEchange: string | null }`
- `construireFile(e: Donnees, o: { maintenant: Date; regles: ReglageRelances; ecartes: Set<string>; proprietaire: string | null }): Action[]`
- `type ActionPreparee = Action & { mail: { objet: string; corps: string }; appel: { objectif: string; ouverture: string; questions: string[] }; suites: ReglageRelances['suites'] }`
- `relances(db, o: { maintenant: Date; regles: ReglageRelances; proprietaire: string | null }): Promise<{ actions: ActionPreparee[]; reportsJours: number[]; dernierLot: { id: string; deplacees: number } | null }>`
- `GET /api/relances`

**Règles :**
- `cle` : `entreprise:<id>`, à défaut `contact:<id>`, à défaut `tache:<id>`.
- Empreintes : `tache:<id>`, `froide:<entrepriseId>:<jour du dernier échange ou « aucun »>`, `affaire:<id>:<jour de dernière activité ou « aucun »>`.
- `affaire` : ouverte, dans le pipeline, `derniereActivite` absente ou plus vieille que `inactiviteJours`, aucune tâche ouverte sur l'affaire ni sur son organisation.
- Raisons écartées retirées ; une action sans raison disparaît. `source` = celle qui la classe. `canal` = `appel` si une tâche de la ligne est un appel, ou, sans tâche, s'il n'y a pas d'adresse mais un téléphone ; sinon `email`.
- Contact : celui de la tâche, sinon de l'affaire, sinon le premier de l'organisation (nom) ayant une adresse ou un téléphone. Textes remplis selon `source`.

- [ ] **Step 1: tests** : une organisation avec deux tâches donne une ligne ; ordre complet des cinq rangs ; tâche future seule : absente, et pas de `froide` ni `affaire` ; raison écartée absente, de retour après un nouvel échange ou une nouvelle tâche ; tâche d'un autre propriétaire absente, sans propriétaire présente, tout présent si `proprietaire` est `null` ; affaire close ou hors pipeline absente ; tâche sans organisation ni contact ; la route renvoie les textes remplis.
- [ ] **Step 2–4:** échec, implémentation, `npm run verify`, commit `relances: file`.

### Task 4: Conclure, reporter, écarter

**Files:** Create: `src/crm/conclure.ts` · Modify: `src/api/relances.ts`, `src/connecteurs/hubspot/write.ts` (`tache.creer` accepte `opportuniteId`), `src/planification/temps.ts` · Test: `conclure.test.ts`, `write.test.ts`, `temps.test.ts`

**Interfaces — Consumes:** `executer`, `relances`, `Reglage`.
**Produces:**
- `dateDans(jour: string, jours: number, reglage: Reglage): Date` (jour + `jours`, avancé au jour ouvré, à `heureReport`)
- `POST /api/relances/conclure` corps `{ cle, taches: string[], canal: 'email' | 'appel', resultat?: 'joint' | 'sans_reponse' | 'message', suite: number }` (`suite` = rang dans le jeu : `email` ; `joint` ; sinon `sansReponse`) → `{ simulation: boolean; terminees: number; echecs: string[]; suiteCreee: boolean; noteCreee: boolean }`
- `POST /api/relances/reporter` corps `{ cle, taches, jours }` → `{ simulation; deplacees: number; creee: boolean; echecs: string[] }`
- `POST /api/relances/ecarter` corps `{ cle, empreintes: string[] }` → `{ ecartees: number }`

**Règles :**
- La file est recalculée. `cle` absente, ou une tâche envoyée qui n'est plus dans la ligne : 409 `Cette action a changé : rechargez la file.`, zéro appel. Seules les tâches envoyées sont modifiées.
- `conclure`, dans l'ordre : suite, note, clôtures. La suite ou la note en échec arrête tout. Les clôtures sont tentées une à une.
- Pas de seconde tâche : une tâche ouverte de même titre, même rattachement et même jour compte comme créée. Pas de seconde note identique le même jour sur la même fiche.
- Après un succès réel, les raisons sans tâche de la ligne sont écartées. Simulation : aucun écart enregistré.
- `écarter` est local : permis verrous fermés ; seules les empreintes de la ligne sont acceptées.

- [ ] **Step 1: tests** : mail avec suite (tâche créée puis clôtures, rattachements) ; `aucune suite` ; appel joint écrit la note, `sans_reponse` non ; action sans tâche conclue : disparaît de la file ; 409 pour clé disparue et tâche inconnue, zéro appel ; échec de la suite : aucune clôture ; échec d'une clôture puis nouvel essai : une seule suite et une seule note ; verrous fermés : zéro appel, file inchangée ; report d'une action sans tâche : une tâche créée ; `dateDans('2026-12-04', 1, …)` = lundi 7 à `heureReport` ; écart d'une empreinte étrangère refusé.
- [ ] **Step 2–4:** échec, implémentation, `npm run verify`, commit `relances: conclusion et report`.

### Task 5: Ventilation et annulation

**Files:** Create: `src/relances/ventilation.ts`, `src/crm/ventiler.ts` · Modify: `src/api/relances.ts`, `src/planification/placement.ts` (exporter `tempsLibre`) · Test: `ventilation.test.ts`, `ventiler.test.ts`

**Interfaces — Produces:**
- `tempsLibre(jour: string, rdv: Plage[], reglage: Reglage): number` (minutes ; 0 un jour non ouvré ; mêmes exclusions que `planifier`, qui réutilise la même fonction de plages)
- `ventiler(e: { actions: { cle: string; minutes: number }[]; depuis: string; parJour: number; capacite: (jour: string) => number }): { repartition: { jour: string; cles: string[] }[]; sansPlace: string[] }`
- `POST /api/relances/ventiler` corps `{ cles: string[], apercu: boolean }` → `{ simulation; apercu; repartition; sansTache: string[]; sansPlace: string[]; lot: string | null; deplacees: number; echecs: string[] }`
- `POST /api/relances/ventiler/annuler` corps `{ lot }` → `{ simulation; remises: number; ignorees: number; echecs: string[] }`

**Règles :**
- Jours ouvrés à partir du suivant ; ordre de la file ; au plus `parJour` actions **et** pas plus de minutes que la capacité. Capacité = `tempsLibre` moins les durées des tâches ouvertes déjà datées ce jour (hors tâches ventilées). Un jour sans place est sauté. Au-delà de 60 jours ouvrés : `sansPlace`.
- Durée d'une action : somme des durées de ses tâches (propre, sinon celle du type).
- Pas de dernier jour à une seule action : on y déplace la dernière du jour précédent si celui-ci en garde au moins 2 et si la capacité le permet.
- Nouvelle date : `heureReport`. Chaque ligne de `reports` est écrite juste après le succès de son écriture.
- Annuler : seulement le dernier lot non annulé (sinon 409). Une tâche n'est remise que si elle est ouverte et que sa date est encore la nouvelle ; sinon `ignorees`. Une remise en échec reste annulable.

- [ ] **Step 1: tests**

```ts
it('découpe 11 actions en 5, 4, 2', () =>
  expect(tailles(ventiler({ actions: n(11), depuis: '2026-12-01', parJour: 5, capacite: () => 480 }))).toEqual([5, 4, 2]));
it('respecte la capacité avant le nombre', () => /* capacité 45, actions de 20 min → 2 par jour */);
it('saute le week-end et un jour plein');
it('signale ce qui n’a pas de place');
```
  Puis : aperçu et verrous fermés sans écriture ni ligne ; action sans tâche listée `sansTache` ; échec à mi-lot : seules les écritures réussies sont annulables ; annulation d'une tâche déplacée ou terminée entre-temps ignorée ; second appel d'annulation → 409.
- [ ] **Step 2–4:** échec, implémentation, `npm run verify`, commit `relances: ventilation`.

### Task 6: Gmail (contexte et brouillons)

**Files:** Create: `src/connecteurs/google/gmail.ts`, `src/envoi.test.ts` · Modify: `src/connecteurs/google/oauth.ts` (`PORTEES`), `test/faux-google.ts`, `src/api/relances.ts`, `src/api/routes.ts` et `src/app.ts` (`ApiDeps.google: GoogleClient | null`), `src/server.ts` · Test: `gmail.test.ts`, `google.test.ts`, `relances.test.ts`

**Interfaces — Produces:**
- `type Mail = { date: string; de: string; objet: string; extrait: string }`
- `derniersMails(client: GoogleClient, adresse: string, max = 5): Promise<Mail[]>`
- `creerBrouillon(client: GoogleClient, m: { a: string; objet: string; corps: string }): Promise<{ id: string }>`
- `GET /api/relances/contexte?cle=` → `{ historique: { date: string; type: string; texte: string }[]; mails: Mail[] | null; erreurMails: string | null }` (5 activités passées de l'organisation ou du contact)
- `POST /api/relances/brouillon` corps `{ cle, objet, corps }` → `{ simulation: boolean }`

**Règles :**
- Le destinataire est l'adresse du contact de l'action, jamais reçue du navigateur. Adresse refusée si elle n'est pas une seule adresse sans espace, virgule ni retour à la ligne (elle sert aussi à la recherche Gmail). Objet sans retour à la ligne (400).
- Message : UTF-8, objet encodé (RFC 2047), corps en base64, `raw` en base64url ; `POST …/gmail/v1/users/me/drafts`.
- 403 de Gmail : message `Gmail refusé : activez l’API Gmail puis reconnectez Google.` ; l'agenda continue de fonctionner avec l'ancienne autorisation. Une erreur Gmail ne bloque ni l'historique ni la séquence.
- Les entités HTML des extraits sont décodées. Brouillon sous le double verrou.

- [ ] **Step 1: tests** : adresse d'autorisation avec les quatre droits exactement ; brouillon décodé (destinataire, objet accentué, corps) ; objet avec `\r\n` et adresse double refusés sans appel ; verrous fermés : zéro appel ; Google non connecté : 503 ; 403 → message et historique présent ; extraits décodés ; `aucun envoi` :

```ts
it('ne contient aucun appel d’envoi de mail', () => {
  const fautifs = sources('src', 'web/src').filter((f) => /(messages|drafts)\/send|\.send\(\s*\{?\s*raw|smtp|sendmail/i.test(lire(f)));
  expect(fautifs).toEqual([]);   // le test s’exclut lui-même
});
```

- [ ] **Step 2–4:** échec, implémentation, `npm run verify`, commit `google: brouillons et contexte`.

### Task 7: Écran — file et ventilation

**Files:** Create: `web/src/pages/secretaire/relances/{Bandeau,File,Ventilation}.tsx` · Modify: `web/src/pages/secretaire/{Secretaire,ecriture}.ts*`, `web/src/theme.css` · Test: `web/src/pages/relances.test.tsx`

**Interfaces — Consumes:** `ActionPreparee`, routes des tâches 3 et 5, `Journee.mode`, `useDonnees`.
**Produces:** `Bandeau({ mode, ouvrir: (actions: ActionPreparee[]) => void })` ; `useActions` expose `seul` pour les écritures des relances.

**Contenu :** bandeau « À faire maintenant » avec le nombre d'actions, bouton d'ouverture, filtre par origine avec compteurs, `5 / 10 / Tout`, liste numérotée (canal, organisation, contact, raison), `Lancer`, `Ventiler` (aperçu par jour, actions non déplacées nommées, `Confirmer`), `Annuler la ventilation`. La liste remplace la zone « Maintenant » quand elle est ouverte.
**Règles :** modes `rdv` et `fin` : bandeau absent. Mode `fond` : `Lancer` et les lignes bloqués avec `Disponible à partir de <fin de la plage>`.

- [ ] **Step 1: tests** : compteurs et filtres ; limite 5 / 10 / Tout ; `Lancer` transmet les actions visibles ; une ligne en transmet une ; absent en `rdv` et `fin` ; bloqué en `fond` ; ventiler n'écrit rien avant `Confirmer` ; message de simulation ; annulation avec nombre d'ignorées ; erreur : liste conservée.
- [ ] **Step 2–4:** échec, implémentation, `npm run verify`, contrôle navigateur à 1920 × 1080, commit `web: file des relances`.

### Task 8: Écran — séquence

**Files:** Create: `web/src/pages/secretaire/relances/{Sequence,VueMail,VueAppel,VueSuite}.tsx` · Modify: `web/src/pages/secretaire/Secretaire.tsx`, `theme.css` · Test: `web/src/pages/sequence.test.tsx`

**Interfaces — Consumes:** routes des tâches 4 et 6.
**Produces:** `Sequence({ actions, masquee: boolean, fermer: () => void })`

**Contenu :** boîte de dialogue : titre, « Action i sur n », jauge, mission et raisons, choix `Mail` / `Appel` ; vue mail (destinataire, objet et corps modifiables, suite, `Créer le brouillon Gmail`, `Je l’ai envoyé · suivante`) ; vue appel (objectif, ouverture, questions, téléphone, résultat, `Appel passé`, puis suite et `Valider et passer à la suivante`) ; panneau de contexte ; `Reporter` (un bouton par délai réglé), `Passer`, `Pas pertinent` (avec confirmation), `Fermer` ; bilan final (faites, reportées ou écartées, passées). Pour un appel joint, l'écran dit que valider écrit une note.
**Règles :** une seule écriture à la fois ; on n'avance qu'après un succès ou une simulation ; échec partiel : on reste, le message le détaille. `masquee` (modes `rdv`, `fin`) cache la boîte sans la démonter. Séquence ouverte, masquée ou non : `Espace` et `R` de la Secrétaire sont inactifs. Brouillon créé : bouton désactivé tant que le texte n'a pas changé. Sans adresse : brouillon désactivé avec la raison ; sans téléphone : signalé.

- [ ] **Step 1: tests** : parcours mail et appel jusqu'au bilan ; texte modifié envoyé au brouillon, une seule fois sur deux clics ; texte remis à zéro à l'action suivante ; chaque jeu de suites selon le résultat ; passer n'appelle rien ; écarter demande confirmation ; 409 : message et `Passer` possible ; échec : on reste avec le texte ; masquée puis réaffichée : texte intact ; `Espace` et `R` sans effet ; erreur Gmail dans le contexte : historique affiché.
- [ ] **Step 2–4:** échec, implémentation, `npm run verify`, contrôle navigateur à 1920 × 1080 sans défilement de page, commit `web: séquence de relance`.

### Task 9: Démonstration, exploitation et recette

**Files:** Modify: `src/demo.ts`, `src/demo.test.ts`, `docs/EXPLOITATION.md`, `README.md`

- [ ] **Step 1: test** : la démonstration donne au moins une action de chacune des quatre origines, avec adresses `@example.com` et téléphones `06 39 98`.
- [ ] **Step 2–4:** échec, données ajoutées, `npm run verify`.
- [ ] **Step 5:** `EXPLOITATION.md` : copier `config/relances.exemple.json` vers `config/local/relances.json` ; activer l'API Gmail, reconnecter Google ; vérifications au premier branchement (propriétaire des tâches, aperçu de ventilation avant de confirmer, brouillon visible dans Gmail et non envoyé).
- [ ] **Step 6:** reconstruire la démonstration (`-p eausee-demo`, fichier de variables séparé, jamais `.env`), parcourir file, séquence et ventilation ; commit ; pousser et ouvrir la PR **après accord**.
- [ ] **Step 7 (avec le pilote, plus tard, avec l'essai réel) :** verrous fermés puis ouverts : un brouillon, une conclusion avec suite, une ventilation de deux actions puis son annulation. Chaque écriture réelle est confirmée avant d'être lancée.
