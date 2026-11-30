# EAUSEE CRM

CRM développé pour EAUSEE.

> ⚠️ **Dépôt public.** Le code est ouvert ; les données, secrets et paramètres
> commerciaux d'EAUSEE n'y figurent jamais. Lire les
> [règles de confidentialité](docs/REGLES-CONFIDENTIALITE.md) avant toute
> contribution.

## Statut

Lots 1 et 2 : socle, CRM, agenda et secrétaire de direction. Conception et plan dans `docs/superpowers/`.
Pile : Node 24, TypeScript, Fastify, PostgreSQL, React.

## Démarrer

```bash
./scripts/setup-dev.sh   # active les garde-fous de confidentialité
npm ci
npm run verify           # format, lint, types, tests, build (Docker requis pour les tests)
```

Lancer l'application, connecter HubSpot : [docs/EXPLOITATION.md](docs/EXPLOITATION.md).

Pour développer : `npm run dev` (serveur) et `npm run dev:web` (interface).

Voir [CONTRIBUTING.md](CONTRIBUTING.md) et [SECURITY.md](SECURITY.md).
