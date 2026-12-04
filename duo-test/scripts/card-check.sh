#!/usr/bin/env bash
# duo-test 摘要卡自检：行数上限、结论行、凭据形态扫描（只报行号与规则名，不回显命中内容）。
# 用法：card-check.sh <摘要卡> [证据文件...]      退出码：0 通过；1 有不合规项；2 文件不存在
set -uo pipefail
MAX=${DUO_TEST_CARD_MAX_LINES:-40}
[ $# -ge 1 ] && [ -f "$1" ] || { echo "摘要卡不存在：${1:-（未给）}"; exit 2; }
CARD=$1; shift
rc=0
n=$(wc -l < "$CARD")
(( n <= MAX )) || { echo "行数超限：$n > $MAX"; rc=1; }
tail -n 3 "$CARD" | grep -q '^取证结论=' || { echo '缺结论行：末 3 行内没有以「取证结论=」开头的行'; rc=1; }
hits=0
rule() { # $1=规则名 $2=正则 $3=文件
  local ln
  while IFS= read -r ln; do
    [ -n "$ln" ] && { echo "疑似凭据（$1）：$(basename "$3") 行 $ln"; hits=$((hits + 1)); }
  done < <(grep -n -I -E "$2" "$3" 2>/dev/null | cut -d: -f1)
  return 0
}
for f in "$CARD" ${@+"$@"}; do
  [ -f "$f" ] || continue
  rule '接口令牌'     'Bearer +[A-Za-z0-9._~+/=-]{12,}'                                   "$f"
  rule '密钥形态'     '(sk|key|token)[_-][A-Za-z0-9_-]{16,}'                             "$f"
  rule '口令明文参数' 'mysql.* -p[^$*"\\ ]'                                               "$f"
  rule '口令赋值'     '(password|passwd|secret|api[_-]?key|access[_-]?key|token) *[:=] *[^ *<$]{6,}' "$f"
  rule '中文口令赋值' '(口令|密码|密钥)[:：=] *[A-Za-z0-9]{6,}'                            "$f"
  rule '长十六进制'   '[A-Fa-f0-9]{40,}'                                                 "$f"
  rule '长串'         '[A-Za-z0-9+=_-]{48,}'                                              "$f"
  rule 'JWT 形态'     'eyJ[A-Za-z0-9_-]{6,}\.eyJ[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{8,}'     "$f"
  rule '口令环境变量字面量' '(PASSWORD|PASSWD|SECRET|TOKEN)[A-Z_]*(["'"'"']\] *= *|["'"'"'] *, *)["'"'"'][^"'"'"']{4,}' "$f"
done
echo "摘要卡自检：$n 行（上限 $MAX）；凭据扫描 $hits 处疑似（共 $(($# + 1)) 个文件）"
[ "$rc" -eq 0 ] && [ "$hits" -eq 0 ]
