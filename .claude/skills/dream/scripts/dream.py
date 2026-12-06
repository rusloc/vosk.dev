#!/usr/bin/env python3
"""dream.py - deterministic pre-pass for the dreamer agent. Standard library only. No model calls, no network.

It reads a lot and prints a little, so the dreamer model spends its tokens on judgement, not on reading.

  dream.py [--project DIR] [--kit DIR] [--transcripts DIR] [--days N] <command>

Commands:
  due       which dreams are owed: past days with logs but no dream file; whether the weekly pass is owed
  friction  mine Claude Code session transcripts for friction signals -> .log/dreams/friction.jsonl (append-only)
  patterns  group the friction ledger across sessions and days; flag repeats, and repeats that came back after a rule
  usage     skill, reference-file and agent usage plus cost per day -> .log/dreams/skill-usage.json
  scan      agent memory caps and dead links, broken agent->skill links, log hygiene, Optima summary
  skills    static metrics per skill: size, orphans, dead links, duplicates, freshness due, usage   (weekly)
  daily     friction + patterns + usage + scan + due, in one worklist
  weekly    daily + skills

Paths (all relative to --project, default the current folder):
  logs          .log/daily, .log/coms, .log/dreams
  agent memory  .claude/agent-memory/<agent>/MEMORY.md
  skills        .claude/skills, else .skills (the kit layout)
  agents        .claude/agents, else .agents
  transcripts   ~/.claude/projects/<encoded project path>   (override: --transcripts or $CLAUDE_PROJECTS_DIR)
  kit           --kit, else $AI_KIT_DIR                       (only its .kit/inbox is counted)
"""
import argparse
import collections
import datetime
import hashlib
import json
import os
import pathlib
import re
import subprocess
import sys

MEMORY_CAP, TOPIC_CAP, ENTRY_CAP, PLAN_CAP_CHARS = 150, 400, 150, 12000
FRESH_DAYS = {"high": 30, "medium": 90, "low": 365}
SECRET = re.compile(r"(?i)(password|pwd|secret|api[_-]?key|token)\s*[=:]\s*\S+|eyJ[A-Za-z0-9_-]{20,}|[\w.+-]+@[\w-]+\.[\w.]+")
CORRECTION = re.compile(
    r"(?i)(^|\W)(no[,.!] |nope|wrong|incorrect|not what i|that'?s not (what|right|it)|i (said|told you|asked for|meant)|"
    r"why did you|you (forgot|missed|ignored|broke|skipped|didn'?t)|still (not|broken|wrong|fail)|"
    r"revert|undo\b|roll ?back|as i said|i already (said|told|asked)|should(n'?t| not) have|not working|doesn'?t work)")
DATE = re.compile(r"\d{4}-\d{2}-\d{2}")
LINK = re.compile(r"\]\(([^)#\s]+)(?:#[^)]*)?\)")
ERROR_KINDS = (
    ("denied", r"permission|denied|doesn'?t want to proceed|user rejected|declined|not allowed"),
    ("bad_call", r"inputvalidationerror|invalid input|missing required|unknown tool|no such tool"),
    ("edit_miss", r"has not been read|string to replace not found|old_string|found \d+ matches"),
    ("not_found", r"no such file|does not exist|cannot find|not found|enoent"),
    ("timeout", r"timed out|timeout"),
)
TODAY = datetime.date.today()


def out(text=""):
    print(text)


# ---------- paths ----------

def project_paths(args):
    root = pathlib.Path(args.project or ".").resolve()
    first = lambda *names: next((root / n for n in names if (root / n).is_dir()), root / names[0])
    return {
        "root": root, "log": root / ".log", "dreams": root / ".log" / "dreams",
        "memory": root / ".claude" / "agent-memory",
        "skills": first(".claude/skills", ".skills"), "agents": first(".claude/agents", ".agents"),
    }


def transcripts_dir(args, root):
    if args.transcripts:
        return pathlib.Path(args.transcripts)
    base = pathlib.Path(os.environ.get("CLAUDE_PROJECTS_DIR") or pathlib.Path.home() / ".claude" / "projects")
    want = re.sub(r"[^A-Za-z0-9]", "-", str(root)).lower()
    if base.is_dir():
        for d in base.iterdir():
            if d.is_dir() and d.name.lower() == want:
                return d
    return base / want


def transcript_files(tdir, days):
    """Yield (path, agent) for main sessions (agent None) and subagent sidechains, newest window only."""
    if not tdir.is_dir():
        return
    limit = datetime.datetime.now().timestamp() - days * 86400
    for p in sorted(tdir.glob("*.jsonl")):
        if p.stat().st_mtime >= limit:
            yield p, None
    for p in sorted(tdir.glob("*/subagents/*.jsonl")):
        if p.stat().st_mtime < limit:
            continue
        agent = "subagent"
        meta = p.with_name(p.name.replace(".jsonl", ".meta.json"))
        if meta.exists():
            try:
                m = json.loads(meta.read_text(encoding="utf-8"))
                agent = m.get("agentType") or m.get("subagent_type") or m.get("name") or agent
            except (ValueError, OSError):
                pass
        yield p, str(agent)


def records(path):
    with open(path, encoding="utf-8", errors="replace") as fh:
        for line in fh:
            try:
                o = json.loads(line)
            except ValueError:
                continue
            if isinstance(o, dict):
                yield o


# ---------- transcript mining ----------

def text_of(content):
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return "\n".join(b.get("text", "") for b in content if isinstance(b, dict) and b.get("type") == "text")
    return ""


def local_date(ts):
    try:
        return datetime.datetime.fromisoformat(ts.replace("Z", "+00:00")).astimezone().date().isoformat()
    except (ValueError, AttributeError):
        return ""


def clean(text, limit=160):
    text = SECRET.sub("<redacted>", " ".join(text.split()))
    return text[:limit]


def first_line(text):
    """The most telling line of an error: skip wrappers such as 'Exit code 2', unwrap a JSON error message."""
    m = re.search(r'"message"\s*:\s*"((?:[^"\\]|\\.){3,200})', text) if text.lstrip().startswith("{") else None
    if m:
        return m[1]
    fallback = ""
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith(("<", "```")):
            continue
        if re.fullmatch(r"(?i)exit code \d+|error:?|traceback \(most recent call last\):", line):
            fallback = fallback or line
            continue
        return line
    return fallback or text.strip()[:200]


def normalize(text):
    t = text.lower()
    t = re.sub(r"[\"'`][^\"'`]{0,200}[\"'`]", "<s>", t)
    t = re.sub(r"(?:[a-z]:)?[\\/][\w .\\/@~-]+|[\w.-]+[\\/][\w .\\/@~-]+", "<path>", t)
    t = re.sub(r"\b[0-9a-f]{8,}\b", "<id>", t)
    t = re.sub(r"\d+", "<n>", t)
    return " ".join(t.split())[:70]


def tool_key(name, tool_input):
    if name in ("Bash", "PowerShell"):
        cmd = str((tool_input or {}).get("command", "")).strip()
        cmd = re.sub(r"""^(cd\s+("[^"]*"|'[^']*'|\S+)\s*(&&|;)\s*)+""", "", cmd)
        head = re.split(r"[\s|;&]", cmd, maxsplit=1)[0] if cmd else ""
        return f"{name}:{pathlib.PurePath(head).name.lower()[:20]}"
    return name or "?"


def classify(tool, text):
    low = text.lower()
    for kind, pattern in ERROR_KINDS:
        if re.search(pattern, low):
            return kind
    return "cmd_fail" if tool.startswith(("Bash", "PowerShell")) else "tool_error"


def mine(path, agent):
    """Return (signals, usage_events, cost) for one transcript file."""
    signals, events, cost = [], [], None
    calls, repeats = {}, collections.Counter()
    for o in records(path):
        kind, day, sid = o.get("type"), local_date(o.get("timestamp", "")), str(o.get("sessionId", ""))[:8]
        msg = o.get("message") if isinstance(o.get("message"), dict) else {}
        content = msg.get("content")
        if kind == "assistant":
            if o.get("attributionSkill"):
                events.append((day, sid, "turn", str(o["attributionSkill"]), ""))
            for b in content if isinstance(content, list) else []:
                if not isinstance(b, dict) or b.get("type") != "tool_use":
                    continue
                name, tin = b.get("name", ""), b.get("input") or {}
                calls[b.get("id")] = (name, tin)
                rk = (name, json.dumps(tin, sort_keys=True, default=str)[:400])
                repeats[rk] += 1
                if repeats[rk] == 3:
                    key = tool_key(name, tin)
                    signals.append({"id": f"{o.get('uuid')}:rep", "date": day, "session": sid, "kind": "repeat_call",
                                    "tool": key, "sig": f"repeat_call|{key}|{normalize(rk[1])}", "text": clean(rk[1])})
                if name == "Skill":
                    events.append((day, sid, "skill", str(tin.get("skill", "")).split(":")[-1], ""))
                elif name in ("Agent", "Task"):
                    events.append((day, sid, "agent", str(tin.get("subagent_type") or "general-purpose"), ""))
                elif name == "Read":
                    m = re.search(r"[\\/]\.?skills[\\/]([^\\/]+)[\\/](.+)$", str(tin.get("file_path", "")))
                    if m:
                        events.append((day, sid, "ref", m[1], m[2].replace("\\", "/")))
        elif kind == "user":
            if isinstance(content, list):
                for i, b in enumerate(content):
                    if isinstance(b, dict) and b.get("type") == "tool_result" and b.get("is_error"):
                        name, tin = calls.get(b.get("tool_use_id"), ("?", {}))
                        key, line = tool_key(name, tin), first_line(text_of(b.get("content")) or str(b.get("content", "")))
                        ek = classify(key, line)
                        signals.append({"id": f"{o.get('uuid')}:{i}", "date": day, "session": sid, "kind": ek, "tool": key,
                                        "sig": f"{ek}|{key}|{normalize(line)}", "text": clean(line)})
            text = text_of(content).strip()
            if not text or o.get("isMeta") or o.get("isSidechain") or agent:
                continue  # a subagent's "user" is its parent agent, not the person
            if "[Request interrupted" in text:
                signals.append({"id": f"{o.get('uuid')}:int", "date": day, "session": sid, "kind": "interrupt",
                                "tool": "", "sig": "interrupt", "text": ""})
            elif not text.startswith(("<", "[")) and len(text) < 1500 and CORRECTION.search(text):
                signals.append({"id": f"{o.get('uuid')}:cor", "date": day, "session": sid, "kind": "correction",
                                "tool": "", "sig": "correction", "text": clean(text, 220)})
        elif kind == "cost-state":
            cost = {"session": sid, "usd": o.get("totalCostUSD") or 0,
                    "start": o.get("startTime"), "models": {
                        m: {k: v.get(k, 0) for k in ("inputTokens", "outputTokens", "cacheReadInputTokens", "cacheCreationInputTokens")}
                        for m, v in (o.get("modelUsage") or {}).items() if isinstance(v, dict)}}
    if agent:
        for s in signals:
            s["agent"] = agent
    return signals, events, cost


def load_ledger(dreams):
    p = dreams / "friction.jsonl"
    return list(records(p)) if p.exists() else []


def cmd_friction(args, P):
    tdir = transcripts_dir(args, P["root"])
    known = {s.get("id") for s in load_ledger(P["dreams"])}
    new, files = [], 0
    for path, agent in transcript_files(tdir, args.days):
        files += 1
        for s in mine(path, agent)[0]:
            if s["id"] not in known:
                known.add(s["id"])
                new.append(s)
    if new and not args.dry:
        P["dreams"].mkdir(parents=True, exist_ok=True)
        with open(P["dreams"] / "friction.jsonl", "a", encoding="utf-8") as fh:
            for s in sorted(new, key=lambda s: (s["date"], s["session"])):
                fh.write(json.dumps(s, ensure_ascii=False) + "\n")
    by = collections.Counter(s["kind"] for s in new)
    out(f"## Friction\n- transcripts: `{tdir}` ({files} file(s) in the last {args.days} days)")
    out(f"- new signals: {len(new)}" + (" (" + ", ".join(f"{k} {v}" for k, v in by.most_common()) + ")" if new else ""))
    if not tdir.is_dir():
        out("- WARNING: transcript folder not found; friction and usage are empty. Pass --transcripts.")


def read_register(dreams):
    """patterns.md lines kept by dreamer:  - P-003 | sig: <sig> | status: ruled | since: 2026-12-01 | <note>"""
    reg = {}
    p = dreams / "patterns.md"
    if p.exists():
        for line in p.read_text(encoding="utf-8").splitlines():
            m = re.match(r"^- (P-\d+) \| sig: (.+?) \| status: (\w+) \| since: (\d{4}-\d{2}-\d{2})", line)
            if m:
                reg[m[2].strip()] = {"id": m[1], "status": m[3], "since": m[4]}
    return reg


def cmd_patterns(args, P):
    since = (TODAY - datetime.timedelta(days=args.days)).isoformat()
    ledger = [s for s in load_ledger(P["dreams"]) if s.get("date", "") >= since]
    reg = read_register(P["dreams"])
    groups = collections.defaultdict(list)
    for s in ledger:
        if s["kind"] not in ("correction", "interrupt"):
            groups[s["sig"]].append(s)
    rows = []
    for sig, items in groups.items():
        days, sessions = {s["date"] for s in items}, {s["session"] for s in items}
        known = reg.get(sig)
        after = known and known["status"] == "ruled" and any(s["date"] > known["since"] for s in items)
        if len(days) >= 2 or len(sessions) >= 2 or after:
            rows.append((bool(after), len(days), len(sessions), len(items), sig, items, known))
    rows.sort(key=lambda r: (r[0], r[1], r[2], r[3]), reverse=True)
    out(f"## Repeat candidates (last {args.days} days, same signature in 2+ sessions or days)")
    if not rows:
        out("- none")
    for after, nd, ns, n, sig, items, known in rows[:args.top]:
        tag = f"**CAME BACK AFTER RULE {known['id']}** " if after else (f"[{known['id']} {known['status']}] " if known else "[new] ")
        who = sorted({s.get("agent", "main") for s in items})
        out(f"- {tag}{nd} day(s), {ns} session(s), {n} hit(s), {min(s['date'] for s in items)}..{max(s['date'] for s in items)}, by {', '.join(who)}")
        out(f"  - sig: `{sig}`\n  - sample: {items[-1]['text']}")
    cors = sorted((s for s in ledger if s["kind"] == "correction"), key=lambda s: s["date"], reverse=True)
    out(f"\n## User corrections (last {args.days} days: {len(cors)}; newest {min(len(cors), args.top)} shown, cluster these by meaning)")
    for s in cors[:args.top]:
        out(f"- {s['date']} {s['session']}: {s['text']}")
    ints = collections.Counter(s["date"] for s in ledger if s["kind"] == "interrupt")
    if ints:
        out("\n## Interrupts per day\n- " + ", ".join(f"{d}: {n}" for d, n in sorted(ints.items())[-10:]))


def cmd_usage(args, P):
    tdir = transcripts_dir(args, P["root"])
    skills = collections.defaultdict(lambda: {"calls": 0, "turns": 0, "sessions": set(), "last": "", "refs": collections.Counter()})
    agents = collections.defaultdict(lambda: {"spawns": 0, "sessions": set(), "last": ""})
    cost = collections.defaultdict(float)
    for path, agent in transcript_files(tdir, args.days):
        _, events, c = mine(path, agent)
        for day, sid, kind, name, ref in events:
            if not name:
                continue
            if kind == "agent":
                a = agents[name]
                a["spawns"] += 1; a["sessions"].add(sid); a["last"] = max(a["last"], day)
                continue
            s = skills[name]
            s["sessions"].add(sid); s["last"] = max(s["last"], day)
            if kind == "skill":
                s["calls"] += 1
            elif kind == "turn":
                s["turns"] += 1
            elif kind == "ref":
                s["refs"][ref] += 1
        if c and c["start"]:
            cost[datetime.date.fromtimestamp(c["start"] / 1000).isoformat()] += c["usd"]
    data = {
        "generated": TODAY.isoformat(), "days": args.days,
        "skills": {k: {"calls": v["calls"], "turns": v["turns"], "sessions": len(v["sessions"]), "last": v["last"],
                       "refs": dict(v["refs"])} for k, v in sorted(skills.items())},
        "agents": {k: {"spawns": v["spawns"], "sessions": len(v["sessions"]), "last": v["last"]} for k, v in sorted(agents.items())},
        "cost_usd_per_day": {k: round(v, 2) for k, v in sorted(cost.items())},
    }
    if not args.dry:
        P["dreams"].mkdir(parents=True, exist_ok=True)
        (P["dreams"] / "skill-usage.json").write_text(json.dumps(data, indent=1), encoding="utf-8")
    out(f"## Usage (last {args.days} days)")
    out("- skills: " + (", ".join(f"{k} ({v['calls']} call, {v['sessions']} sess, {len(v['refs'])} ref)" for k, v in data["skills"].items()) or "none seen"))
    out("- agents: " + (", ".join(f"{k} x{v['spawns']}" for k, v in data["agents"].items()) or "none seen"))
    if cost:
        last = sorted(cost.items())[-7:]
        out("- cost per day (USD, main sessions): " + ", ".join(f"{d[5:]}: {v:.2f}" for d, v in last))
    return data


# ---------- frontmatter and skills ----------

def frontmatter(path):
    """Tiny YAML subset: `key: value`, folded text under a key, `- item` lists. Enough for skill and agent files."""
    try:
        text = path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return {}, ""
    if not text.startswith("---"):
        return {}, text
    end = text.find("\n---", 3)
    if end < 0:
        return {}, text
    fm, key = {}, None
    for line in text[3:end].splitlines():
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        m = re.match(r"^([A-Za-z_][\w-]*):\s*(.*)$", line)
        if m:
            key, val = m[1], m[2].strip()
            fm[key] = "" if val in (">", "|", ">-", "|-") else val.strip("\"'")
            if val.startswith("[") and val.endswith("]"):
                fm[key] = [v.strip().strip("\"'") for v in val[1:-1].split(",") if v.strip()]
        elif key and line.lstrip().startswith("- "):
            if not isinstance(fm.get(key), list):
                fm[key] = []
            fm[key].append(line.lstrip()[2:].strip().strip("\"'"))
        elif key and line.startswith((" ", "\t")):
            sub = re.match(r"^\s+([A-Za-z_][\w-]*):\s*(.+)$", line)
            if sub and not fm.get(key):
                fm[f"{key}.{sub[1]}"] = sub[2].strip().strip("\"'")
            elif isinstance(fm.get(key), str):
                fm[key] = (fm[key] + " " + line.strip()).strip()
    return fm, text[end + 4:]


def dead_links(path, body):
    bad = []
    for target in LINK.findall(body):
        if re.match(r"^[a-z]+:", target) or target.startswith(("<", "{", "$")) or not re.search(r"[./\\]", target):
            continue  # URLs, placeholders and example text such as `[text](url)`
        if not (path.parent / target).exists():
            bad.append(target)
    return bad


def paragraphs(text):
    for para in re.split(r"\n\s*\n", text):
        norm = " ".join(para.split()).lower()
        if len(norm) >= 300 and not norm.startswith(("|", "```")):
            yield hashlib.md5(norm.encode()).hexdigest()


def cmd_skills(args, P):
    sdir = P["skills"]
    usage = {}
    up = P["dreams"] / "skill-usage.json"
    if up.exists():
        usage = json.loads(up.read_text(encoding="utf-8")).get("skills", {})
    rows, flags, due, unstamped, hashes = [], [], [], 0, collections.defaultdict(set)
    for d in sorted(p for p in sdir.iterdir() if p.is_dir() and not p.name.startswith("__")) if sdir.is_dir() else []:
        entry = d / "SKILL.md"
        names = {p.name for p in d.iterdir()}
        if "SKILL.md" not in names:
            flags.append(f"`{d.name}`: no `SKILL.md`" + (" (found lowercase `skill.md`)" if "skill.md" in names else "") + ", it does not load")
            continue
        fm, body = frontmatter(entry)
        lines, chars = body.count("\n") + 1, len(body)
        files = [p for p in d.rglob("*") if p.is_file() and p != entry and "__backup__" not in p.parts]
        refs = [p for p in files if p.suffix.lower() == ".md"]
        alltext = body + "".join(frontmatter(p)[1] for p in refs)
        orphans = [p.relative_to(d).as_posix() for p in files
                   if p.name not in alltext and p.suffix.lower() in (".md", ".py", ".mjs")
                   and not {"assets", "evals", "examples", "templates"} & set(p.relative_to(d).parts)]
        u = usage.get(d.name) or usage.get(fm.get("name", ""), {})
        unread = [p.relative_to(d).as_posix() for p in refs if u and p.relative_to(d).as_posix() not in u.get("refs", {})]
        for h in paragraphs(alltext):
            hashes[h].add(d.name)
        for p in refs:
            rfm, _ = frontmatter(p)
            v, vol = str(rfm.get("verified", "")), str(rfm.get("volatility", "medium")).lower()
            if not DATE.fullmatch(v):
                unstamped += 1
                continue
            age = (TODAY - datetime.date.fromisoformat(v)).days
            if age > FRESH_DAYS.get(vol, 90):
                src = rfm.get("sources") or []
                due.append((age - FRESH_DAYS.get(vol, 90), f"`{d.name}/{p.relative_to(d).as_posix()}` verified {v} ({vol}), {len(src) if isinstance(src, list) else 1} source(s)"))
        rows.append((d.name, lines, chars // 4, len(str(fm.get("description", ""))), len(refs), u.get("calls", 0) + u.get("turns", 0), u.get("last", "-") or "-"))
        if fm.get("name") and fm["name"] != d.name:
            flags.append(f"`{d.name}`: `name:` is `{fm['name']}`, folder differs")
        if lines > ENTRY_CAP:
            flags.append(f"`{d.name}`: entry file {lines} lines (cap {ENTRY_CAP}); move detail into references")
        if len(str(fm.get("description", ""))) > 1024:
            flags.append(f"`{d.name}`: description over 1024 chars")
        for t in dead_links(entry, body):
            flags.append(f"`{d.name}`: dead link `{t}`")
        if orphans:
            flags.append(f"`{d.name}`: {len(orphans)} file(s) nothing points to: {', '.join(orphans[:4])}")
        if unread:
            flags.append(f"`{d.name}`: used, but {len(unread)} reference(s) never read in the window: {', '.join(unread[:4])}")
    out(f"## Skills ({len(rows)} loadable in `{sdir}`)\n")
    out("| skill | entry lines | entry ~tokens | desc chars | refs | uses | last used |\n|---|---|---|---|---|---|---|")
    for r in rows:
        out("| " + " | ".join(str(x) for x in r) + " |")
    pairs = collections.Counter()
    for owners in hashes.values():
        for a in owners:
            for b in owners:
                if a < b:
                    pairs[(a, b)] += 1
    for (a, b), n in pairs.most_common():
        if n >= 2:
            flags.append(f"`{a}` and `{b}` share {n} identical paragraph(s): merge or link")
    out(f"\n### Flags ({len(flags)})")
    for f in flags or ["none"]:
        out(f"- {f}")
    out(f"\n### Freshness\n- due for re-check: {len(due)}; reference files with no `verified:` stamp: {unstamped}")
    for _, line in sorted(due, reverse=True)[:args.top]:
        out(f"- {line}")


# ---------- scan ----------

def optima_export(P):
    script = P["skills"] / "optima" / "scripts" / "optima.py"
    if not script.exists():
        return None
    try:
        r = subprocess.run([sys.executable, str(script), "export"], cwd=P["root"], capture_output=True, text=True, timeout=30)
        return json.loads(r.stdout) if r.returncode == 0 else None
    except (OSError, ValueError, subprocess.SubprocessError):
        return None


def area_map(P):
    p = pathlib.Path(__file__).resolve().parent.parent / "references" / "area-skill-map.json"
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def cmd_scan(args, P):
    out("## Agent memory")
    mem = P["memory"]
    dirs = sorted(p for p in mem.iterdir() if p.is_dir()) if mem.is_dir() else []
    if not dirs:
        out(f"- no agent memory under `{mem}`")
    for d in dirs:
        f = d / "MEMORY.md"
        if not f.exists():
            out(f"- `{d.name}`: no MEMORY.md")
            continue
        text = f.read_text(encoding="utf-8", errors="replace")
        n = text.count("\n") + 1
        old = [x for x in DATE.findall(text) if x < (TODAY - datetime.timedelta(days=90)).isoformat()]
        notes = [f"{n} lines" + (f" OVER CAP {MEMORY_CAP}" if n > MEMORY_CAP else "")]
        if old:
            notes.append(f"{len(old)} date(s) older than 90 days (oldest {min(old)})")
        bad = dead_links(f, text)
        if bad:
            notes.append("dead links: " + ", ".join(bad[:4]))
        for t in d.glob("*.md"):
            tn = t.read_text(encoding="utf-8", errors="replace").count("\n") + 1
            if t.name != "MEMORY.md" and tn > TOPIC_CAP:
                notes.append(f"{t.name} {tn} lines over {TOPIC_CAP}")
        out(f"- `{d.name}`: " + "; ".join(notes))

    out("\n## Agent to skill links")
    have = {p.name for p in P["skills"].iterdir() if (p / "SKILL.md").exists()} if P["skills"].is_dir() else set()
    broken = 0
    for a in sorted(P["agents"].glob("*.md")) if P["agents"].is_dir() else []:
        fm, _ = frontmatter(a)
        listed = fm.get("skills") if isinstance(fm.get("skills"), list) else []
        missing = [s for s in listed if s.split(":")[-1] not in have]
        if missing:
            broken += 1
            out(f"- `{a.stem}` names missing skill(s): {', '.join(missing)}")
    if not broken:
        out("- all agent `skills:` entries resolve")

    out("\n## Logs")
    dailies = dated(P["log"] / "daily")
    if dailies:
        head = dailies[-1].read_text(encoding="utf-8", errors="replace")[:600]
        st = day_status(head)
        out(f"- latest daily: `{dailies[-1].name}` ({st or 'no status found'})")
    else:
        out("- no `.log/daily` files")
    for p in dated(P["log"] / "plan")[-1:]:
        size = len(p.read_text(encoding="utf-8", errors="replace"))
        if size > PLAN_CAP_CHARS:
            out(f"- `{p.name}` is ~{size // 4} tokens, over the ~3k cap")

    out("\n## Optima")
    entries = optima_export(P)
    if entries is None:
        out("- optima.py not found or failed; skipped")
    else:
        amap = area_map(P)
        by = collections.Counter(e.get("status") for e in entries)
        out("- " + (", ".join(f"{k}: {v}" for k, v in by.most_common()) or "empty"))
        cut60, cut30 = (TODAY - datetime.timedelta(days=60)).isoformat(), (TODAY - datetime.timedelta(days=30)).isoformat()
        stale = [e for e in entries if e.get("status") == "suspected" and e.get("first", "") < cut60]
        if stale:
            out(f"- suspected for over 60 days, test or retire: {', '.join(e['id'] for e in stale)}")
        ready = [e for e in entries if e.get("status") == "confirmed" and e.get("scope") == "general"]
        for area, group in sorted(collections.Counter(e["area"] for e in ready).items()):
            ids = ", ".join(e["id"] for e in ready if e["area"] == area)
            out(f"- promote candidates in `{area}` -> {', '.join(amap.get(area, ['(no skill mapped)']))}: {ids}")
        oops = collections.Counter(e["area"] for e in entries if e.get("kind") == "oops" and e.get("last", "") >= cut30)
        for area, n in oops.items():
            if n >= 2:
                out(f"- {n} `oops` in `{area}` within 30 days: skill gap signal for {', '.join(amap.get(area, ['?']))}")
        new = [e for e in entries if e.get("last", "") >= (TODAY - datetime.timedelta(days=args.recent)).isoformat()]
        out(f"- touched in the last {args.recent} day(s): " + (", ".join(f"{e['id']} ({e.get('agent', '?')}, {e['kind']}/{e['area']})" for e in new) or "none"))

    kit = args.kit or os.environ.get("AI_KIT_DIR")
    if kit and (pathlib.Path(kit) / ".kit" / "inbox").is_dir():
        n = len(list((pathlib.Path(kit) / ".kit" / "inbox").glob("*.md")))
        out(f"\n## Kit inbox\n- {n} proposal(s) waiting in `{kit}/.kit/inbox`")


def dated(folder):
    """Day files of a log folder, oldest first, whatever the naming: `daily-2026-12-03.md`, `coms 2026-12-03.md`, `2026-12-03.md`."""
    if not folder.is_dir():
        return []
    return sorted((p for p in folder.glob("*.md") if DATE.search(p.name)), key=lambda p: DATE.search(p.name)[0])


def day_status(head):
    """CLOSED or OPEN from a daily file's first lines: a `status:` key, or the first of the two words in the title."""
    m = re.search(r"status:\s*DAY (?:KEPT )?(CLOSED|OPEN)", head) or re.search(r"(CLOSED|OPEN)", head[:300])
    return m[1] if m else ""


def cmd_due(args, P):
    days = set()
    for sub in ("daily", "coms"):
        days.update(DATE.search(p.name)[0] for p in dated(P["log"] / sub))
    dreamed = {DATE.search(p.name)[0] for p in P["dreams"].glob("dream-*.md") if DATE.search(p.name)} if P["dreams"].is_dir() else set()
    today = TODAY.isoformat()
    closed_today = False
    for t in dated(P["log"] / "daily"):
        if DATE.search(t.name)[0] == today:
            closed_today = day_status(t.read_text(encoding="utf-8", errors="replace")[:600]) == "CLOSED"
    owed = sorted(d for d in days - dreamed if d < today or (d == today and closed_today))
    recent = [d for d in owed if d >= (TODAY - datetime.timedelta(days=7)).isoformat()]
    year, week, _ = TODAY.isocalendar()
    wfile = P["dreams"] / f"weekly-{year}-W{week:02d}.md"
    out("## Due")
    out("- daily dream owed for: " + (", ".join(recent) or "none"))
    if len(owed) > len(recent):
        out(f"- {len(owed) - len(recent)} older day(s) have no dream file; cover them in one catch-up paragraph, not one dream each")
    out(f"- weekly pass: {'done' if wfile.exists() else 'OWED'} (`{wfile.name}`)")


def main():
    p = argparse.ArgumentParser(prog="dream.py", description=__doc__.splitlines()[0])
    p.add_argument("--project"); p.add_argument("--kit"); p.add_argument("--transcripts")
    p.add_argument("--days", type=int, default=30, help="look-back window for transcripts and patterns")
    p.add_argument("--recent", type=int, default=2, help="what counts as recently touched in Optima")
    p.add_argument("--top", type=int, default=25, help="max rows per list")
    p.add_argument("--dry", action="store_true", help="print only; write no ledger or usage file")
    p.add_argument("command", choices=("due", "friction", "patterns", "usage", "scan", "skills", "daily", "weekly"))
    args = p.parse_args()
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    P = project_paths(args)
    steps = {"due": [cmd_due], "friction": [cmd_friction], "patterns": [cmd_patterns], "usage": [cmd_usage],
             "scan": [cmd_scan], "skills": [cmd_skills],
             "daily": [cmd_due, cmd_friction, cmd_patterns, cmd_usage, cmd_scan],
             "weekly": [cmd_due, cmd_friction, cmd_patterns, cmd_usage, cmd_scan, cmd_skills]}[args.command]
    out(f"# Dream worklist: {P['root'].name} ({TODAY.isoformat()}, {args.command})\n")
    for i, step in enumerate(steps):
        if i:
            out()
        step(args, P)


if __name__ == "__main__":
    main()
