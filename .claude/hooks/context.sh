#!/usr/bin/env bash
echo "## Aktif Dal: $(git branch --show-current 2>/dev/null || echo 'yok')"
DIRTY=$(git status --porcelain 2>/dev/null | head -8)
if [ -n "$DIRTY" ]; then
  echo "UYARI: Calisma agaci 0 diff DEGIL:"
  echo "$DIRTY"
else
  echo "DURUM: 0 diff temiz baslangic."
fi
if git remote get-url origin >/dev/null 2>&1; then
  echo "## Aktif PR:"
  GH_PAGER=cat perl -e 'alarm 2; exec @ARGV' gh pr view --json title,body -q '.title + "\n" + .body' 2>/dev/null | head -20 || echo "Acik PR yok."
fi
echo "## Son Commitler:"
git log --oneline -5 2>/dev/null || echo "Henuz commit yok."
echo "## Karar Kayitlari (ADR):"
ls -1 docs/adr 2>/dev/null | grep -v '^\.gitkeep$' | tail -5 || echo "Henuz ADR yok."
