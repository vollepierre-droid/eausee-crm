# Règles de codage — confidentialité

Ce dépôt est **public**. Tout ce qui y entre (code, commits, messages, issues,
pull requests, captures d'écran, historique Git) est lisible par n'importe qui,
copié par des robots et **impossible à effacer réellement** une fois poussé.

> **Principe directeur : le code est public, les données et la configuration
> d'EAUSEE sont privées.** Le dépôt doit pouvoir être cloné et lancé par un
> inconnu sans qu'il n'apprenne quoi que ce soit sur les clients, les
> prospects, les tarifs ou l'organisation interne d'EAUSEE.

---

## 1. Ce qui ne doit JAMAIS apparaître dans le dépôt

| Catégorie | Exemples |
|---|---|
| **Secrets** | mots de passe, clés d'API, tokens, clés privées, chaînes de connexion, secrets OAuth/webhooks |
| **Données personnelles (RGPD)** | noms, e-mails, téléphones, adresses de clients, prospects, contacts, salariés |
| **Données commerciales** | grilles tarifaires, remises, marges, devis, chiffres d'affaires, pipeline, volumes |
| **Documents** | contrats REUS, CGV négociées, échanges DDT/préfectures, factures, dossiers clients |
| **Infrastructure** | noms d'hôtes internes, IP, identifiants de comptes cloud, URL d'administration non publiques |
| **Exports** | dumps SQL, CSV/Excel, sauvegardes, journaux applicatifs, extractions HubSpot ou Gmail |

En cas de doute : **ça ne va pas dans le dépôt.**

## 2. Secrets et configuration

1. Toute valeur sensible est lue depuis une **variable d'environnement** (ou un
   gestionnaire de secrets en production). Jamais de valeur par défaut réelle
   dans le code.
2. Le fichier `.env` est ignoré par Git. Seul `.env.example` est versionné, avec
   des valeurs factices (`change-me`).
3. Toute nouvelle variable est ajoutée à `.env.example` **avec une valeur
   factice** et documentée.
4. Les secrets de la CI sont stockés dans *GitHub → Settings → Secrets*, jamais
   dans les fichiers de workflow.
5. La configuration de déploiement réelle (hôtes, domaines internes, comptes)
   vit dans un **dépôt privé séparé** ou dans le gestionnaire de secrets.

## 3. Règles métier sensibles

Le code implémente des **mécanismes génériques** ; les **paramètres** propres à
EAUSEE sont des données chargées à l'exécution (base de données ou fichier de
configuration privé).

- ✅ `calculer_remise(devis, grille)` avec une grille chargée depuis la base
- ❌ `if client == "Camping X": remise = 0.18`
- ❌ constantes de prix, de marge ou de seuils commerciaux en dur

Les migrations de base de données ne contiennent que le **schéma**, jamais de
données réelles. Les données de référence non sensibles (listes de pays, types
d'installation génériques…) sont acceptées.

## 4. Données de test : 100 % fictives

| Donnée | À utiliser |
|---|---|
| E-mails | domaines réservés : `@example.com`, `@example.org`, `.test`, `.invalid` |
| Téléphones | plages réservées à la fiction par l'ARCEP : `01 99 00 xx xx`, `06 39 98 xx xx` |
| Noms | génériques ou générés (`Client Démo`, `Camping des Tests`, Faker) |
| SIRET / IBAN | valeurs manifestement factices, jamais celles d'une vraie entité |
| Adresses | rues fictives, ou communes réelles sans numéro ni destinataire |

Interdit : « anonymiser » un export réel pour en faire une fixture. Les
fixtures sont générées, pas dérivées de vraies données.

## 5. Journaux, erreurs et télémétrie

- Ne jamais journaliser de données personnelles ni de secrets en clair :
  utiliser des **identifiants techniques** (`contact_id=1234`) ou masquer
  (`j***@ex***.com`).
- Les traces d'erreur envoyées à un service externe doivent être filtrées.
- Aucun fichier de log n'est versionné.

## 6. Commits, issues et pull requests

1. **Adresse e-mail des commits** : utiliser l'adresse *noreply* fournie par
   GitHub (`ID+login@users.noreply.github.com`) et activer
   *Settings → Emails → Block command line pushes that expose my email*.
   La CI refuse les commits signés avec une autre adresse.
2. Messages de commit, titres d'issues et descriptions de PR : **pas de nom de
   client**, pas de montant, pas de contexte commercial. Écrire
   « corrige le calcul de remise sur devis multi-sites », pas
   « corrige la remise du client X ».
3. Captures d'écran et vidéos : uniquement sur une base de **démo** avec des
   données fictives. Vérifier l'arrière-plan (onglets, notifications, e-mails).
4. Les demandes d'évolution qui exposent un contexte client sont suivies dans un
   **outil privé** ; l'issue publique ne décrit que le besoin technique.

## 7. Garde-fous automatiques

| Niveau | Outil | Rôle |
|---|---|---|
| Poste de travail | hook `pre-commit` (`scripts/check_confidentiality.py`) | bloque fichiers interdits, secrets, e-mails/téléphones/IBAN réels, termes de la liste locale |
| Poste de travail | `.confidentiality-denylist` (non versionné) | liste **privée** de noms de clients et termes internes à bloquer |
| CI GitHub | workflow `confidentialite.yml` | même scan sur tout le dépôt + Gitleaks + contrôle des e-mails des commits |
| GitHub | *Secret scanning* + *Push protection* | refuse les pushs contenant des secrets connus |
| GitHub | protection de la branche `main` | PR obligatoire, CI verte obligatoire |

Les garde-fous ne remplacent pas la relecture : ils détectent les motifs, pas
le contexte.

**Faux positif** : ajouter le commentaire `confidentialite:ignore` sur la ligne
concernée, ou un motif dans `.confidentiality-allowlist`, et le justifier dans
la PR. Ne jamais contourner avec `git commit --no-verify`.

## 8. Dépendances et outils tiers

- Dépendances à jour via Dependabot ; pas de dépendance non maintenue.
- Ne jamais coller de vraies données dans un outil en ligne (formateur JSON,
  convertisseur, pastebin…).
- Assistants IA de code : ils suivent `CLAUDE.md` ; ne leur fournir que du
  code et des données fictives.

## 9. Que faire en cas de fuite ?

1. **Considérer le secret comme compromis** : le révoquer et le remplacer
   **immédiatement** — c'est la seule action vraiment efficace.
2. Prévenir le responsable du dépôt (voir `SECURITY.md`).
3. Purger l'historique (`git filter-repo`) puis forcer le push, et demander au
   support GitHub de vider les caches des vues de PR si besoin.
4. Pour des données personnelles : évaluer l'obligation de notification à la
   CNIL (72 h) avec le responsable RGPD.

## 10. Checklist avant chaque push

- [ ] Aucun secret, aucune vraie donnée client, aucun tarif réel
- [ ] Nouvelles variables ajoutées à `.env.example` avec des valeurs factices
- [ ] Fixtures et captures uniquement fictives
- [ ] Messages de commit et de PR sans contexte client
- [ ] Le hook `pre-commit` est actif (`scripts/setup-dev.sh`)
