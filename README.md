# EAUSEE CRM

CRM développé pour EAUSEE.

> ⚠️ **Dépôt public.** Le code est ouvert ; les données, secrets et paramètres
> commerciaux d'EAUSEE n'y figurent jamais. Lire les
> [règles de confidentialité](docs/REGLES-CONFIDENTIALITE.md) avant toute
> contribution.

## Statut

Lots 1 à 3 : socle, CRM, agenda, secrétaire de direction, relances et comptes rendus. Refonte de l'interface (deux sections : Secrétaire de direction et CRM), puis Radar, priorité et attribution (apporteur, gestionnaire). Conception et plans dans `docs/superpowers/`.
Pile : Node 24, TypeScript, Fastify, PostgreSQL, React.

## Démarrer

```bash
./scripts/setup-dev.sh   # active les garde-fous de confidentialité
npm ci
npm run verify           # format, lint, types, tests, build (Docker requis pour les tests)
```

Lancer l'application, connecter HubSpot et Google : [docs/EXPLOITATION.md](docs/EXPLOITATION.md).

Pour développer : `npm run dev` (serveur) et `npm run dev:web` (interface).

Voir [CONTRIBUTING.md](CONTRIBUTING.md) et [SECURITY.md](SECURITY.md).
