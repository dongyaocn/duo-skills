#!/usr/bin/env bash
# 使用手册 PDF 汇总管道：遍历各篇章 HTML → playwright chromium 打印 PDF → pdf/
# 用法：bash docs/user-manual/build-pdf.sh [篇章文件名...]（缺省全部）
set -u
DIR="$(cd "$(dirname "$0")" && pwd)"
EXE=/home/dongyao/.cache/ms-playwright/chromium-1243/chrome-linux64/chrome
PW_DIR="$HOME/pw-shot"
DOCS=(index.html merchant-pc.html admin-pc.html user-mobile.html)
[ $# -gt 0 ] && DOCS=("$@")
mkdir -p "$DIR/pdf"
for doc in "${DOCS[@]}"; do
  name="${doc%.html}"
  node "$PW_DIR/pdf-one.mjs" "file://$DIR/$doc" "$DIR/pdf/${name}.pdf" "$EXE" \
    && echo "✓ pdf/${name}.pdf" || echo "✗ $doc 失败"
done
echo "PDF 产物目录：$DIR/pdf/"
