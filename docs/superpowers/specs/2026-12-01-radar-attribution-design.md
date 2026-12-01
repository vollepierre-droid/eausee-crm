# Conception — Radar, priorité et attribution (étape 2)

Date : 1er décembre 2026. Statut : **validé** le 1er décembre 2026.

Dépôt public : ce document décrit des mécanismes. Les noms des personnes, l'objectif
de ventes et toute valeur propre à l'entreprise viennent de la base ou de la
configuration privée, jamais du code.

Complète `2026-12-01-refonte-interface-design.md` (étape 1, livrée) : l'étape 2 y
ajoute ce que son § 3 avait écarté. La maquette validée le 1er décembre 2026 reste la
référence visuelle.

## 1. Intention

Montrer, avant le premier rendez-vous, ce qui se prépare (le Radar), classer ce qui
presse (la priorité), et savoir qui a apporté et qui gère chaque affaire, pour suivre
l'apport de chacun et compter les ventes auxquelles le pilote participe.

## 2. Choix décidés le 1er décembre 2026

| Sujet | Décision |
|---|---|
| Stockage | Dans l'application (base locale). Rien de nouveau n'est écrit dans HubSpot ; la synchro miroir avec l'autre CRM viendra à l'étape 4. |
| Radar | **Calculé** : une fiche est au Radar tant qu'aucun rendez-vous n'y est lié ; elle passe dans le pipeline au premier. Les quatre sous-étapes sont une étiquette réglée à la main. |
| Score | **Saisi à la main** : la priorité (haute, moyenne, basse) se règle sur la fiche. Un calcul viendra quand la grille d'évaluation sera connue. |

## 3. Objectifs et limites

**Objectifs**
- Une zone Radar dans la frise du cycle, avec ses sous-étapes, avant le pipeline.
- Une priorité visible sur les fiches, les cartes et « À traiter en priorité ».
- Apporteur et gestionnaire sur contacts et opportunités, avec profils extensibles.
- Auteur de chaque passage d'étape conservé.
- « Mes ventes comptées » et une rubrique Contributions.

**Hors étape 2** : import et enrichissement de la base de prospects, détection de
doublons de prospects, score calculé, enregistrement des réunions (étape 3),
synchronisation miroir (étape 4).

**Échecs à éviter**
- Écrire dans un outil réel pour une donnée qui vit dans l'application.
- Compter une vente deux fois, ou la perdre parce que la personne n'est que l'apporteur.
- Une valeur propre à l'entreprise (noms, objectif) dans le dépôt.

## 4. Données (nouvelle migration)

- `profils` : id, nom, actif. Créés à l'écran (« Ajouter un profil »), jamais en dur.
- `suivis` : une ligne par fiche suivie (type `entreprise|contact|affaire`, id de la
  fiche), avec `etape_radar` (`a_enrichir|pret|contacte|repondu`, nul), `priorite`
  (`haute|moyenne|basse`, nulle), `apporteur_id` et `gestionnaire_id` (nuls).
- `passages` : opportunité, étape, auteur (profil, nul si inconnu), date. Une ligne
  par changement d'étape fait depuis l'application.
- Profil courant (« Je suis ») : réglage du navigateur, repris au chargement.
- Objectif de ventes : variable d'environnement `OBJECTIF_VENTES` (valeur factice dans
  `.env.example`), absente = indicateur « n / — ».

## 5. Règles

- **Au Radar** : une opportunité ouverte du pipeline, à la première étape ou d'étape
  inconnue, sans rendez-vous lié à elle, à son entreprise ou à son contact (une
  opportunité au-delà de la première étape est au pipeline, décision du 1er décembre 2026,
  car l'agenda ne remonte que de quelques jours) ; une entreprise ou un contact sans rendez-vous ni
  opportunité gagnée. Le reste est au pipeline ou sans position.
- **Étiquette** : sans valeur, une fiche au Radar est « À enrichir ».
- **Hérité** : l'apporteur d'une opportunité est le sien, à défaut celui de son contact,
  à défaut celui de son entreprise. Le gestionnaire ne s'hérite pas. Une valeur posée
  sur la fiche l'emporte toujours.
- **Vente comptée** : une opportunité gagnée dont le profil courant est apporteur
  (hérité compris) **ou** gestionnaire. Une seule fois, même s'il est les deux.
- **Passage d'étape** : l'auteur est le profil courant au moment du changement.

## 6. Écrans

- **Frise (accueil et cycle)** : à gauche la zone Radar (« Radar · n sans rendez-vous »,
  quatre sous-étapes avec leur nombre), une flèche « 1er rendez-vous », puis le pipeline
  et l'issue, comme la maquette. Un clic choisit une sous-étape ou une étape.
- **Cycle** : les colonnes du Radar (à gauche, fond bleu clair) précèdent celles du
  pipeline ; une carte du Radar se déplace d'une sous-étape à l'autre par glisser-déposer
  ou depuis la fiche.
- **Fiches** : priorité (barres et mot), apporteur, gestionnaire, étiquette Radar.
  Modifiables dans la fiche ; création d'un profil depuis le sélecteur.
- **Priorité visible** : sur les cartes, les listes et les lignes de « À traiter en
  priorité » (qui classe d'abord par urgence, puis par priorité).
- **En-tête du CRM** : sélecteur « Je suis » (profils actifs).
- **Vue d'ensemble** : les indicateurs deviennent pipeline ouvert, prévision pondérée,
  « Mes ventes comptées n / objectif » et Radar (nombre de fiches « ont répondu »).
- **Contributions** : par profil, pistes apportées, affaires gérées, ventes comptées,
  passages d'étape faits.
- La Secrétaire de direction ne change pas.

## 7. Technique

Une migration TypeScript (tables ci-dessus, aucun fichier `*.sql`). Règles pures
(Radar, héritage, vente comptée) testées seules ; lectures ajoutées aux assembleurs de
l'étape 1 ; écritures locales sous `suivis`/`passages`/`profils`, sans passer par
HubSpot. Le changement d'étape continue d'écrire dans HubSpot (double verrou) et
enregistre le passage seulement si l'écriture est réelle.

## 8. Tests et démonstration

- Règles et routes testées sur base jetable ; interface testée comme à l'étape 1.
- Démonstration fictive complétée : profils fictifs, fiches au Radar à chaque
  sous-étape, priorités variées, une vente apportée seulement, une gérée seulement.
- `npm run verify` passe.

**Terminé quand**, sur la démonstration : la frise montre le Radar puis le pipeline, une
sous-étape et une priorité se règlent sur une fiche, un profil se crée et se choisit,
une vente apportée seule est comptée, et Contributions affiche les totaux par profil.

## 9. Laissé au développeur

Découpage des fichiers, noms des routes, libellés des messages, couleurs exactes.

## 10. Choix proposés, validés à la relecture

1. Une vente apportée **ou** gérée compte (confirmé par le pilote le 1er décembre 2026).
2. Le profil courant se règle dans le navigateur, sans compte.
3. L'objectif vient d'une variable d'environnement, pas d'un écran.
4. Les passages d'étape antérieurs à l'étape 2 n'ont pas d'auteur.
