# Conception — CRM EAUSEE

Date : 30 novembre 2026. Statut : **validé** le 30 novembre 2026.

Dépôt public : ce document décrit des mécanismes. Les valeurs propres à EAUSEE
(horaires, durées, rythmes, étapes, montants) viennent de la configuration privée
ou des outils connectés. Toute valeur citée ici est un exemple.

## 1. Intention

Une application installée sur un Mac, pour un seul utilisateur (« le pilote »),
qui joue le rôle d'une secrétaire de direction : tout enregistrer, tout planifier,
ne rien oublier, rythmer la journée. Elle réunit un CRM et un écran ouvert en
permanence.

## 2. Objectifs et limites

**Objectifs**
- Cinq sections : Secrétaire de direction, Clients, Organisations (avec fiches),
  Pipeline, Agenda.
- HubSpot reste la source de vérité des fiches, notes et tâches.
- Même modèle de données qu'un CRM compatible avec le profil d'échange `crm/1`,
  pour échanger sans adaptation avec un autre OS, par un relais à concevoir.

**Hors périmètre**
- Envoi de mails et d'invitations : jamais, sous aucune forme.
- Plusieurs utilisateurs, rôles, plusieurs instances.
- Accès depuis un téléphone à l'application.
- Gestion des référentiels documentaires et des outils de prospection : ces
  derniers alimentent HubSpot, l'application ne les lit pas directement.

**Échecs à éviter**
- Une écriture dans un outil réel que le pilote n'a pas demandée.
- Une relance perdue (date dépassée jamais réaffichée).
- Un écran qui affiche des données périmées sans le dire.
- Une donnée réelle dans le dépôt.

## 3. Approches

| Approche | Principe | Pour | Contre |
|---|---|---|---|
| A. Copier un OS existant puis élaguer | Tout le code, puis suppression | Résultat rapide | Beaucoup de code sans usage, entretien lourd |
| B. Extraire un noyau | Reprise du modèle, des connecteurs et de trois écrans | Code éprouvé | Dépendances à démêler |
| **C. Repartir de zéro (retenue)** | Réécriture complète à partir de la maquette | Code le plus simple, aucun héritage | Connecteurs à réécrire |

**Choix : C**, décidé le 30 novembre 2026. B était recommandée. Le choix remplace
l'orientation « réorganiser le code existant » du cahier des charges.

Conséquence : aucun fichier n'est copié depuis un autre dépôt. Un code existant
compatible peut être **lu** pour comprendre un comportement (profil `crm/1`,
règles de ventilation), puis réécrit avec ses propres tests.

## 4. Architecture

Choix techniques (proposés, à corriger si besoin) :

- Node 24, TypeScript, Fastify, Drizzle, PostgreSQL, React, Vite, Vitest.
- Docker Compose (application et base) sur le Mac ; écoute sur `127.0.0.1`
  uniquement, requêtes d'une autre origine refusées.
- Au démarrage de session, un agent `launchd` lance les conteneurs, ouvre l'écran
  en plein écran et empêche la veille sur secteur.

**Contrainte du dépôt :** le garde-fou refuse les fichiers `*.sql`. Les migrations
sont donc écrites en TypeScript. Le garde-fou n'est pas modifié.

Modules, chacun testable seul :

| Module | Rôle | Dépend de |
|---|---|---|
| `crm` | Tables, lecture et modification des fiches | base |
| `connecteurs/hubspot` | Copie et écriture | `crm` |
| `connecteurs/google` | Agendas, Gmail (lecture, brouillons) | `crm` |
| `planification` | Plan du jour, ventilation : fonctions pures | aucun |
| `relances` | File « À faire maintenant », reports | `crm`, `planification` |
| `comptes-rendus` | Capture, structuration par IA, validation | `crm`, `ia` |
| `rituels` | Résumé du matin, bilan, revue de semaine | modules ci-dessus |
| `echange` | Fiches au format `crm/1`, remises au relais (conception séparée) | `crm` |
| `web` | Interface | API |

## 5. Modèle de données

Colonnes communes : `id`, `source`, `source_id`, `created_at`, `updated_at`.
Le couple (`source`, `source_id`) est unique : une synchro met à jour, ne
duplique pas. Une table `suppressions` garde les effacements pour l'échange.

**Tables partagées** (mêmes noms que le modèle compatible)

| Table | Champs principaux |
|---|---|
| `entreprises` | nom, secteur, ville, taille, domaine (site web), siren |
| `contacts` | entreprise_id, nom, fonction, email, telephone, role |
| `contact_emails` | contact_id, email, principal |
| `opportunites` | entreprise_id, contact_id, titre, etape, montant, echeance, clos, motif, proprietaire, origine, prochaine_etape, derniere_activite, etapes_dates |
| `taches` | liens (affaire, contact, entreprise), titre, canal, type, echeance, echeance_choisie, avec_heure, duree_minutes, occupe, prepare, notes, fait_at |
| `activites` | liens, type, titre, at, resume |
| `rendez_vous` | event_id, titre, debut, fin, lieu, lien_visio, participants, statut, tri, compte_rendu, compte_rendu_at |
| liaisons | `affaire_contacts`, `affaire_entreprises`, `contact_entreprises`, `rdv_contacts`, `rdv_entreprises`, `rdv_affaires`, `rdv_liens` |
| `etapes` | identifiant, label, ordre, clos, gagne, probabilite (copiées de HubSpot) |
| `rattachements` | liens supplémentaires d’une tâche ou d’une activité (la fiche principale reste dans ses colonnes) |

Pas de colonne `instance_id` : il n'y a qu'une instance.

### Échange avec un autre OS

L'échange passe par **un relais à concevoir**. L'application reste en écoute sur
`127.0.0.1` : elle n'est jamais exposée au réseau.

Ce que le présent document fixe, pour que le relais soit possible ensuite :
- format des fiches `crm/1` : objets `entreprise`, `contact`, `affaire`, `tache`,
  `rendez_vous`, `activite`, et les étapes ; chaque fiche porte `id`, `source`,
  `source_id`, `modifie_le`, `champs` (en `snake_case`) et `liens` ;
- lecture des changements depuis une date, effacements compris (`updated_at` et
  `suppressions` tenus dès le lot 1).

Ce qui revient à la conception du relais : sens de l'échange (lecture seule ou
dans les deux sens), champs partagés ou exclus, hébergement, authentification,
chiffrement, règles en cas de modifications des deux côtés. Un relais d'agents
traitant déjà le profil `crm/1` est à étudier en premier.

**Ajouts propres à cette application**

| Ajout | Contenu |
|---|---|
| `entreprises` et `contacts` | `domaine_relation` (liste), `rythme_contact_jours`, `prochaine_action` |
| `contacts` | `base_legale` |
| `taches` | `priorite` (haute, moyenne, basse) |
| `engagements` | sens (nous, eux), texte, échéance, fait_at, liens (contact, entreprise, rendez-vous) |
| `captures` | type, texte, créée le, traitée le |
| `blocs_plan` | tâche, début, fin, identifiant de l'événement écrit |
| `reports` | action, ancienne et nouvelle date, lot (pour annuler une ventilation) |

`domaine_relation` porte ce nom parce que `domaine` désigne déjà le site web.

Règles (propositions) :
- La liste des domaines est lue de la propriété HubSpot ; la maquette en montre six.
- La date de la prochaine action est celle de la prochaine tâche ouverte.
- Un **client** est une organisation ayant au moins une affaire gagnée.
- Une relation **refroidit** quand le délai depuis la dernière activité dépasse
  son rythme de contact.
- Un engagement est gardé dans l'application et recopié dans la note HubSpot du
  compte rendu.

## 6. Connexions

| Système | Lecture | Écriture |
|---|---|---|
| HubSpot | organisations, contacts, affaires, tâches, notes | notes, tâches, champs des fiches, étape d'affaire |
| Google Agenda principal | rendez-vous | aucune |
| Agenda secondaire dédié | blocs écrits | blocs du plan, résumé du matin et bilan |
| Gmail | contexte des échanges, comptes rendus de visio reçus par mail | brouillons seulement |
| Feuilles de calcul externes | actions du jour, échéances | aucune |
| IA (Claude) | texte à structurer | aucune |

- **Écritures réelles sous double verrou** (variable serveur et réglage à l'écran).
  Verrou fermé : l'application simule et le dit.
- Une écriture part vers HubSpot, puis la copie locale est mise à jour avec sa
  réponse. En cas d'échec, rien ne change et le message s'affiche. Pas de file
  d'attente cachée.
- L'autorisation Gmail permettant les brouillons permet aussi l'envoi : le code ne
  contient **aucun appel d'envoi**, et un test le vérifie.
- La synchro n'efface jamais une fiche.
- Les champs ajoutés (domaine, rythme de contact, prochaine action) sont créés dans
  HubSpot une seule fois, par une commande lancée volontairement, verrous ouverts.
- Tout contact créé porte la base légale réglée dans la configuration.
- Les accès (jeton HubSpot, autorisation Google, clé d'IA) restent hors du dépôt ;
  chaque nouvelle variable est ajoutée à `.env.example` avec une valeur factice.
- Rythme de lecture réglable (exemple : agenda 3 minutes, HubSpot 5 minutes).
- L'IA reçoit uniquement le texte à structurer et le contexte de la fiche
  concernée. Proposition : API Claude, clé dans l'environnement.
- Message mobile : proposition d'écrire le résumé du matin et le bilan dans un
  événement de l'agenda secondaire, lisible sur téléphone sans aucun envoi.

## 7. Écrans

Thème clair du design system EAUSEE et même barre de navigation partout. La
maquette validée sert de référence visuelle ; elle est conservée hors du dépôt.

- **Secrétaire de direction** (1920 × 1080) : en-tête (heure, prochain rendez-vous,
  repères du jour, état des connexions, muet) ; frise de la journée ; « Maintenant »
  et les quatre éléments suivants ; relances, éléments non placés, sept jours à
  venir ; capture et journal. Neuf modes : avant la journée, travail de fond, bloc,
  rendez-vous, fin de rendez-vous, créneau libre, pause, bilan, journée terminée.
  Raccourcis : Espace, R, N, D, M.
- **À faire maintenant** (dans la Secrétaire) : file filtrable ; séquence action par
  action (mail préparé ou fiche d'appel, contexte, suite à planifier, report,
  passer, écarter, bilan) ; ventilation avec annulation. Masqué pendant un
  rendez-vous et son compte rendu ; lancement bloqué pendant les plages protégées.
- **Clients** et **Organisations** : listes avec domaine, dernier échange, rythme,
  prochaine action ; filtre des relations qui refroidissent.
- **Fiche** : contexte, personnes, historique daté, engagements des deux côtés,
  prochaine action, compte rendu.
- **Pipeline** : étapes lues de HubSpot, vue par étapes ou en liste.
- **Agenda** : grille des rendez-vous (blocs masquables) et panneau des actions
  (retards, jours, glisser-déposer) ; vues Jour, Semaine, Liste, Tableau.

### Précisions du 1er décembre 2026 (lot 3)

- Le lot 3 est livré en deux parties : **3a** relances (file, séquence, ventilation,
  brouillons Gmail), puis **3b** capture, dictée et comptes rendus structurés.
- Le « mail préparé » et la fiche d'appel viennent de **modèles réglables**, dans un
  fichier privé. Aucune IA en 3a.
- En 3b, « pour l'instant », Claude est appelé par un **exécutant** sur le Mac, avec
  Claude Code et l'abonnement du pilote, sans clé d'API (remplace la proposition du
  § 6). Il n'a aucun outil. Une clé d'API pourra le remplacer plus tard.
- Engagements (§ 13.1, tranché) : gardés dans l'application, recopiés dans la note,
  et chacun de nos engagements datés crée une tâche après validation.
- Dictée : celle du Mac. Une capture est traitée à la main, Claude à la demande.

## 8. Règles de la journée

Fonctions pures du module `planification`, paramétrées par la configuration :
plages de travail, plages protégées, pause, bilan, durées par type, marge après
rendez-vous, heure de report, fuseau (Europe/Paris).

- Placement dans les créneaux libres : retards, puis priorité, puis échéance.
- Aucune relance ni appel dans une plage protégée.
- Ce qui ne rentre pas est listé à part ; le report est proposé au bilan.
- Le plan se recalcule quand un rendez-vous change.
- « Reporter » : prochain jour ouvré à l'heure de report. Si cette heure tombe
  dans une plage protégée, le placement attend la fin de la plage.
- Ventilation (proposition) : à partir du prochain jour ouvré, un nombre maximal
  d'actions par jour (exemple : 5) **et** dans la limite du temps libre ; pas de
  dernier jour à une seule action quand un autre découpage existe. Les dates sont
  écrites dans HubSpot.
- Sons générés par le logiciel ; silence en rendez-vous sauf l'annonce du suivant ;
  annonce unique avant chaque rendez-vous ; aucun son hors des heures réglées.
- Voix française du Mac. La voix de Claude demandée par le cahier des charges est
  à vérifier avant le lot 4.

## 9. Pannes

- Chaque source a un état visible : à jour, en erreur (avec l'action à faire),
  jamais connectée.
- Une source en panne ne bloque pas les autres ; les dernières données restent
  affichées avec leur heure.
- Une réponse d'IA mal formée laisse la capture dans la boîte d'entrée, intacte.

## 10. Tests

- Règles de la journée : tests unitaires avec une horloge injectée.
- Connecteurs : faux serveurs HubSpot et Google, jamais les vrais.
- Base : PostgreSQL jetable.
- Test d'absence d'envoi de mail.
- Données 100 % fictives, selon les règles de confidentialité.
- Une commande `npm run verify` (format, lint, types, tests, build), rejouée en CI.

## 11. Lots

Chaque lot est utilisable et a son propre plan.

| Lot | Contenu | Terminé quand |
|---|---|---|
| 1. Socle et CRM | Application, base, synchro HubSpot, Organisations, Clients, fiches, Pipeline, champs ajoutés, suivi des changements pour l'échange | Les fiches réelles s'affichent et une modification arrive dans HubSpot, verrous ouverts |
| 2. Agenda et Secrétaire | Google Agenda, plan du jour, écran et modes, « Fait », « Reporter », blocs dans l'agenda secondaire | La journée complète s'affiche à l'heure d'ouverture, rien en plage protégée |
| 3. Relances et comptes rendus | « À faire maintenant », brouillons Gmail, capture, dictée, structuration | Un compte rendu est dicté, validé et visible dans HubSpot en moins de 3 minutes |
| 4. Rituels et confort | Résumé, bilan, revue de semaine, comptes rendus de visio, sons, voix, démarrage automatique | Chaque annonce est faite une seule fois ; une relance datée revient avec son contexte |

La V1 existante de l'écran reste en service jusqu'à la fin du lot 2.

Le **relais d'échange** fait l'objet d'une conception séparée. Il vient après le
lot 1, dont il dépend ; les autres lots ne l'attendent pas.

## 12. Laissé au développeur

Découpage des fichiers, noms des routes internes, bibliothèques d'interface,
format de la configuration privée, stratégie de pagination, présentation des
messages d'erreur, tant que les règles ci-dessus sont tenues.

## 13. Points à confirmer

1. Engagements : gardés dans l'application et recopiés en note, ou objet HubSpot.
2. Interlocuteurs administratifs aujourd'hui suivis hors HubSpot : les y créer ou non.
3. Liste des domaines : celle de la maquette ou celle déjà saisie dans HubSpot.
4. Définition d'un client.
5. Message mobile par l'agenda secondaire.
