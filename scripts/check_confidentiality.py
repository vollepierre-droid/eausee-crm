#!/usr/bin/env python3
"""Garde-fou de confidentialité du dépôt public eausee-crm.

Usages :
  check_confidentiality.py               scanne les fichiers indexés (hook pre-commit)
  check_confidentiality.py --all         scanne tous les fichiers suivis (CI)
  check_confidentiality.py --commit-emails [RANGE]
                                         vérifie les e-mails auteur/committer

Voir docs/REGLES-CONFIDENTIALITE.md.
"""
from __future__ import annotations

import fnmatch
import os
import re
import subprocess
import sys
from pathlib import Path

IGNORE_MARKER = "confidentialite:ignore"
ALLOWLIST_FILE = ".confidentiality-allowlist"
DENYLIST_FILE = ".confidentiality-denylist"  # local, non versionné
DENYLIST_ENV = "CONFIDENTIALITY_DENYLIST"  # secret GitHub en CI

# Fichiers qui n'ont rien à faire dans un dépôt public.
FORBIDDEN_FILES = [
    ".env", ".env.*", "*.pem", "*.key", "*.p12", "*.pfx", "*.jks", "*.keystore",
    "id_rsa*", "id_ed25519*", "*.sql", "*.dump", "*.bak", "*.sqlite", "*.sqlite3",
    "*.db", "*.csv", "*.tsv", "*.xlsx", "*.xls", "*.ods", "*.vcf", "*.eml",
    "*.msg", "*.mbox", "*.pst", "*.pdf", "*.docx", "*.doc", "*.log",
]
ALLOWED_FILES = [".env.example"]
# Les fixtures fictives (CSV notamment) sont autorisées ici — leur contenu reste scanné.
ALLOWED_DIRS = ["tests/fixtures/"]

PATTERNS: dict[str, re.Pattern[str]] = {
    "clé privée": re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----"),
    "token GitHub": re.compile(r"\bgh[pousr]_[A-Za-z0-9]{36,}\b"),
    "clé Anthropic": re.compile(r"\bsk-ant-[A-Za-z0-9_-]{20,}"),
    "clé secrète (sk-/live)": re.compile(r"\b(?:sk|rk)_live_[A-Za-z0-9]{16,}|\bsk-[A-Za-z0-9]{32,}"),
    "clé AWS": re.compile(r"\bAKIA[0-9A-Z]{16}\b"),
    "clé Google": re.compile(r"\bAIza[0-9A-Za-z_-]{35}\b"),
    "token Slack": re.compile(r"\bxox[abprs]-[A-Za-z0-9-]{10,}"),
    "token HubSpot": re.compile(r"\bpat-(?:na|eu)\d-[0-9a-f-]{30,}"),
    "JWT": re.compile(r"\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}"),
    "URL avec identifiants": re.compile(r"[a-z][a-z0-9+.-]*://[^\s/:@'\"]+:[^\s/@'\"]+@"),
    "affectation de secret": re.compile(
        r"(?i)\b(?:password|passwd|pwd|secret|api_?key|token|mot_de_passe)\b\s*[:=]\s*['\"][^'\"\s]{8,}['\"]"
    ),
    "e-mail": re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}"),
    "téléphone FR": re.compile(r"(?<![\d])(?:\+33\s?|0033\s?|0)[1-9](?:[\s.-]?\d{2}){4}(?!\d)"),
    "IBAN": re.compile(r"\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,7}(?:\s?[A-Z0-9]{1,3})?\b"),
    "n° de sécurité sociale": re.compile(
        r"\b[12]\s?\d{2}\s?(?:0[1-9]|1[0-2])\s?(?:\d{2}|2[AB])\s?\d{3}\s?\d{3}\s?\d{2}\b"
    ),
}

ALLOWED_COMMIT_EMAILS = re.compile(r"(@users\.noreply\.github\.com|^noreply@github\.com)$")


def git(*args: str) -> str:
    return subprocess.run(["git", *args], check=True, capture_output=True, text=True).stdout


def load_lines(path: Path) -> list[str]:
    if not path.is_file():
        return []
    return [
        line.strip()
        for line in path.read_text(encoding="utf-8").splitlines()
        if line.strip() and not line.lstrip().startswith("#")
    ]


def mask(value: str) -> str:
    return value if len(value) <= 4 else value[:2] + "…" + value[-2:]


def is_forbidden_file(path: str) -> bool:
    name = os.path.basename(path)
    if name in ALLOWED_FILES or any(path.startswith(d) for d in ALLOWED_DIRS):
        return False
    return any(fnmatch.fnmatch(name, g) for g in FORBIDDEN_FILES)


def read_content(path: str, staged: bool) -> str | None:
    try:
        raw = (
            subprocess.run(["git", "show", f":{path}"], check=True, capture_output=True).stdout
            if staged
            else Path(path).read_bytes()
        )
    except (subprocess.CalledProcessError, OSError):
        return None
    if b"\0" in raw[:8000]:
        return None  # binaire
    return raw.decode("utf-8", errors="replace")


def scan(staged: bool) -> int:
    root = git("rev-parse", "--show-toplevel").strip()
    os.chdir(root)
    files = (
        git("diff", "--cached", "--name-only", "--diff-filter=ACMR")
        if staged
        else git("ls-files")
    ).splitlines()

    allow = [re.compile(p) for p in load_lines(Path(ALLOWLIST_FILE))]
    deny = load_lines(Path(DENYLIST_FILE)) + [
        t.strip() for t in os.environ.get(DENYLIST_ENV, "").splitlines() if t.strip()
    ]
    deny_re = [re.compile(re.escape(t), re.IGNORECASE) for t in deny]

    problems: list[str] = []
    for path in files:
        if is_forbidden_file(path):
            problems.append(f"{path} : type de fichier interdit dans un dépôt public")
            continue
        content = read_content(path, staged)
        if content is None:
            continue
        for lineno, line in enumerate(content.splitlines(), 1):
            if IGNORE_MARKER in line:
                continue
            for label, pattern in PATTERNS.items():
                for m in pattern.finditer(line):
                    if not any(a.search(m.group(0)) for a in allow):
                        problems.append(f"{path}:{lineno} : {label} ({mask(m.group(0))})")
            for d in deny_re:
                if d.search(line):
                    problems.append(f"{path}:{lineno} : terme de la liste privée ({mask(d.pattern)})")

    if staged:
        ident = git("var", "GIT_AUTHOR_IDENT")
        email = ident.split("<", 1)[-1].split(">", 1)[0]
        if not ALLOWED_COMMIT_EMAILS.search(email):
            problems.append(
                "e-mail d'auteur non masqué : configurez votre adresse noreply GitHub "
                "(git config user.email ID+login@users.noreply.github.com)"
            )

    return report(problems)


def check_commit_emails(rev_range: str | None) -> int:
    args = ["log", "--format=%h %ae %ce"]
    if rev_range:
        args.append(rev_range)
    problems = []
    for line in git(*args).splitlines():
        sha, author, committer = line.split(" ", 2)
        for email in (author, committer):
            if not ALLOWED_COMMIT_EMAILS.search(email):
                problems.append(f"commit {sha} : e-mail non masqué ({mask(email)})")
    return report(problems)


def report(problems: list[str]) -> int:
    if not problems:
        print("✓ Contrôle de confidentialité : rien à signaler.")
        return 0
    print("✗ Contrôle de confidentialité : informations potentiellement confidentielles\n")
    for p in problems:
        print("  - " + p)
    print(
        "\nVoir docs/REGLES-CONFIDENTIALITE.md. Faux positif : ajoutez "
        f"« {IGNORE_MARKER} » sur la ligne ou un motif dans {ALLOWLIST_FILE}."
    )
    return 1


def main() -> int:
    argv = sys.argv[1:]
    if argv[:1] == ["--commit-emails"]:
        return check_commit_emails(argv[1] if len(argv) > 1 else None)
    return scan(staged="--all" not in argv)


if __name__ == "__main__":
    sys.exit(main())
