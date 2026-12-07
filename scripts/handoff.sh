#!/usr/bin/env bash
set -euo pipefail

PAYLOAD=$(
  echo "/devir"
  echo ""
  echo "# CANLI REPO DEVİR PAKETİ (OTOMATİK ÜRETİLDİ)"
  echo "- Tarih (UTC): $(date -u '+%Y-%m-%dT%H:%M:%SZ')"
  echo "- Aktif Dal: $(git branch --show-current) @ $(git rev-parse --short HEAD)"
  echo "- Çalışma Ağacı: $(if [ -z "$(git status --porcelain)" ]; then echo '0 diff (TEMİZ)'; else echo 'KİRLİ'; git status --short; fi)"
  echo ""
  echo "## Son 10 Commit (Tamamlanan Dilim Kanıtı)"
  git log --oneline -10
  echo ""
  echo "## Açık PR ve Park Edilen Fikirler (GitHub)"
  GH_PAGER=cat perl -e 'alarm 3; exec @ARGV' gh pr list --state open 2>/dev/null || echo "Açık PR okunamadı/yok."
  GH_PAGER=cat perl -e 'alarm 3; exec @ARGV' gh issue list --state open 2>/dev/null || echo "Açık Issue okunamadı/yok."
  echo ""
  echo "## v1.0 + v2.0 Ana Plan ve Tatbikat Kapıları (Gün 1–38 — docs/MILESTONES.md)"
  cat docs/MILESTONES.md
  echo ""
  echo "## Dikey Dilim Kabul Kriterleri (docs/ROADMAP.md)"
  cat docs/ROADMAP.md
  echo ""
  echo "## Ürün Kontratı ve Değişmezler (docs/PRODUCT.md)"
  cat docs/PRODUCT.md
  echo ""
  echo "## Mimari Karar Kayıtları (docs/adr/)"
  for f in docs/adr/*.md; do echo "### $f"; cat "$f"; echo ""; done
  echo "## Tasarım Kilidi (docs/DESIGN.md — Eşik v4 özeti)"
  grep -m1 -F 'screens/screens.css' docs/DESIGN.md
  grep -m1 -F 'Renk yalnız' docs/DESIGN.md
  echo "- Otomatik kapı: scripts/boundaries/design-lock.mjs (npm run check içinde). Tam spesifikasyon: docs/DESIGN.md"
  echo ""
  echo "## Kök Kurallar (CLAUDE.md)"
  cat CLAUDE.md
)

printf '%s\n' "$PAYLOAD" | pbcopy
LINES=$(printf '%s\n' "$PAYLOAD" | wc -l | tr -d ' ')
echo "HAZIR: $LINES satirlik sifir-kayip devir paketi Mac panosuna (pbcopy) kopyalandi."
echo "Yeni Gemini sohbeti acip dogrudan Cmd + V ve Enter yapman yeterli."
