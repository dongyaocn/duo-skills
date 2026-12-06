#!/usr/bin/env bash
# duo-brief 取数脚本（只读）：打印某个 feature 下全部工单的「工单号 | 标题 | Status 行原文」
#
# 用法：bash brief-source.sh [feature]      （在项目根目录——即含 .scratch/ 的目录——下运行）
#   feature 缺省：.scratch/ 下 issues/ 最近有改动的那个 feature（取 issues/ 内最新文件的修改时间）
# 输出：首行「# feature=…」表头（缺省选取时附选取依据），其后每行一张工单，按工单号升序：
#   NN | 标题（文件首个 "# " 行，去掉行首 "# "） | Status 行原文（没有则写「⚠ 无 Status 行」）
# 退出码：0 = 成功（含该 feature 下没有工单文件）；2 = 目录不存在 / 参数过多（先打印用法）
# 约束：只读——不写任何文件、不调用 git；不内置任何项目的绝对路径（只认当前目录下的 .scratch/）

set -u

usage() {
  cat <<'EOF'
用法：bash brief-source.sh [feature]
  在项目根目录（含 .scratch/）下运行。
  打印 .scratch/<feature>/issues/NN-*.md 的「工单号 | 标题 | Status 行原文」，每行一张。
  feature 缺省：.scratch/ 下 issues/ 最近有改动的目录。
EOF
}

fail() {  # 说明文字打到 stderr 并打印用法，退出码 2
  echo "brief-source.sh：$1" >&2
  usage >&2
  exit 2
}

mtime_of() {  # 文件修改时间（epoch 秒）；GNU stat 与 BSD stat 二选一
  stat -c %Y "$1" 2>/dev/null || stat -f %m "$1" 2>/dev/null || echo 0
}

fmt_time() {  # epoch 秒 → 「YYYY-MM-DD HH:MM」；GNU date 与 BSD date 二选一
  date -d "@$1" '+%Y-%m-%d %H:%M' 2>/dev/null || date -r "$1" '+%Y-%m-%d %H:%M' 2>/dev/null || echo '?'
}

newest_mtime() {  # 目录内一级文件的最大修改时间（epoch 秒）
  local f t newest=0
  for f in "$1"/*; do
    [ -f "$f" ] || continue
    t=$(mtime_of "$f")
    if [ "$t" -gt "$newest" ]; then newest=$t; fi
  done
  echo "$newest"
}

picked=''
picked_t=0
pick_feature() {  # 缺省 feature：issues/ 内最新文件修改时间最新的那个；并列取字典序在前
  local d name t
  for d in .scratch/*/issues; do
    [ -d "$d" ] || continue
    name=${d#.scratch/}
    name=${name%/issues}
    t=$(newest_mtime "$d")
    if [ "$t" -gt "$picked_t" ]; then picked=$name; picked_t=$t; fi
  done
  [ -n "$picked" ] || fail '.scratch/ 下没有找到带工单文件的 issues/ 目录，请显式传 feature'
}

[ $# -le 1 ] || fail "参数过多（$# 个），最多一个 feature"
case ${1:-} in
  -h|--help) usage; exit 0 ;;
esac
[ -d .scratch ] || fail '当前目录下没有 .scratch/，请在项目根目录运行'

feature=${1:-}
picked_note=''
if [ -n "$feature" ]; then
  issues_dir=".scratch/$feature/issues"
  [ -d "$issues_dir" ] || fail "目录不存在：$issues_dir"
else
  pick_feature
  feature=$picked
  issues_dir=".scratch/$feature/issues"
  picked_note="（缺省选取：issues/ 最新改动 $(fmt_time "$picked_t")）"
fi

rows=''
count=0
for f in "$issues_dir"/*.md; do
  [ -f "$f" ] || continue
  base=${f##*/}
  case $base in
    [0-9]*-*) num=${base%%-*} ;;  # 工单号 = 文件名首个「-」之前的部分
    *) continue ;;                # 不按 NN-*.md 命名的文件跳过
  esac
  title=$(awk '/^# /{sub(/^# /, ""); print; exit}' "$f")
  status=$(awk '/^[>]*\**Status/ {print; exit}' "$f")
  [ -n "$title" ] || title='（无标题行）'
  [ -n "$status" ] || status='⚠ 无 Status 行'
  rows+="$num | $title | $status"$'\n'
  count=$((count + 1))
done

echo "# feature=$feature · $count 张 · $issues_dir$picked_note"
[ -n "$rows" ] && printf '%s' "$rows" | sort -t '|' -k1,1n
exit 0
