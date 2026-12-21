#!/usr/bin/env bash
INPUT=$(cat)
F=$(printf '%s' "$INPUT" | node -e 'let d="";process.stdin.on("data",c=>d+=c);process.stdin.on("end",()=>{try{console.log(JSON.parse(d)?.tool_input?.file_path||"")}catch{}})' 2>/dev/null)

if [ -z "$F" ]; then
  echo "ENGELLENDI: dosya yolu okunamadi (guard-paths, #145)" >&2
  exit 2
fi

case "$F" in
  *_v2.*|*_v3.*|*.bak|*.orig|*_old.*|*-old.*|*.tmp)
    echo "ENGELLENDI: Kopya veya gecici dosya olusturulamaz ($F). Mevcut dosyayi dogrudan guncelle." >&2
    exit 2
    ;;
esac

if [[ "$F" == *drizzle/* ]] && git ls-files --error-unmatch "$F" >/dev/null 2>&1; then
  echo "ENGELLENDI: Commit edilmis migration dosyasi ($F) degistirilemez; yeni migration uret." >&2
  exit 2
fi

exit 0
