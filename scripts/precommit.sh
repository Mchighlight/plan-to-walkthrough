#!/bin/sh
# Run before every commit and push: secrets scan (gitleaks) + privacy scan (deny terms, keys,
# home paths, image metadata). Install as a git hook with:
#   ln -sf ../../scripts/precommit.sh .git/hooks/pre-commit
# Mark a fake test value on its line with "gitleaks:allow privacy-scan:allow".
cd "$(git rev-parse --show-toplevel)" || exit 1
if ! command -v gitleaks >/dev/null 2>&1; then
  echo "gitleaks not found (brew install gitleaks / winget install Gitleaks.Gitleaks); secrets scan skipped" >&2
  exit 1
fi
gitleaks git --no-banner --redact --pre-commit --staged . || { echo "gitleaks: staged changes hold a secret" >&2; exit 1; }
if git rev-parse --verify -q HEAD >/dev/null; then
  gitleaks git --no-banner --redact . || { echo "gitleaks: history holds a secret" >&2; exit 1; }
fi
echo "gitleaks OK"
node scripts/privacy-scan.mjs || exit 1
