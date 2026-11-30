#!/bin/sh
# Prépare un poste de développement : active les garde-fous de confidentialité.
set -e
cd "$(git rev-parse --show-toplevel)"

git config core.hooksPath .githooks
echo "✓ Hook pre-commit activé (.githooks/)."

email=$(git config user.email || true)
case "$email" in
  *@users.noreply.github.com) echo "✓ E-mail de commit masqué." ;;
  *) echo "✗ Configurez l'e-mail noreply GitHub :"
     echo "    git config user.email ID+login@users.noreply.github.com"
     echo "  (GitHub → Settings → Emails → Keep my email addresses private)" ;;
esac

[ -f .confidentiality-denylist ] || {
  printf '%s\n' "# Un terme par ligne : noms de clients, prospects, partenaires, termes internes." \
                "# Ce fichier n'est JAMAIS versionné." > .confidentiality-denylist
  echo "✓ .confidentiality-denylist créé : ajoutez-y les noms de clients à bloquer."
}
[ -f .env ] || { cp .env.example .env; echo "✓ .env créé depuis .env.example."; }
