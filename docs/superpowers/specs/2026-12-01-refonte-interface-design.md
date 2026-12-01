# Conception — refonte de l'interface (étape 1)

Date : 1er décembre 2026. Statut : **validé** le 1er décembre 2026.

Dépôt public : ce document décrit des mécanismes. Les valeurs propres à
l'entreprise viennent de la configuration privée ou des outils connectés.

Complète `2026-11-30-crm-eausee-design.md`. Les points de ce document remplacent
son § 7 (écrans) ; le reste reste valable, en particulier le double verrou
d'écriture, l'absence d'envoi de mail et HubSpot comme source de vérité.

## 1. Intention

Le pilote juge les fonctions présentes mais l'ergonomie insuffisante : cinq
sections, informations dispersées et répétées. La refonte ramène l'application à
deux sections, hiérarchise l'information et montre où en est chaque affaire dans
le cycle de vente.

Référence visuelle : la maquette validée le 1er décembre 2026 (conservée hors du
dépôt). En cas d'écart entre elle et ce document, ce document prévaut pour
l'étape 1.

## 2. Découpage d'ensemble

| Étape | Contenu | Dans ce document |
|---|---|---|
| 1 | Nouvelle interface sur les données actuelles | Oui |
| 2 | Radar, priorité issue du scoring, apporteur et gestionnaire, contributions | Non |
| 3 | Enregistrement et transcription des réunions | Non |
| 4 | Synchronisation avec un autre OS et l'intranet | Non |

## 3. Objectifs et limites

**Objectifs**
- Deux sections : Secrétaire de direction et CRM.
- Un accueil du CRM qui informe sur l'activité commerciale, le détail au clic.
- Trois types de fiches reliées : entreprise, contact, opportunité.
- Aucune fonction de relance, de capture ou de compte rendu perdue.

**Absent de l'étape 1** (présent dans la maquette) : zone Radar et passage au
premier rendez-vous, priorité et notes de scoring, apporteur et gestionnaire,
rubrique Contributions, sélecteur « Je suis », doublons et import de prospects,
enregistrement et transcription, onglet Mails des fiches. Aucun emplacement vide
ni bouton inactif ne les annonce.

**Échecs à éviter**
- Une fonction actuelle devenue inaccessible sans que ce soit écrit ici (§ 9).
- Une écriture dans un outil réel non demandée.
- Un écran qui affiche des données périmées sans le dire.
- Un accueil qui redevient une page où tout est affiché.

## 4. Approches

| Approche | Principe | Pour | Contre |
|---|---|---|---|
| **A. Refaire les écrans sur la base actuelle (retenue)** | Serveur, données, connecteurs, relances et comptes rendus conservés | Réutilise le code testé | Modèle et routes à compléter |
| B. Repartir de zéro | Nouvelle application d'après la maquette | Aucun héritage | Tout réécrire et retester |
| C. Reprendre le code d'un autre OS | Copie de son CRM | Synchronisation plus simple | Contredit la règle « aucun fichier copié », dépôt public |

**Choix : A**, décidé le 1er décembre 2026.

## 5. Navigation

Barre : « Secrétaire de direction » et « CRM ». Charte actuelle conservée, onglet
actif sur fond vert clair.

Le CRM a un en-tête fixe (titre, recherche, bouton « Créer ») et quatre rubriques :

| Rubrique | Vues |
|---|---|
| Vue d'ensemble | accueil du CRM (par défaut à l'ouverture du CRM) |
| Cycle de vente | frise, puis opportunités en colonnes ou en liste |
| Fiches | entreprises, contacts, opportunités, activités |
| Agenda | agenda, rendez-vous |

L'adresse reflète la rubrique, la vue et la fiche ouverte : « Précédent » et le
rechargement ramènent au même écran. Les anciennes adresses (`organisations`,
`clients`, `pipeline`, `agenda`) renvoient vers la vue équivalente.

Vocabulaire à l'écran : « opportunité » (et non « affaire »), « entreprise » (et
non « organisation »), « activité » pour une tâche, un appel ou un mail. La
notion de client ou de prospect disparaît de l'interface. Les noms dans le code et
la base ne changent pas.

L'état des connexions et le réglage des écritures restent visibles sur les deux
sections, sur une ligne discrète ; une erreur s'affiche en bandeau.

## 6. Écrans du CRM

### 6.1 Vue d'ensemble

Dans cet ordre, et rien d'autre :
1. Quatre indicateurs cliquables : pipeline ouvert (montant, nombre) ; prévision
   pondérée (montant × probabilité de l'étape) ; rendez-vous à venir sur sept
   jours (nombre, prochain) ; activités en retard.
2. Frise du cycle de vente : une case par étape ouverte lue de HubSpot (nombre,
   montant), puis les gagnées et perdues.
3. « À traiter en priorité » : cinq lignes au plus, une par entreprise ou
   opportunité, dans l'ordre : activités en retard (la plus ancienne d'abord),
   activités du jour, opportunités sans activité prévue (montant décroissant),
   relations qui refroidissent.
4. « Prochains rendez-vous » : trois au plus, avec « Préparer ».

### 6.2 Cycle de vente

La frise reste en haut et sert de sélecteur : un clic met la colonne en évidence.
Colonnes ou liste. Carte : montant, titre, entreprise, prochaine activité (en
retard, aujourd'hui, prévue, aucune). Filtres repliés : toutes, en retard, sans
activité ; affichage des clôturées.

Changement d'étape par glisser-déposer ou par la frise de la fiche. Les zones
« gagnée » et « perdue » n'apparaissent que pendant un glissement. Au clavier ou
sans souris, la fiche offre les mêmes changements. La saisie du motif de perte
reste hors périmètre.

Les étapes sont toutes celles de HubSpot. La colonne « Autres » (étape
inconnue) est conservée. Une opportunité hors du pipeline n'apparaît ni dans la
frise ni dans les colonnes ; les listes l'indiquent « Hors du pipeline ». Le sort d'une étape antérieure au
premier échange est traité avec le Radar (étape 2).

### 6.3 Fiches : listes

| Liste | Colonnes |
|---|---|
| Entreprises | nom, contacts, opportunités ouvertes, position dans le cycle, dernier échange |
| Contacts | nom, entreprise, position dans le cycle, dernier échange |
| Opportunités | titre et entreprise, position, montant, prochaine activité |
| Activités | en retard, aujourd'hui, à venir ; case « fait », report |

Position dans le cycle d'une entreprise ou d'un contact : l'étape la plus avancée
de ses opportunités ouvertes ; à défaut « Gagnée » s'il y en a une, sinon
« Perdue », sinon un tiret.

La liste des contacts signale les fiches sans entreprise ou dont le nom est une
adresse mail (nombre, et filtre pour les voir). La correction se fait dans la
fiche, dans la limite des champs modifiables.

Les filtres par domaine et « relations qui refroidissent » restent disponibles,
repliés, sur la liste des entreprises.

### 6.4 Fiche

Panneau ouvert par-dessus la vue courante, fermé par « Fermer » ou Échap.

De haut en bas :
1. Titre ; pour une opportunité, « Gagnée » et « Perdue ».
2. Chaîne des objets liés : entreprise, contact, opportunité, activités à faire.
   Quand un maillon a plusieurs fiches, il montre la principale (contact ou
   entreprise principal ; opportunité ouverte la plus avancée) et « + n », qui
   ouvre l'onglet Liens. Un maillon vide affiche « Aucun ».
3. Petite frise des étapes, sur la position de la fiche ; cliquable pour une
   opportunité.
4. Onglets : Vue d'ensemble, Activités, Réunions, Liens.
5. « Afficher les détails » (replié par défaut).
6. Note, planification d'une activité, « Ajouter un compte rendu », activités à
   venir, engagements, historique daté.

Un compte rendu ajouté depuis une opportunité est rattaché à son entreprise,
comme aujourd'hui ; le lien direct à l'opportunité n'est pas ajouté à cette
étape.

Détails modifiables : ceux qui le sont aujourd'hui (champs ajoutés des
entreprises et contacts ; fonction, mail, téléphone des contacts). Ceux d'une
opportunité sont en lecture seule, hors étape. Le contexte d'une entreprise
figure dans ses détails.

### 6.5 Agenda et rendez-vous

- **Agenda** : grille Jour ou Semaine, précédent, suivant, aujourd'hui. Elle ne
  contient que des rendez-vous ; un rendez-vous lié à une fiche se distingue et
  s'ouvre au clic. À côté, les actions issues des activités (retard, jour, à
  venir) avec « fait » et report à une date choisie.
- **Rendez-vous** : liste (trente jours passés et à venir) et détail. Onglets Préparation (fiches liées, dernier
  échange, engagements ouverts), Compte rendu (parcours actuel : saisie ou
  dictée, proposition, validation), Liens.

### 6.6 Recherche et création

Recherche à partir de deux caractères, sans tenir compte des accents ni de la
casse, sur le nom des entreprises, le nom et l'adresse des contacts, le titre des
opportunités. Huit résultats au plus, ouverts au clic ou au clavier.

« Créer » propose contact, entreprise, opportunité, activité.
- Contact : l'entreprise est choisie ; à défaut, retrouvée par le domaine de
  l'adresse ; si le domaine est inconnu, sa création est **proposée** et attend
  une confirmation. Un domaine de messagerie grand public ne crée rien.
- Entreprise : nom et site.
- Opportunité : titre, entreprise, contact, étape, montant et date facultatifs.
- Activité : formulaire actuel, rattachable aussi à une opportunité.

Avant de créer, les fiches au nom, au site ou à l'adresse identiques sont
montrées. Aucun rendez-vous n'est créé : l'agenda principal reste en lecture.

## 7. Secrétaire de direction

Une page, deux colonnes.

- **En-tête** : heure, date, prochain rendez-vous, repères du jour, « Voir
  l'agenda », « Enchaîner les relances », « Ventiler le surplus ».
- **Maintenant** : un seul élément, avec son contexte et les actions du mode en
  cours, dont une mise en avant. Les modes actuels de l'écran sont conservés ;
  seul leur habillage change.
- **La suite de ma journée** : une liste chronologique unique (rendez-vous,
  activités placées, plages), sans l'élément affiché dans « Maintenant ». Puis,
  repliés : « ne rentre pas aujourd'hui » et « fait aujourd'hui ».
- **Mes ventes** : pipeline ouvert, opportunités en cours, activités en retard,
  rendez-vous à venir ; chaque chiffre ouvre la vue du CRM.
- **À ne pas laisser filer** : opportunités sans activité, relations qui
  refroidissent, compte rendu à faire, captures à traiter.
- **Capturer** : types et dictée actuels.

La file « À faire maintenant », la séquence, la ventilation avec annulation, les
raccourcis clavier et le masquage pendant un rendez-vous gardent leur
comportement.

## 8. Technique

**Conservé tel quel** : base, migrations existantes, connecteurs en lecture,
planification, relances, captures, exécutant, garde d'origine, configuration.

**Lectures ajoutées** : accueil du CRM ; liste et fiche des contacts ; liste et
fiche des opportunités, clôturées comprises ; fiche entreprise complétée
(activités à venir, réunions, liens) ; activités ouvertes ; liste et détail des
rendez-vous, avec leurs fiches liées (utilisées aussi par l'agenda) ;
recherche.

**Écritures ajoutées** (HubSpot, sous double verrou, simulées quand il est
fermé) : créer une entreprise, créer une opportunité avec ses liens, rattacher
une activité à une opportunité. Les droits manquants de l'application privée
HubSpot sont documentés dans `docs/EXPLOITATION.md`.

**Interface** : les règles partagées (position dans le cycle, priorités de
l'accueil) sont des fonctions pures côté serveur, testées seules. La fiche est un
composant commun aux trois types. Aucune bibliothèque nouvelle n'est nécessaire.

**Écran** : utilisable à partir de 1280 px de large ; lisible sans défilement
horizontal de page sur un écran plus étroit, colonnes du cycle exceptées.

**Pannes** : comportement actuel (dernières données affichées avec leur heure,
une source en panne n'en bloque pas une autre).

## 9. Ce qui disparaît ou se déplace

| Aujourd'hui | Après |
|---|---|
| Section Clients et filtre « client » | Supprimés ; la liste des entreprises les contient |
| Colonnes domaine, rythme de contact et prochaine action des listes | Dans la fiche ; domaine et refroidissement restent filtrables |
| Sections Organisations, Pipeline, Agenda | Rubriques du CRM |
| Agenda : vues Liste et Tableau, glisser des tâches sur un jour | Supprimées ; actions à côté de la grille, liste dans Activités |
| Agenda : blocs « Secrétaire » dans la grille | Masqués ; leur écriture dans l'agenda secondaire est inchangée |
| Agenda : « tout reporter à aujourd'hui » | Conservé dans le panneau des actions |
| Secrétaire : frise horaire, « Ensuite », relances en colonne | Réunies dans « La suite de ma journée » |
| Secrétaire : « les 7 prochains jours » | Supprimé ; vu dans l'agenda |

## 10. Tests et démonstration

- Règles nouvelles et routes : tests unitaires et base jetable.
- Écritures nouvelles : faux serveur HubSpot, verrous ouverts et fermés.
- Interface : les tests des anciens écrans sont réécrits ; aucun comportement
  couvert aujourd'hui n'est retiré sans figurer au § 9.
- Démonstration à données fictives complétée : plusieurs contacts et opportunités
  pour une même entreprise, une opportunité gagnée, une perdue, un contact sans
  entreprise.
- `npm run verify` passe.

**Terminé quand**, sur la démonstration : les deux sections et les quatre
rubriques fonctionnent, chaque fiche s'ouvre depuis la recherche et les listes,
un changement d'étape et une création se font (simulés), un compte rendu va
jusqu'à la validation, et la séquence de relances se déroule comme aujourd'hui.

## 11. Laissé au développeur

Découpage des fichiers et ordre des lots, noms des routes, présentation des
messages d'erreur, pagination, adaptation aux petits écrans.

## 12. Choix proposés, validés à la relecture

1. Sans scoring avant l'étape 2, « À traiter en priorité » se classe par urgence.
2. Les indicateurs « mes ventes comptées » et « Radar » de la maquette sont
   remplacés par « rendez-vous à venir » et « activités en retard ».
3. Pas d'onglet Mails dans les fiches à l'étape 1.
4. Détails d'une opportunité en lecture seule, hors étape.
5. Suppressions et déplacements du § 9.
6. Création d'une entreprise confirmée avant écriture.
