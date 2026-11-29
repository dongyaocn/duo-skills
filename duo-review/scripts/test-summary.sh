#!/usr/bin/env bash
set -u

if [ "$#" -eq 0 ]; then
  echo "usage: bash $0 <日志文件> [<日志文件> ...]" >&2
  exit 2
fi

rc=0
for file in "$@"; do
  if [ ! -f "$file" ] || [ ! -r "$file" ]; then
    echo "cannot read: $file" >&2
    rc=2
    continue
  fi

  echo "== $file =="
  summary=""
  while IFS= read -r line || [ -n "$line" ]; do
    case "$line" in
      *PASS=*FAIL=*|*FAIL=*PASS=*)
        summary="$line"
        ;;
    esac
  done < "$file"

  file_rc=0
  if [ -n "$summary" ]; then
    printf '%s\n' "$summary"
    case "$summary" in
      *FAIL=0*) ;;
      *FAIL=*) file_rc=1 ;;
    esac
  else
    tail_output="$(tail -n 3 -- "$file")"
    if [ -n "$tail_output" ]; then
      while IFS= read -r line || [ -n "$line" ]; do
        printf 'tail: %s\n' "$line"
      done <<<"$tail_output"
    fi
  fi

  failure_count=0
  shown_count=0
  overflow=0
  while IFS= read -r line || [ -n "$line" ]; do
    if [ "$line" = "$summary" ]; then
      continue
    fi
    case "$line" in
      *SKIP*) continue ;;
    esac
    if /usr/bin/grep -Eq 'XX |FAIL |FATAL' <<<"$line"; then
      failure_count=$((failure_count + 1))
      if [ "$shown_count" -lt 20 ]; then
        printf '%s\n' "${line:0:200}"
        shown_count=$((shown_count + 1))
      else
        overflow=$((overflow + 1))
      fi
    fi
  done < "$file"

  if [ "$overflow" -gt 0 ]; then
    printf '…另有 %d 条失败行\n' "$overflow"
  fi
  if [ "$file_rc" -eq 0 ] && [ "$failure_count" -gt 0 ]; then
    file_rc=1
  fi
  if [ "$file_rc" -gt "$rc" ]; then
    rc="$file_rc"
  fi
done

exit "$rc"
