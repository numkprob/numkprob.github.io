#!/usr/bin/env python3
"""自分の路線網を読み取る道具（Branch Line 設計書 4.6）。

指定したフォルダの下にある Git のリポジトリを探し、様子を JSON に書き出す。
書き出した JSON は、Branch Line の「自分の路線網」の画面で読み込む（ブラウザの中だけに置かれ、どこにも送られない）。

決まり
  - 読むだけで、何も書き換えない。git status もファイルを書かない形（GIT_OPTIONAL_LOCKS=0）で呼ぶ。
    fetch もしない（ネットにつながない）。進み・遅れの数は「最後に fetch した時点」の本社との比べ。
  - SSH の鍵の中身は読まない。~/.ssh/config のホストの別名と、鍵のファイルの名前だけ。
  - メールアドレスそのものは出さない。「公開用（users.noreply.github.com）か」だけ。
  - リモートの URL に入ったユーザー名・パスワードは消す。鍵らしい文字列は出力から消す。
  - Python の標準ライブラリだけ（Python 3.6 以上。Windows・macOS・Linux）。

使い方
    python git-map.py ~/Research ~/dev ~/automation      → git-map-pc.json ができる
    python3 git-map.py ~ --name lab                      → git-map-lab.json（研究室の計算機など）
    python3 git-map.py ~ --name lab --fast               → 履歴の大きいファイルを調べない（速い）

主なオプション
    --name 名前     計算機の呼び名（ゲームの「街」の名前）。既定は Windows・Mac なら pc、ほかは server
    --out ファイル  書き出す先（既定は git-map-<名前>.json。- なら画面に出す）
    --depth N       リポジトリを探す深さ（既定 4）
    --big-mb N      「大きいファイル」とみなす大きさ（MB、既定 5）
    --fast          履歴の中の大きいファイル・メールを調べない（今の版のファイルだけ見る）
    --skip 名前     探さないフォルダの名前を足す（何度でも）
"""

import argparse
import datetime
import json
import os
import platform
import re
import subprocess
import sys

FORMAT = 1
CAP_BRANCHES = 60
CAP_FILES = 20
CAP_WALK = 20000
TIMEOUT = 90
MAX_HISTORY_MB = 1500  # .git がこれより大きいときは履歴を調べない（ログインノードでも軽く済むように）

SKIP_DIRS = {
    'node_modules', '.venv', 'venv', '__pycache__', '.cache', '.tox', '.mypy_cache', '.pytest_cache',
    'site-packages', 'AppData', 'Library', 'miniconda3', 'anaconda3', 'miniforge3', 'mambaforge',
    '$RECYCLE.BIN', 'System Volume Information',
}

# 入れるべきでないものの見分け方（ファイルの名前だけで見る。中身は読まない）
RISKY = [
    ('key', re.compile(r'(^|/)(id_rsa|id_dsa|id_ecdsa|id_ed25519)(_[^/]*)?$|\.(pem|key|p12|pfx)$|(^|/)\.env(\.[^/]*)?$|(^|/)(credentials|secrets?)\.(json|ya?ml|txt)$|(^|/)keys\.env$', re.I)),
    ('model', re.compile(r'\.(pt|pth|ckpt|h5|hdf5|onnx|safetensors|pkl|pickle|joblib|bin)$', re.I)),
    ('document', re.compile(r'\.(pdf|docx?|pptx?|xlsx?)$', re.I)),
    ('data', re.compile(r'\.(npy|npz|parquet|feather|sqlite3?|db|lmdb|mdb|xyz|sdf|mol2|cif|traj|extxyz)$', re.I)),
    ('archive', re.compile(r'\.(zip|tar|gz|tgz|bz2|xz|7z|rar)$', re.I)),
]
CODE_FILE = re.compile(r'\.(py|ipynb|r|jl|sh|ps1|psm1|bat|cmd|c|cc|cpp|h|hpp|f90|js|ts|tex|m|java|go|rs|toml|ya?ml|cfg)$|^(makefile|dockerfile|requirements\.txt|environment\.ya?ml)$', re.I)

SECRET = re.compile(
    r'gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|-----BEGIN [A-Z ]+-----|glpat-[A-Za-z0-9_-]{20,}'
    r'|xox[abprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16}|sk-[A-Za-z0-9_-]{20,}')

HOME = os.path.realpath(os.path.expanduser('~'))
ENV = dict(os.environ, GIT_OPTIONAL_LOCKS='0', GIT_TERMINAL_PROMPT='0', LC_ALL='C', LANG='C')
GIT = ['git', '-c', 'core.quotepath=false', '-c', 'core.fsmonitor=false', '-c', 'color.ui=false']


# ------------------------------------------------------------
# 道具
# ------------------------------------------------------------

def git(args, cwd=None, timeout=TIMEOUT, stdin=None):
    """git を読むだけのコマンドで呼ぶ。(終了コード, 出力) を返す。時間切れは (-1, '')"""
    try:
        p = subprocess.run(
            GIT + args, cwd=cwd, env=ENV, input=stdin, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            timeout=timeout, universal_newlines=True, encoding='utf-8', errors='replace')
        return p.returncode, p.stdout
    except subprocess.TimeoutExpired:
        return -1, ''
    except OSError:
        return -2, ''


def show_path(path):
    """ホームからの道筋（~/…）にし、区切りを / にそろえる"""
    real = os.path.realpath(path)
    if real == HOME:
        return '~'
    if real.startswith(HOME + os.sep):
        return '~/' + os.path.relpath(real, HOME).replace(os.sep, '/')
    return real.replace(os.sep, '/')


def iso_date(ts):
    return datetime.datetime.fromtimestamp(ts).strftime('%Y-%m-%d')


def dir_size(path, cap=None):
    """フォルダの大きさ（バイト）と数えたファイルの数。cap を超えたら数えるのをやめる"""
    total, count, capped = 0, 0, False
    stack = [path]
    while stack:
        d = stack.pop()
        try:
            with os.scandir(d) as it:
                for e in it:
                    try:
                        if e.is_symlink():
                            continue
                        if e.is_dir():
                            stack.append(e.path)
                        else:
                            total += e.stat().st_size
                            count += 1
                    except OSError:
                        continue
                    if cap and count >= cap:
                        return total, count, True
        except OSError:
            continue
    return total, count, capped


def mb(n):
    return round(n / 1048576, 1)


def risky_kind(path):
    for kind, rx in RISKY:
        if rx.search(path):
            return kind
    return None


def email_kind(email):
    e = (email or '').strip().lower()
    if not e:
        return 'placeholder'
    if e.endswith('@users.noreply.github.com') or e == 'noreply@github.com':
        return 'noreply'
    if re.search(r'@(example\.(com|org|net)|localhost|.*\.local|\(none\))$', e) or re.match(r'^(you|your[-_.]?(email|name)?|user|email)@', e):
        return 'placeholder'
    return 'other'


def redact(value):
    """鍵らしい文字列を出力から消す"""
    if isinstance(value, str):
        return SECRET.sub('（鍵らしい文字列のため省略）', value)
    if isinstance(value, list):
        return [redact(v) for v in value]
    if isinstance(value, dict):
        return {k: redact(v) for k, v in value.items()}
    return value


# ------------------------------------------------------------
# SSH の設定（ホストの別名と鍵のファイル名だけ。鍵の中身は読まない）
# ------------------------------------------------------------

def read_ssh():
    folder = os.path.join(HOME, '.ssh')
    hosts = []
    cur = []
    try:
        with open(os.path.join(folder, 'config'), encoding='utf-8', errors='replace') as f:
            for raw in f:
                line = raw.strip()
                if not line or line.startswith('#'):
                    continue
                m = re.match(r'(\S+)\s*=?\s*(.*)$', line)
                if not m:
                    continue
                key, val = m.group(1).lower(), m.group(2).strip().strip('"')
                if key == 'host':
                    cur = [{'alias': a, 'hostName': None, 'keyFile': None}
                           for a in val.split() if not any(c in a for c in '*?!')]
                    hosts.extend(cur)
                elif key == 'match':
                    cur = []
                elif key == 'hostname':
                    for h in cur:
                        h['hostName'] = val
                elif key == 'identityfile':
                    for h in cur:
                        h['keyFile'] = h['keyFile'] or os.path.basename(val.replace('\\', '/'))
    except OSError:
        pass
    for h in hosts:
        h['github'] = (h['hostName'] or h['alias']).lower() in ('github.com', 'ssh.github.com')
    keys = []
    try:
        names = set(os.listdir(folder))
        for n in sorted(names):
            if n.endswith('.pub') and n[:-4] in names:
                keys.append(n[:-4])
            elif n.endswith('.pub'):
                keys.append(n)
    except OSError:
        pass
    return {'hosts': hosts, 'keyFiles': keys}


# ------------------------------------------------------------
# リモートの URL
# ------------------------------------------------------------

def parse_remote(url, ssh_hosts):
    """URL から、認証情報を消した URL・本社の名前（github.com など）・owner/repo・方式を取り出す"""
    u = url.strip()
    out = {'url': u, 'host': None, 'repo': None, 'protocol': 'other'}
    m = re.match(r'^(https?)://(?:[^@/]+@)?([^/:]+)(?::\d+)?/(.+?)/?$', u)
    if m:
        out['protocol'] = 'https'
        out['host'] = m.group(2).lower()
        path = m.group(3)
        out['url'] = '%s://%s/%s' % (m.group(1), m.group(2), path)
    else:
        m = re.match(r'^ssh://(?:([^@/]+)@)?([^/:]+)(?::\d+)?/(.+?)/?$', u) or re.match(r'^(?:([^@/:]+)@)?([^/:]+):(?!//)(.+?)/?$', u)
        if m and not re.match(r'^[A-Za-z]:[\\/]', u):
            out['protocol'] = 'ssh'
            alias = m.group(2)
            path = m.group(3)
            real = alias
            for h in ssh_hosts:
                if h['alias'] == alias and h['hostName']:
                    real = h['hostName']
            out['host'] = real.lower()
            if real != alias:
                out['alias'] = alias
            out['url'] = ('%s@%s:%s' % (m.group(1), alias, path)) if m.group(1) else '%s:%s' % (alias, path)
        else:
            out['protocol'] = 'local'
            out['host'] = 'local'
            out['url'] = show_path(u) if os.path.exists(u) else u.replace('\\', '/')
            return out
    path = re.sub(r'\.git$', '', path)
    parts = path.split('/')
    if len(parts) >= 2:
        out['repo'] = '/'.join(parts[-2:])
    if out['host'] == 'ssh.github.com':
        out['host'] = 'github.com'
    return out


# ------------------------------------------------------------
# リポジトリ1つを読む
# ------------------------------------------------------------

def read_repo(top, ssh_hosts, big_mb, fast, my_emails):
    rec = {'path': show_path(top), 'name': os.path.basename(top)}
    code, gitdir = git(['rev-parse', '--absolute-git-dir'], cwd=top)
    if code != 0:
        rec['error'] = 'リポジトリとして読めませんでした（持ち主が違う・壊れている など）'
        return rec
    gitdir = gitdir.strip()

    # 今のブランチ
    code, out = git(['symbolic-ref', '-q', '--short', 'HEAD'], cwd=top)
    rec['branch'] = out.strip() if code == 0 else None
    rec['detached'] = code != 0
    if code != 0:
        _, out = git(['rev-parse', '--short', 'HEAD'], cwd=top)
        rec['detachedAt'] = out.strip() or None

    # ブランチの一覧と、本社との進み・遅れ（最後に fetch した時点）
    _, out = git(['for-each-ref', '--format=%(refname:short)%00%(upstream:short)%00%(upstream:track)', 'refs/heads'], cwd=top)
    branches = []
    for line in out.splitlines():
        parts = line.split('\0')
        if len(parts) < 3:
            continue
        name, up, track = parts
        b = {'name': name, 'upstream': up or None, 'ahead': 0, 'behind': 0, 'gone': 'gone' in track}
        m = re.search(r'ahead (\d+)', track)
        if m:
            b['ahead'] = int(m.group(1))
        m = re.search(r'behind (\d+)', track)
        if m:
            b['behind'] = int(m.group(1))
        branches.append(b)
    rec['branchCount'] = len(branches)
    rec['branches'] = branches[:CAP_BRANCHES]
    cur = next((b for b in branches if b['name'] == rec['branch']), None)
    rec['ahead'] = cur['ahead'] if cur else 0
    rec['behind'] = cur['behind'] if cur else 0

    # リモート
    _, out = git(['config', '--get-regexp', r'^remote\..*\.url$'], cwd=top)
    remotes = []
    for line in out.splitlines():
        m = re.match(r'^remote\.(.+)\.url\s+(.*)$', line)
        if m:
            r = parse_remote(m.group(2), ssh_hosts)
            r['name'] = m.group(1)
            remotes.append(r)
    rec['remotes'] = remotes
    # 本社のどの札からもたどれない駅の数（push していない駅。最後に fetch した時点）
    if remotes:
        for b in rec['branches']:
            code, out = git(['rev-list', '--count', 'refs/heads/' + b['name'], '--not', '--remotes'], cwd=top)
            b['unpushed'] = int(out.strip()) if code == 0 and out.strip().isdigit() else None
    code, out = git(['symbolic-ref', '-q', '--short', 'refs/remotes/origin/HEAD'], cwd=top)
    rec['remoteDefault'] = out.strip().split('/', 1)[-1] if code == 0 and out.strip() else None

    # まだコミットしていない変更
    _, out = git(['status', '--porcelain', '--ignore-submodules=dirty'], cwd=top)
    lines = [l for l in out.splitlines() if l.strip()]
    rec['dirty'] = sum(1 for l in lines if not l.startswith('??'))
    rec['untrackedFiles'] = sum(1 for l in lines if l.startswith('??'))
    _, out = git(['stash', 'list'], cwd=top)
    rec['stashes'] = len([l for l in out.splitlines() if l.strip()])

    # コミットの数・最後のコミット・最後の fetch
    code, out = git(['rev-list', '--count', 'HEAD'], cwd=top)
    rec['commits'] = int(out.strip()) if code == 0 and out.strip().isdigit() else 0
    code, out = git(['log', '-1', '--format=%ct'], cwd=top)
    rec['lastCommit'] = iso_date(int(out.strip())) if code == 0 and out.strip().isdigit() else None
    fh = os.path.join(gitdir, 'FETCH_HEAD')
    rec['lastFetch'] = iso_date(os.path.getmtime(fh)) if os.path.exists(fh) else None

    size, _, _ = dir_size(gitdir)
    rec['gitSizeMB'] = mb(size)

    # この版（HEAD）のファイル
    big_bytes = big_mb * 1048576
    head_files = {}
    code, out = git(['ls-tree', '-r', '-l', '-z', 'HEAD'], cwd=top)
    if code == 0:
        for entry in out.split('\0'):
            m = re.match(r'^\d+ blob [0-9a-f]+\s+(\d+|-)\t(.+)$', entry)
            if m:
                head_files[m.group(2)] = int(m.group(1)) if m.group(1).isdigit() else 0

    big, risky = {}, {}
    for p, s in head_files.items():
        if s >= big_bytes:
            big[p] = {'path': p, 'sizeMB': mb(s), 'inHead': True}
        k = risky_kind(p)
        if k:
            risky[p] = {'path': p, 'kind': k, 'inHead': True}

    # 履歴の中のファイル（消したあとも .git に残っているもの）
    rec['historyScanned'] = False
    if not fast and rec['gitSizeMB'] <= MAX_HISTORY_MB and rec['commits']:
        code1, objs = git(['rev-list', '--objects', '--all'], cwd=top)
        code2, sizes = git(['cat-file', '--batch-all-objects', '--batch-check=%(objectname) %(objecttype) %(objectsize)'], cwd=top)
        if code1 == 0 and code2 == 0:
            rec['historyScanned'] = True
            path_of = {}
            for line in objs.splitlines():
                sha, _, p = line.partition(' ')
                if p and sha not in path_of:
                    path_of[sha] = p
                    k = risky_kind(p)
                    if k and p not in risky:
                        risky[p] = {'path': p, 'kind': k, 'inHead': p in head_files}
            for line in sizes.splitlines():
                parts = line.split()
                if len(parts) == 3 and parts[1] == 'blob' and parts[2].isdigit() and int(parts[2]) >= big_bytes:
                    p = path_of.get(parts[0])
                    if p and (p not in big or big[p]['sizeMB'] < mb(int(parts[2]))):
                        big[p] = {'path': p, 'sizeMB': mb(int(parts[2])), 'inHead': p in head_files}
        # 作者のメール（メールそのものは出さない）
        code, out = git(['log', '--all', '--format=%ae'], cwd=top)
        if code == 0:
            counts = {'noreply': 0, 'placeholder': 0, 'other': 0}
            others, mine = set(), 0
            for e in out.splitlines():
                k = email_kind(e)
                counts[k] += 1
                if k == 'other':
                    others.add(e.strip().lower())
                if e.strip().lower() in my_emails or k == 'noreply':
                    mine += 1
            counts['otherKinds'] = len(others)
            rec['authorEmails'] = counts
            rec['authoredByMe'] = mine

    rec['bigFileCount'] = len(big)
    rec['bigFiles'] = sorted(big.values(), key=lambda x: -x['sizeMB'])[:CAP_FILES]
    rec['riskyFileCount'] = len(risky)
    order = {'key': 0, 'model': 1, 'data': 2, 'document': 3, 'archive': 4}
    rec['riskyFiles'] = sorted(risky.values(), key=lambda x: (order[x['kind']], x['path']))[:CAP_FILES]

    # このリポジトリだけの名前・メールの上書き
    code, out = git(['config', '--local', '--get', 'user.email'], cwd=top)
    rec['localEmail'] = {'isNoreply': email_kind(out.strip()) == 'noreply'} if code == 0 and out.strip() else None
    return rec


# ------------------------------------------------------------
# フォルダを探す
# ------------------------------------------------------------

def is_repo_dir(path):
    return os.path.exists(os.path.join(path, '.git'))


def broken_git(path):
    """中身のない .git フォルダ（HEAD がない）"""
    g = os.path.join(path, '.git')
    return os.path.isdir(g) and not os.path.exists(os.path.join(g, 'HEAD'))


def walk(root, depth, skip):
    """root の下のリポジトリを探す（リポジトリの中も、別のリポジトリが入っていないか探す）"""
    found = []
    stack = [(root, 0, None)]
    while stack:
        d, lv, parent = stack.pop()
        here = parent
        if is_repo_dir(d) and not broken_git(d):
            found.append((d, parent))
            here = d
        if lv >= depth:
            continue
        try:
            with os.scandir(d) as it:
                subs = sorted(e.path for e in it if e.is_dir(follow_symlinks=False)
                              and not e.name.startswith('.') and e.name not in skip)
        except OSError:
            continue
        for s in reversed(subs):
            stack.append((s, lv + 1, here))
    return found


def sub_has_code(path):
    """一つ下のフォルダ（src・scripts など）にコードがあるか"""
    try:
        with os.scandir(path) as it:
            return any(e.is_file(follow_symlinks=False) and CODE_FILE.search(e.name) for e in it)
    except OSError:
        return False


def project_info(path, repo_set, skip, depth=0):
    """Git で管理していないフォルダを調べる。リポジトリを含むだけの入れ物なら、中を調べる"""
    try:
        with os.scandir(path) as it:
            entries = [e for e in it if not e.name.startswith('.') and e.name not in skip]
    except OSError:
        return []
    files = [e for e in entries if e.is_file(follow_symlinks=False)]
    dirs = [e for e in entries if e.is_dir(follow_symlinks=False)]
    inside = [r for r in repo_set if r.startswith(path + os.sep)]
    direct_code = any(CODE_FILE.search(f.name) for f in files)
    if inside and not direct_code and depth < 2:
        out = []
        for d in dirs:
            if d.path in repo_set:
                continue
            out.extend(project_info(d.path, repo_set, skip, depth + 1))
        return out
    if not files and not dirs:
        return []
    has_code = direct_code or any(sub_has_code(d.path) for d in dirs[:50])
    size, count, capped = dir_size(path, CAP_WALK)
    try:
        mtime = iso_date(os.path.getmtime(path))
    except OSError:
        mtime = None
    return [{
        'path': show_path(path), 'name': os.path.basename(path),
        'files': count, 'filesCapped': capped, 'sizeMB': mb(size),
        'codeFiles': has_code, 'containsRepos': len(inside), 'modified': mtime,
    }]


# ------------------------------------------------------------
# 計算機の設定
# ------------------------------------------------------------

def read_config():
    def get(*args):
        code, out = git(['config'] + list(args), cwd=HOME)
        return out.strip() if code == 0 and out.strip() else None

    email = get('--global', '--get', 'user.email')
    g_branch = get('--global', '--get', 'init.defaultBranch')
    s_branch = get('--system', '--get', 'init.defaultBranch')
    cfg = {
        'nameSet': bool(get('--global', '--get', 'user.name')),
        'emailSet': bool(email),
        'emailIsNoreply': email_kind(email) == 'noreply' if email else False,
        'defaultBranch': g_branch or s_branch,
        'defaultBranchFrom': 'global' if g_branch else ('system' if s_branch else None),
        'editor': get('--global', '--get', 'core.editor'),
        'autocrlf': get('--global', '--get', 'core.autocrlf') or get('--system', '--get', 'core.autocrlf'),
        'credentialHelper': get('--global', '--get', 'credential.helper') or get('--system', '--get', 'credential.helper'),
        'pullRebase': get('--global', '--get', 'pull.rebase'),
    }
    if cfg['credentialHelper']:
        # 道筋の入った書き方（!"C:/…/gh.exe" auth git-credential など）は、名前だけにする
        h = cfg['credentialHelper']
        cfg['credentialHelper'] = 'gh' if 'gh' in os.path.basename(h.split()[0].strip('!"\'')) else os.path.basename(h.split()[0].strip('!"\''))
    return cfg, {e for e in [email] if e}


# ------------------------------------------------------------
# 本体
# ------------------------------------------------------------

def scan(roots, name, depth=4, big_mb=5, fast=False, skip=()):
    skip_set = SKIP_DIRS | set(skip)
    ssh = read_ssh()
    config, my_emails = read_config()
    repo_paths, seen = [], set()
    broken = []
    for root in roots:
        root = os.path.realpath(os.path.expanduser(root))
        if not os.path.isdir(root):
            continue
        if broken_git(root):
            broken.append({'path': show_path(root), 'reason': 'empty'})
        for top, parent in walk(root, depth, skip_set):
            if top not in seen:
                seen.add(top)
                repo_paths.append((top, parent))
        # 下のフォルダの中の空の .git も探す（浅く）
        try:
            for e in os.scandir(root):
                if e.is_dir(follow_symlinks=False) and not e.name.startswith('.') and broken_git(e.path):
                    broken.append({'path': show_path(e.path), 'reason': 'empty'})
        except OSError:
            pass
    repo_set = {p for p, _ in repo_paths}
    repos = []
    for top, parent in repo_paths:
        r = read_repo(top, ssh['hosts'], big_mb, fast, my_emails)
        r['nestedIn'] = show_path(parent) if parent else None
        repos.append(r)
        print('  読んだ：%s' % r['path'], file=sys.stderr)

    untracked = []
    for root in roots:
        root = os.path.realpath(os.path.expanduser(root))
        if not os.path.isdir(root) or root in repo_set:
            continue
        try:
            children = sorted(e.path for e in os.scandir(root)
                              if e.is_dir(follow_symlinks=False) and not e.name.startswith('.') and e.name not in skip_set)
        except OSError:
            continue
        for c in children:
            if c in repo_set or broken_git(c):
                continue
            untracked.extend(project_info(c, repo_set, skip_set))

    _, ver = git(['--version'])
    system = platform.system().lower()
    return redact({
        'tool': 'git-map', 'format': FORMAT,
        'machine': name,
        'kind': 'pc' if system in ('windows', 'darwin') else 'server',
        'os': system,
        'scannedAt': datetime.datetime.now().replace(microsecond=0).isoformat(),
        'roots': [show_path(os.path.expanduser(r)) for r in roots],
        'git': (re.search(r'\d+\.\d+\.\d+', ver) or [None])[0] if ver else None,
        'options': {'depth': depth, 'bigMB': big_mb, 'fast': fast},
        'config': config,
        'ssh': ssh,
        'repos': repos,
        'untracked': untracked,
        'brokenGit': broken,
    })


def main(argv=None):
    ap = argparse.ArgumentParser(description='自分の路線網を読み取る（読むだけ。何も書き換えない）')
    ap.add_argument('roots', nargs='*', default=['~'], help='探すフォルダ（いくつでも。既定はホーム）')
    default_name = 'pc' if platform.system().lower() in ('windows', 'darwin') else 'server'
    ap.add_argument('--name', default=default_name, help='計算機の呼び名（既定 %s）' % default_name)
    ap.add_argument('--out', default=None, help='書き出す先（既定 git-map-<名前>.json。- なら画面に出す）')
    ap.add_argument('--depth', type=int, default=4)
    ap.add_argument('--big-mb', type=float, default=5)
    ap.add_argument('--fast', action='store_true', help='履歴の中は調べない')
    ap.add_argument('--skip', action='append', default=[], help='探さないフォルダの名前')
    a = ap.parse_args(argv)
    if not re.match(r'^[\w.-]{1,32}$', a.name, re.U):
        ap.error('--name は 32 文字までの英数字・_・-・. にしてください')

    print('路線網を読んでいます（読むだけ。何も書き換えません）…', file=sys.stderr)
    data = scan(a.roots, a.name, a.depth, a.big_mb, a.fast, a.skip)
    text = json.dumps(data, ensure_ascii=False, indent=1)
    if a.out == '-':
        sys.stdout.write(text + '\n')
    else:
        out = a.out or 'git-map-%s.json' % a.name
        with open(out, 'w', encoding='utf-8', newline='\n') as f:
            f.write(text + '\n')
        print('書き出しました：%s（リポジトリ %d・Git なしのフォルダ %d）' % (
            os.path.abspath(out), len(data['repos']), len(data['untracked'])), file=sys.stderr)
        print('Branch Line の「自分の路線網」で、このファイルを読み込んでください。', file=sys.stderr)
    return 0


if __name__ == '__main__':
    sys.exit(main())
