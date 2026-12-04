#!/usr/bin/env python3
"""报告输出块独立复跑（duo-test）。

把完成报告里每个「$ cat <落盘文件>」块，按生成命令在 worktree 上重跑，输出一律改到验收方自己的目录，
再与报告里的块逐字比对。

生成命令以**代码块**为单位找，依次放宽：
  1. 块之前、写的就是这个文件的命令（取最近的一处）；
  2. 块之前、别的轮次的同名文件（去掉 rN- 前缀后同名）——历史块「命令写上一轮路径、块读本轮路径」的情形；
  3. 都没有时，块之后写同一个文件的命令（取最早的一处）。
找到写入点之后，取它所在的**整个代码块**当生成命令：先写文件、下一行追加退出码，或 heredoc 正文后面才重定向，
都是常见写法；一个代码块只执行一次，它的产物供引用它的各输出块比对。

隔离是结构性的，不靠叮嘱：重写后的命令里，每一个写出目标（>、>>、&>、tee）都必须落在输出目录内，且不得
再出现任何 /tmp/r<数字>- 路径（说明它把实施方的落盘文件当输入）；不满足的块按「未复跑」处理并判不一致——
宁可不跑，也不碰实施方的落盘文件。子进程带 PYTHONDONTWRITEBYTECODE=1，编译缓存（PYTHONPYCACHEPREFIX）
指向输出目录，不会往 worktree 里留 __pycache__。全部跑完后再核对实施方原文件指纹，被改动过就报警。

用法：rerun-report-blocks.py <报告.md> <worktree> <输出目录> --tag rN [--from <行号>] [--only <关键字>]
                          [--timeout <秒，每个代码块，默认 900>] [--json <结果.json>]
退出码：0 全部一致；1 有不一致或未复跑（含原文件被改动）；2 用法或环境错误（含一个块都没识别到）。
"""
import argparse
import difflib
import hashlib
import json
import os
import re
import subprocess
import sys

CAT = re.compile(r'^\$?\s*cat\s+/tmp/\S+\s*$')
# 前一个字符是 &、<、- 的不算重定向：&> 另算，<> 是读写打开，-> 是代码里的箭头
REDIRECT = re.compile(r'(?<![&<\-])>{1,2}\s*["\']?([^\s"\';&|)]+)')
AMP_REDIRECT = re.compile(r'&>\s*["\']?([^\s"\';&|)]+)')
TEE = re.compile(r'(?:^|[\s|])tee\s+(?:-a\s+)?["\']?([^\s"\';&|)]+)')
ROUND_TOKEN = re.compile(r'/tmp/r\d+-[A-Za-z0-9._+-]+')
DEVS = {'/dev/null', '/dev/stdout', '/dev/stderr'}
NVM = '[ ! -f ~/.nvm/nvm.sh ] || . ~/.nvm/nvm.sh >/dev/null 2>&1; '
HEREDOC = re.compile(r'<<-?\s*["\']?([A-Za-z_][A-Za-z0-9_]*)["\']?')


def read_blocks(path):
    """按行号读出全部围栏代码块：[{'start': 起始行号, 'lines': [(行号, 文本), …]}]。"""
    blocks, cur = [], None
    with open(path, encoding='utf-8') as f:
        lines = f.read().split('\n')
    for no, line in enumerate(lines, 1):
        if line.startswith('```'):
            if cur is None:
                cur = {'start': no, 'lines': []}
            else:
                blocks.append(cur)
                cur = None
        elif cur is not None:
            cur['lines'].append((no, line))
    return blocks


def write_targets(cmd):
    """命令里所有「写出去」的路径：>、>>、&>、tee。"""
    found = [m.group(1) for m in REDIRECT.finditer(cmd)]
    found += [m.group(1) for m in AMP_REDIRECT.finditer(cmd)]
    found += [m.group(1) for m in TEE.finditer(cmd)]
    return [t.strip('"\'') for t in found]


def bare(line):
    """代码块里的一行去掉「$ 」提示符。"""
    return line[2:] if line.startswith('$ ') else line


def shell_lines(block):
    """代码块里属于 shell 的行 [(行号, 原行)]：heredoc 正文不算——里面的 >、-> 是正文自己语言的符号。"""
    rows, end = [], None
    for no, line in block['lines']:
        if end is not None:
            if bare(line).strip() == end:
                end = None
            continue
        rows.append((no, line))
        m = HEREDOC.search(bare(line))
        if m and not bare(line).lstrip().startswith('#'):
            end = m.group(1)
    return rows


def block_writes(block):
    """一个代码块里写了哪些本轮落盘文件：[(行号, 路径)]，按出现顺序、去重。"""
    seen = []
    for no, line in shell_lines(block):
        cmd = bare(line)
        if '/tmp/' in cmd and not cmd.lstrip().startswith(('#', 'exit=')):
            for t in write_targets(cmd):
                m = ROUND_TOKEN.fullmatch(t)
                if m and (no, m.group(0)) not in seen:
                    seen.append((no, m.group(0)))
    return seen


def stem_of(name):
    return re.sub(r'^r\d+-', '', name)


def digest(path):
    try:
        with open(path, 'rb') as f:
            return hashlib.sha256(f.read()).hexdigest()[:12]
    except OSError:
        return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('report')
    ap.add_argument('worktree')
    ap.add_argument('out')
    ap.add_argument('--tag', required=True, help='轮次标签，如 r8：只复跑落盘路径带 /tmp/r8- 的块')
    ap.add_argument('--from', dest='from_line', type=int, default=0, help='只看此行号之后的块')
    ap.add_argument('--only', help='只看落盘路径含该关键字的块')
    ap.add_argument('--timeout', type=int, default=900, help='每个代码块复跑的超时秒数')
    ap.add_argument('--json', dest='json_path')
    a = ap.parse_args()
    if not os.path.isfile(a.report) or not os.path.isdir(a.worktree):
        print('报告或 worktree 不存在')
        return 2
    if not re.fullmatch(r'r\d+', a.tag):
        print('--tag 形如 r8')
        return 2
    out = os.path.abspath(a.out)
    os.makedirs(os.path.join(out, '_logs'), exist_ok=True)

    # 第一遍：收集「$ cat」块，以及每个代码块写了哪些落盘文件
    blocks = read_blocks(a.report)
    cat_blocks, writes = [], []
    for block in blocks:
        first_no, first = block['lines'][0] if block['lines'] else (block['start'], '')
        if CAT.match(first.strip()):
            cat_blocks.append({'line': first_no, 'path': first.strip().split()[-1],
                               'expect': [text for _, text in block['lines'][1:]], 'gen': None})
            writes.append([])
            continue
        writes.append(block_writes(block))
    writers = {}   # 落盘路径 → [(代码块序号, 行号)]
    for bid, rows in enumerate(writes):
        for no, token in rows:
            writers.setdefault(token, []).append((bid, no))

    def pick(path, name, before):
        """按「同路径 / 同名（去轮次前缀）」挑一处写入点。before=True 只看块之前，并取最近的一处。"""
        same = [(bid, no, token) for token, lst in writers.items()
                if (token == path or stem_of(os.path.basename(token)) == stem_of(name)) for bid, no in lst]
        for exact in (True, False):  # 先找路径完全一致的，再找同名的
            hit = [(bid, no) for bid, no, token in same if (token == path) == exact
                   and ((no < before) if before else True)]
            if hit:
                nos = [no for _, no in hit]
                bid, no = hit[nos.index(max(nos) if before else min(nos))]
                src = next(token for b, n, token in same if b == bid and n == no)
                return bid, ('' if os.path.basename(src) == name else f'（命令里写的是 {os.path.basename(src)}）')
        return None

    # 「输出文件」集合：报告里各输出块读的落盘文件 ∪ 各代码块写出的落盘文件（按文件名比，跨轮次同名也算）
    out_names = {os.path.basename(b['path']) for b in cat_blocks} | {os.path.basename(t) for t in writers}

    # 第二遍：给每个输出块找生成它的代码块；同一个代码块只执行一次
    results, weak, originals, plan = [], 0, {}, {}
    for blk in cat_blocks:
        path, name = blk['path'], os.path.basename(blk['path'])
        if f'/tmp/{a.tag}-' not in path or blk['line'] <= a.from_line or (a.only and a.only not in path):
            continue
        r = {'line': blk['line'], 'file': name, 'status': None, 'note': ''}
        results.append(r)
        found = pick(path, name, blk['line'])
        if found is None:  # 块之前没有：取块之后路径完全一致的那一处
            later = [(bid, no) for bid, no in writers.get(path, []) if no > blk['line']]
            if later:
                bid, no = later[[n for _, n in later].index(min(n for _, n in later))]
                found = (bid, f"（命令取自块之后，行 {no}）")
        if found is None:
            r.update(status='未复跑', note='找不到生成命令')
            continue
        bid, src_note = found
        weak += bool(src_note)
        r['note'] = src_note
        blk['gen'] = bid
        plan.setdefault(bid, []).append((blk, r))
        if digest(path) is not None:
            originals[path] = digest(path)

    env = dict(os.environ, PYTHONDONTWRITEBYTECODE='1', PYTHONPYCACHEPREFIX=os.path.join(out, '_pyc'))
    for bid, members in plan.items():
        block = blocks[bid]
        writable = {token for _, token in writes[bid]}
        stems = {stem_of(os.path.basename(b['path'])): os.path.join(out, os.path.basename(b['path'])) for b, _ in members}

        def sub(m):  # 写出目标一律改到验收方目录：与本组输出块同名的并到块文件，其余保留原文件名
            token = m.group(0)
            if token not in writable:
                return token
            return stems.get(stem_of(os.path.basename(token)), os.path.join(out, os.path.basename(token)))

        cmd = ROUND_TOKEN.sub(sub, '\n'.join(bare(line) for _, line in block['lines']))
        shell_no = {no for no, _ in shell_lines(block)}
        targets = [t for no, line in zip((no for no, _ in block['lines']), cmd.split('\n'))
                   if no in shell_no for t in write_targets(line) if t not in DEVS]
        outside = [t for t in targets if not os.path.abspath(t).startswith(out + os.sep)]
        # 只拦「把实施方的输出文件当输入」（那样重跑恒一致）；变体脚本这类输入文件不算
        left = sorted(p for p in set(ROUND_TOKEN.findall(cmd)) if os.path.basename(p) in out_names)
        if outside or left:
            for blk, r in members:
                if outside:
                    r.update(status='未复跑', note=(r['note'] + '；' if r['note'] else '') + '隔离校验未过：有写出目标不在验收方目录内（' + '、'.join(outside[:2]) + '）')
                elif blk['path'] in left:
                    r.update(status='未复跑', note='自引用块：命令读的就是自己的输出文件，重跑必然不一致')
                else:
                    r.update(status='未复跑', note='依赖实施方落盘文件作输入：' + '、'.join(left[:2]))
            continue
        produced = set(stems.values()) | {os.path.join(out, os.path.basename(t)) for t in targets}
        for mine in produced:
            if os.path.exists(mine):
                os.remove(mine)
        log = os.path.join(out, '_logs', f'block-{block["start"]}.log')
        try:
            with open(log, 'w', encoding='utf-8') as lf:
                # 括号各占一行：heredoc 的结束标记必须单独成行，不能被接上「)」
                subprocess.run(['bash', '-c', f'cd {json.dumps(a.worktree)} && {NVM}(\n{cmd}\n)'],
                               stdout=lf, stderr=subprocess.STDOUT, timeout=a.timeout, env=env)
        except subprocess.TimeoutExpired:
            for blk, r in members:
                r.update(status='未复跑', note=f'复跑超过 {a.timeout} 秒')
            continue
        for blk, r in members:
            mine = os.path.join(out, os.path.basename(blk['path']))
            if not os.path.exists(mine):
                r.update(status='未复跑', note=(r['note'] + '；' if r['note'] else '') + '复跑没有产出文件')
                continue
            with open(mine, encoding='utf-8', errors='replace') as f:
                actual = f.read().rstrip('\n')
            expect = '\n'.join(blk['expect']).rstrip('\n')
            if actual == expect:
                r['status'] = '一致'
            elif 'EROFS' in actual or 'Read-only file system' in actual:
                # 取证沙箱里 worktree 是只读的：类型检查、构建这类要写缓存的命令在这里跑不了，不算实施方的问题
                r.update(status='未复跑', note='环境受限：这条命令要往 worktree 写文件（缓存），只读的取证沙箱里跑不了——由编排方复跑')
            else:
                r['status'] = '不一致'
                r['diff'] = [d[:200] for d in list(difflib.unified_diff(
                    expect.split('\n'), actual.split('\n'), '报告', '复跑', lineterm='', n=0))[:8]]

    for r in results:
        print(f"{r['status']}   行{r['line']} {r['file']}{r['note']}")
        for d in r.get('diff', []):
            print('    ' + d)
    if not results:
        # 一个块都没识别到多半是标签、行号或报告形态不对：按环境错误退出，不许静默报「全部一致」
        print(f"没有可复跑的块：报告里找不到落盘路径带 /tmp/{a.tag}- 的「$ cat」块"
              f"（行号 > {a.from_line}{'，关键字 ' + a.only if a.only else ''}）；报告里共有 {len(cat_blocks)} 个「$ cat /tmp/…」块")
        return 2
    tally = {s: sum(1 for r in results if r['status'] == s) for s in ('一致', '不一致', '未复跑')}
    touched = [p for p, h in originals.items() if digest(p) != h]
    print(f"合计：一致 {tally['一致']}，不一致 {tally['不一致']}，未复跑 {tally['未复跑']}；"
          f"其中靠回溯或后置命令找到的 {weak} 个（标签 {a.tag}；输出目录 {out}）")
    if touched:
        print(f"报警：实施方的 {len(touched)} 个落盘文件在复跑期间被改动：" + '、'.join(os.path.basename(p) for p in touched[:5]))
    if a.json_path:
        with open(a.json_path, 'w', encoding='utf-8') as f:
            json.dump({'tag': a.tag, 'tally': tally, 'weak': weak, 'touched': touched, 'results': results},
                      f, ensure_ascii=False, indent=1)
    return 1 if (tally['不一致'] or tally['未复跑'] or touched) else 0


if __name__ == '__main__':
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        print('被中断：结果不完整，按未完成处理')
        sys.exit(1)
