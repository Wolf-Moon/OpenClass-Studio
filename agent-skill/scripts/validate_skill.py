#!/usr/bin/env python3
"""Static, dependency-free checks for the OpenClass Studio Agent Skill.

This validates packaging and references ONLY. It cannot test live editor access.
"""
from pathlib import Path
import json
import re
import sys

BASE = Path(__file__).resolve().parents[1]
skill = BASE / "SKILL.md"
assert skill.exists(), "SKILL.md missing"
text = skill.read_text(encoding="utf-8")
assert text.startswith("---\n"), "YAML frontmatter missing"
match = re.match(r"\A---\n(.*?)\n---\n", text, re.S)
assert match, "invalid frontmatter delimiters"
fm = match.group(1)
name = re.search(r"^name:\s*(.+)$", fm, re.M)
desc = re.search(r"^description:\s*(.+)$", fm, re.M)
assert name and re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", name.group(1).strip()), "invalid name"
assert name.group(1).strip() == BASE.name, "name must match directory"
assert len(name.group(1).strip()) <= 64
assert desc and 0 < len(desc.group(1).strip()) <= 1024, "invalid description"
for ref in re.findall(r"\]\((references/[^)]+|examples/[^)]+)\)", text):
    assert (BASE / ref).is_file(), f"broken reference: {ref}"
for sample in (BASE / "examples").glob("*.json"):
    json.loads(sample.read_text(encoding="utf-8"))
contract = json.loads((BASE / "references/tool-contract.json").read_text(encoding="utf-8"))
assert contract['apiVersion'] == '1.11.0'
tool_names = {t['name'] for t in contract['tools']}
assert {'openclass_inspect', 'openclass_preview', 'openclass_apply', 'openclass_output'} <= tool_names
example = json.loads((BASE / 'examples/targeted-edit.json').read_text(encoding='utf-8'))
assert example['tool'] in tool_names
commands = {c['id'] for c in contract['capabilities']}
assert all(op['id'] in commands for op in example['arguments']['plan']['operations'])
assert len(list(BASE.rglob("SKILL.md"))) == 1, "one SKILL.md per skill bundle"
print("PASS: skill frontmatter, referenced paths and example JSON valid (static only)")
