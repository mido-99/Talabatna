#!/usr/bin/env bash
# Secret scan for tracked and staged files. Run before every push. Exit 1 on a hit.
set -u
cd "$(git rev-parse --show-toplevel)"
if command -v gitleaks >/dev/null 2>&1; then
  gitleaks detect --no-banner && exit 0 || exit 1
fi
PATTERN='(AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY|ghp_[A-Za-z0-9]{30,}|gho_[A-Za-z0-9]{30,}|sk-[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{35}|(api[_-]?key|secret|token|password)\s*[:=]\s*['"'"'"][^'"'"'"]{8,})'
if git ls-files -z | grep -zv '^\.claude/skills/commit/secret-scan\.sh$' | xargs -0 grep -nEI "$PATTERN"; then
  echo "secret-scan: possible secret found" >&2; exit 1
fi
echo "secret-scan: clean"
