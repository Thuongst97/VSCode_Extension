#!/usr/bin/env python3
"""Generate portable Agent Skills (SKILL.md) from the Token Guard VS Code agents and skills.
Source of truth: ../../agents/**/*.agent.md and ../../skills/*/SKILL.md (repo root).
Output: ./skills/<name>/SKILL.md  (+ aaos-toolkit with the bundled CLI)."""
import os, re, shutil, json, pathlib

ROOT = pathlib.Path(__file__).resolve().parents[3]
PKG = pathlib.Path(__file__).resolve().parents[1]
OUT = PKG / 'skills'
# Skills maintained directly in this package (with scripts/templates), not generated: never deleted.
KEEP = {'aaos-toolkit', 'figma-compose-tdd', 'android-ui-automation'}

AGENTS = {  # agent file -> (skill name, when-to-use sentence)
  'agents/lean.agent.md': ('lean-coding', 'Use for any coding task where tokens/context must stay small: read only needed ranges, trimmed logs and builds, short answers.'),
  'agents/automotive/aaos-architect.agent.md': ('aaos-architect', 'Use before coding an Android Automotive feature or fix to plan layers, Car APIs, permissions, tests and risks.'),
  'agents/automotive/aaos-app-dev.agent.md': ('aaos-app-dev', 'Use when implementing or fixing Kotlin code in an Android Automotive app (CarPropertyManager, Car App Library, Compose, coroutines).'),
  'agents/automotive/aaos-platform-dev.agent.md': ('aaos-platform-dev', 'Use when changing Java platform code in AAOS: CarService, system services, AIDL, VHAL clients, Android.bp, permissions, SELinux.'),
  'agents/automotive/aaos-test-engineer.agent.md': ('aaos-test-engineer', 'Use when writing or running unit/instrumented tests for Android Automotive Kotlin/Java code, on the JVM or on the head unit over adb.'),
  'agents/automotive/aaos-code-reviewer.agent.md': ('aaos-code-reviewer', 'Use when reviewing Android Automotive Kotlin/Java changes or a PR (safety, permissions, binder threading, lifecycle, compatibility).'),
  'agents/automotive/aaos-debugger.agent.md': ('aaos-debugger', 'Use when an AAOS app, CarService or VHAL crashes, hangs (ANR) or a build fails, given logs or a reachable head unit.'),
  'agents/android-ui/figma-ui-dev.agent.md': ('aaos-figma-ui-dev', 'Use when the user shares a Figma link and wants an in-vehicle screen built in Compose or XML.'),
  'agents/android-ui/ux-reviewer.agent.md': ('aaos-ux-reviewer', 'Use when checking an implemented in-vehicle screen against its Figma design and Design-for-Driving rules.'),
  'agents/android-ui/compose-test-engineer.agent.md': ('aaos-compose-test-engineer', 'Use when writing or running Jetpack Compose UI tests for an in-vehicle screen.'),
  'agents/android-ui/figma-delivery.agent.md': ('aaos-figma-delivery', 'Use when asked to take a Figma screen end to end: code, build, install on the head unit over adb, test and produce evidence.'),
}
NAME_MAP = {  # agent display name -> skill name (longest first when replacing)
  'AAOS Compose Test Engineer': 'aaos-compose-test-engineer', 'AAOS Figma Delivery': 'aaos-figma-delivery',
  'AAOS Figma UI Dev': 'aaos-figma-ui-dev', 'AAOS UX Reviewer': 'aaos-ux-reviewer', 'AAOS Test Engineer': 'aaos-test-engineer',
  'AAOS Code Reviewer': 'aaos-code-reviewer', 'AAOS Platform Dev': 'aaos-platform-dev', 'AAOS App Dev': 'aaos-app-dev',
  'AAOS Architect': 'aaos-architect', 'AAOS Debugger': 'aaos-debugger',
}
TOOL_ROWS = {
  'trimLog': '`trimLog` (file) | `node $AAS trim-log <file> [--focus <pkg\\|tag>]`',
  'readSymbol': '`readSymbol` | `node $AAS read-symbol <file> <symbol>`',
  'runTrimmed': '`runTrimmed` | `node $AAS run -- <command>` (e.g. `-- ./gradlew :app:assembleDebug`)',
  'designTokens': '`designTokens` | `node $AAS design-tokens vars.json --target compose --package <pkg> --out <srcRoot>`',
  'device': '`device <action>` | `node $AAS device connect <ip>` · `launch <pkg> [activity]` · `tap --id <id> [--near <text>] [--diff]` · `wait-for --text <t>` · `text <t>` · `key <KEYCODE>` · `swipe` · `back` · `instrument <testPkg> --class <fqcn>` · `shell -- <cmd>`',
  'installApk': '`installApk` | `node $AAS install-apk [--module app] [--test]`',
  'uiDump': '`uiDump` | `node $AAS ui-dump --package <pkg>`',
  'evidence': '`evidence <action>` | `node $AAS evidence start <name> [--figma <url>]` · `capture <title> --result pass\\|fail [--note …] [--log --package <pkg>]` · `finish`',
}
TOOLKIT_NOTE = """
## Tools for this skill
`$AAS` = the toolkit script shipped with this skill pack: `.aas/aas-tools.mjs` in the project (written by the installer), otherwise `../aaos-toolkit/scripts/aas-tools.mjs` relative to this SKILL.md. Run from the project root with Node 18+. If your agent has its own equivalent tool (e.g. Token Guard in VS Code), use that instead.

| Step name used below | Command |
|---|---|
{rows}
"""
FIGMA_NOTE = "\nFigma steps (`get_metadata`, `get_design_context`, `get_variable_defs`, `get_screenshot`, …) need the official Figma MCP server (`https://mcp.figma.com/mcp`) configured in your agent; without it, ask the user for a Figma screenshot and the token values.\n"

def split_front(text):
    m = re.match(r'^---\n(.*?)\n---\n(.*)$', text, re.S)
    return (m.group(1), m.group(2)) if m else ('', text)

def fm_get(fm, key):
    m = re.search(rf'^{key}:\s*(.*)$', fm, re.M)
    if not m:
        return ''
    v = m.group(1).strip()
    if len(v) > 1 and v[0] == v[-1] and v[0] in '"\'':
        v = v[1:-1]
    return v

def handoffs(fm):
    out = []
    for blk in re.findall(r'- label:\s*(.*?)\n\s+agent:\s*(.*?)\n\s+prompt:\s*(.*?)(?:\n|$)', fm):
        out.append((blk[0].strip(), blk[1].strip(), blk[2].strip()))
    return out

def rename_agents(body):
    for k in sorted(NAME_MAP, key=len, reverse=True):
        body = re.sub(rf'\*\*{re.escape(k)}\*\* subagent', f'**`{NAME_MAP[k]}`** skill', body)
        body = re.sub(rf'\b{re.escape(k)}\b', f'`{NAME_MAP[k]}`', body)
    body = body.replace('``', '`')
    return body.replace(' subagent', ' skill').replace('subagents', 'skills')

def tool_rows(body, fm):
    used = [t for t in TOOL_ROWS if re.search(rf'\b{t}\b', body) or f'token-guard/{t}' in fm]
    return '\n'.join(f'| {TOOL_ROWS[t]} |' for t in used)

def clean_body(body):
    body = re.sub(r'#tool:local\.token-guard/(\w+)', r'`\1`', body)
    body = body.replace('``', '`')
    body = body.replace('You are **Lean**, a coding agent that keeps', 'Work as **Lean**: keep')
    return rename_agents(body)

def write_skill(name, desc, body, extra_files=None):
    d = OUT / name
    d.mkdir(parents=True, exist_ok=True)
    desc = desc.replace('\n', ' ').strip()
    assert len(desc) <= 1024, (name, len(desc))
    (d / 'SKILL.md').write_text(f'---\nname: {name}\ndescription: {json.dumps(desc, ensure_ascii=False)}\n---\n{body.lstrip()}')

def main():
    if OUT.exists():
        for p in OUT.iterdir():
            if p.name not in KEEP:
                shutil.rmtree(p)
    # agents -> skills
    for rel, (name, when) in AGENTS.items():
        fm, body = split_front((ROOT / rel).read_text())
        desc = f"{fm_get(fm, 'description')} {when}"
        if name == 'lean-coding':
            desc = 'Token-saving way of coding: search first, read only needed ranges or one symbol, never raw logs (trim them), run builds showing only errors, minimal diffs and short answers. ' + when
        rows = tool_rows(body, fm)
        body = clean_body(body)
        note = TOOLKIT_NOTE.format(rows=rows) if rows else ''
        if 'figma/' in fm:
            note += FIGMA_NOTE
        hs = handoffs(fm)
        nxt = ''
        if hs:
            nxt = '\n## Next steps\n' + '\n'.join(f'- **{l}** → use the `{NAME_MAP.get(a, a)}` skill: {p}' for l, a, p in hs) + '\n'
        sk = fm_get(fm, 'skills')
        rel_sk = ''
        if sk:
            names = re.findall(r"'([^']+)'", sk)
            rel_sk = '\nRelated skills: ' + ', '.join(f'`{n}`' for n in names) + '.\n'
        # put the tools note right after the first paragraph
        parts = body.split('\n\n', 1)
        body = parts[0] + '\n' + note + rel_sk + ('\n' + parts[1] if len(parts) > 1 else '') + nxt
        hint = fm_get(fm, 'argument-hint')
        if hint:
            body = f'_Input:_ {hint}\n\n' + body
        write_skill(name, desc, body)
    # existing skills -> copy with tool note
    for d in sorted((ROOT / 'skills').iterdir()):
        f = d / 'SKILL.md'
        if not f.exists():
            continue
        fm, body = split_front(f.read_text())
        rows = tool_rows(body, fm)
        body = clean_body(body)
        if rows:
            parts = body.split('\n\n', 1)
            body = parts[0] + '\n' + TOOLKIT_NOTE.format(rows=rows) + ('\n' + parts[1] if len(parts) > 1 else '')
        if 'get_metadata' in body or 'get_variable_defs' in body:
            body += FIGMA_NOTE
        write_skill(fm_get(fm, 'name'), fm_get(fm, 'description'), body)
    print('skills:', sorted(p.name for p in OUT.iterdir()))

main()
