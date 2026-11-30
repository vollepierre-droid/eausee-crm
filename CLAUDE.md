# Consignes pour les assistants de code

Ce dépôt est PUBLIC. Respecter strictement docs/REGLES-CONFIDENTIALITE.md :

- N'écrire aucun secret, aucune vraie donnée (clients, prospects, contacts,
  tarifs, contrats, échanges administratifs) dans le code, les tests, les
  commits, les issues ou les PR — même si elle apparaît dans la conversation
  ou dans un outil connecté (HubSpot, Gmail…).
- Lire toute valeur sensible depuis une variable d'environnement et l'ajouter
  à `.env.example` avec une valeur factice.
- Données de test : `@example.com`, téléphones `06 39 98 xx xx`, noms fictifs.
- Paramètres commerciaux (prix, remises, marges) : jamais en dur, toujours
  chargés depuis la base ou la configuration privée.
- Ne jamais contourner le hook (`--no-verify`) ni élargir
  `.confidentiality-allowlist` sans le signaler.
- Messages de commit et de PR : contexte technique uniquement.
