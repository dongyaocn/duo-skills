#!/usr/bin/env bash
# 会话登录模板：curl AJAX 登录（绕过表单非核心校验）→ cookie jar。
# 按目标系统替换三处：BASE、账号字段名（username/account/phone...）、登录路径。
# 用法：bash cookie-login.sh <base_url> <login_path> <user_field> <user> <pass_field> <pass> <out_jar>
set -u
BASE="$1"; LOGIN="$2"; UF="$3"; U="$4"; PF="$5"; P="$6"; JAR="$7"
mkdir -p "$(dirname "$JAR")"; rm -f "$JAR"
# 1) 取表单 token（FastAdmin/ThinkPHP 类有 __token__；无则空串不影响）
TOK=$(curl -s -c "$JAR" "$BASE$LOGIN" | grep -o 'name="__token__" value="[^"]*"' | head -1 | sed 's/.*value="//;s/"//')
# 2) AJAX 提交登录
RESP=$(curl -s -b "$JAR" -c "$JAR" -X POST "$BASE$LOGIN" \
  -H "X-Requested-With: XMLHttpRequest" \
  --data-urlencode "__token__=$TOK" \
  --data-urlencode "$UF=$U" \
  --data-urlencode "$PF=$P" \
  --data-urlencode "keeplogin=1")
echo "登录响应: $(echo "$RESP" | head -c 120)"
# 判定：JSON code=1 视为成功（按目标系统实际信封调整）
echo "$RESP" | grep -q '"code":1' && echo "✓ 登录成功 cookie→$JAR" || { echo "✗ 登录失败"; exit 1; }
