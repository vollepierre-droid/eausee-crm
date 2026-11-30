# Contribuer

Ce dépôt est **public** : lisez d'abord les
[règles de confidentialité](docs/REGLES-CONFIDENTIALITE.md). Elles sont
obligatoires.

## Mise en route

```bash
git clone https://github.com/vollepierre-droid/eausee-crm.git
cd eausee-crm
./scripts/setup-dev.sh
```

Ce script active le hook `pre-commit`, vérifie que votre e-mail de commit est
l'adresse *noreply* GitHub et crée vos fichiers locaux `.env` et
`.confidentiality-denylist` (jamais versionnés).

## Flux de travail

1. Une branche par sujet, puis une pull request vers `main`.
2. La CI « Confidentialité » doit être verte.
3. Ne jamais utiliser `git commit --no-verify`.
