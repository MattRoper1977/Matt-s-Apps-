#!/usr/bin/env python3
"""A save must never fail in silence.

Three checks over every served .html page in this repository:

1. RATCHET. A "silent save" is a localStorage.setItem inside a try whose catch
   does nothing. Pages known to carry them are listed, with a count each, in
   tools/storage_safety_baseline.json. A page may not gain one, a page not on
   the list may not have one, and the list may not claim more than the page
   really has -- so a fix must lower the list in the same change, and the list
   can only shrink.
2. BLOCK. Every page that carries the shared save-status block carries it
   byte for byte as tools/save_state_block.js holds it.
3. WIRING. Every such page reports each save through it: mbmSave.ok() after the
   write, mbmSave.fail( in the catch, and mbmSave.start(persist) once.

--write copies the block into the pages named in the baseline's "wired" list
and rewrites their persist() to report through it. --self-test proves the
detector reddens on a planted silent save, a tampered block and a missing
call, so a green run is never a stamp.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BLOCK_SRC = ROOT / "tools" / "save_state_block.js"
BASELINE = ROOT / "tools" / "storage_safety_baseline.json"
SKIP_PARTS = {".git", "node_modules", "_attic", "_reference"}
BEGIN = "/* mbm-save-state:v1 BEGIN"
END = "/* mbm-save-state:v1 END */"

def block_end(text: str, start: int) -> int:
    """Index just past the brace block that opens at text[start] == '{'.

    Skips string literals, template strings and comments, so a brace inside
    JSON.stringify({...}) or inside quoted text never ends the block early.
    Returns -1 when the block does not close.
    """
    depth = 0
    i = start
    n = len(text)
    while i < n:
        c = text[i]
        if c in "\"'`":
            i += 1
            while i < n and text[i] != c:
                i += 2 if text[i] == "\\" else 1
        elif c == "/" and i + 1 < n and text[i + 1] == "/":
            j = text.find("\n", i)
            i = n if j < 0 else j
        elif c == "/" and i + 1 < n and text[i + 1] == "*":
            j = text.find("*/", i + 2)
            i = n if j < 0 else j + 1
        elif c == "{":
            depth += 1
        elif c == "}":
            depth -= 1
            if depth == 0:
                return i + 1
        i += 1
    return -1


TRY = re.compile(r"\btry\s*\{")
CATCH = re.compile(r"\s*catch\s*(?:\(\s*[A-Za-z_$][\w$]*\s*\))?\s*\{")
COMMENTS = re.compile(r"/\*.*?\*/|//[^\n]*", re.S)


def silent_saves(text: str) -> list[tuple[int, int]]:
    """(start, end) of every try that writes to localStorage and whose catch is empty."""
    found = []
    for m in TRY.finditer(text):
        body_end = block_end(text, m.end() - 1)
        if body_end < 0:
            continue
        if "localStorage.setItem(" not in text[m.end():body_end]:
            continue
        c = CATCH.match(text, body_end)
        if not c:
            continue
        catch_end = block_end(text, c.end() - 1)
        if catch_end < 0:
            continue
        if COMMENTS.sub("", text[c.end():catch_end - 1]).strip() == "":
            found.append((m.start(), catch_end))
    return found


PERSIST_HEAD = "function persist(){try{"
WIRED_HEAD = "function persist(again){try{"
WIRED_TAIL = "mbmSave.ok();}catch(e){mbmSave.fail(again);}}mbmSave.start(persist);"


def wired_ok(text: str) -> bool:
    start = text.find(WIRED_HEAD)
    if start < 0 or text.count(WIRED_HEAD) != 1:
        return False
    body_end = block_end(text, start + len(WIRED_HEAD) - 1)
    if body_end < 0:
        return False
    body = text[start + len(WIRED_HEAD):body_end]
    tail = "mbmSave.ok();}"
    return ("localStorage.setItem(" in body and body.endswith(tail)
            and text.startswith("catch(e){mbmSave.fail(again);}}mbmSave.start(persist);", body_end))


def pages(root: Path) -> list[Path]:
    out = []
    for path in sorted(root.rglob("*.html")):
        rel = path.relative_to(root)
        if SKIP_PARTS & set(rel.parts):
            continue
        out.append(path)
    return out


def silent_count(text: str) -> int:
    return len(silent_saves(text))


def block_of(text: str) -> str | None:
    start = text.find(BEGIN)
    if start < 0:
        return None
    end = text.find(END, start)
    if end < 0:
        return ""
    return text[start:end + len(END)]


def check(root: Path, block: str, baseline: dict) -> list[str]:
    errors: list[str] = []
    known: dict[str, int] = baseline.get("silent_saves", {})
    wired: list[str] = baseline.get("wired", [])
    seen: dict[str, int] = {}
    carrying: list[str] = []
    for path in pages(root):
        rel = path.relative_to(root).as_posix()
        text = path.read_text(encoding="utf-8", errors="replace")
        n = silent_count(text)
        if n:
            seen[rel] = n
        got = block_of(text)
        if got is not None:
            carrying.append(rel)
            if got != block:
                errors.append(f"{rel}: its save-status block differs from tools/save_state_block.js")
            if text.count(BEGIN) != 1:
                errors.append(f"{rel}: the save-status block appears {text.count(BEGIN)} times, expected once")
            if not wired_ok(text):
                errors.append(f"{rel}: persist() does not report through mbmSave (ok, fail and start are all required)")
    for rel, n in sorted(seen.items()):
        allowed = known.get(rel, 0)
        if n > allowed:
            errors.append(f"{rel}: {n} silent save(s), {allowed} allowed. A save must say when it fails.")
    for rel, allowed in sorted(known.items()):
        n = seen.get(rel, 0)
        if n < allowed:
            errors.append(f"{rel}: baseline allows {allowed} silent save(s) but the page has {n}. Lower the baseline in this change.")
        if not (root / rel).is_file():
            errors.append(f"{rel}: listed in the baseline but not in the tree")
    for rel in wired:
        if rel not in carrying:
            errors.append(f"{rel}: listed as wired but carries no save-status block")
        if seen.get(rel, 0):
            errors.append(f"{rel}: wired pages may not keep a silent save")
    for rel in carrying:
        if rel not in wired:
            errors.append(f"{rel}: carries the save-status block but is not in the baseline's wired list")
    return errors


def write(root: Path, block: str, baseline: dict) -> list[str]:
    changed = []
    for rel in baseline.get("wired", []):
        path = root / rel
        text = path.read_text(encoding="utf-8")
        new = text
        old_block = block_of(new)
        if old_block:
            new = new.replace(old_block, block)
        start = new.find(PERSIST_HEAD)
        if start >= 0:
            body_end = block_end(new, start + len(PERSIST_HEAD) - 1)
            rest = "catch(e){}}"
            if body_end < 0 or not new.startswith(rest, body_end) or new.count(PERSIST_HEAD) != 1:
                raise SystemExit(f"{rel}: persist() is not in the expected shape; wire it by hand")
            body = new[start + len(PERSIST_HEAD):body_end - 1]
            if "localStorage.setItem(" not in body or not body.rstrip().endswith(";"):
                raise SystemExit(f"{rel}: persist() does not end in a localStorage write; wire it by hand")
            head = "" if old_block else block + "\n"
            new = (new[:start] + head + WIRED_HEAD + body + WIRED_TAIL + new[body_end + len(rest):])
        elif not wired_ok(new):
            raise SystemExit(f"{rel}: no persist() in the expected shape; wire it by hand")
        if new != text:
            path.write_text(new, encoding="utf-8")
            changed.append(rel)
    return changed


def self_test(block: str) -> None:
    import tempfile

    good = ("<html><body><script>\n" + block + "\nfunction persist(again){try{localStorage.setItem(\"k\",\"v\");"
            "mbmSave.ok();}catch(e){mbmSave.fail(again);}}mbmSave.start(persist);\n</script></body></html>")
    cases = {
        "clean tree passes": ({"a.html": good}, {"silent_saves": {}, "wired": ["a.html"]}, False),
        "planted silent save reddens": ({"a.html": good, "b.html": "<script>try{localStorage.setItem('x','1')}catch(e){}</script>"},
                                        {"silent_saves": {}, "wired": ["a.html"]}, True),
        "silent save with a bare catch reddens": ({"b.html": "<script>try{localStorage.setItem('x','1')}catch{}</script>"},
                                                  {"silent_saves": {}, "wired": []}, True),
        "a silent save around an object literal reddens": ({"b.html": "<script>try{localStorage.setItem('x',JSON.stringify({a:{b:'}'}}))}catch(e){ /* nothing */ }</script>"},
                                                           {"silent_saves": {}, "wired": []}, True),
        "a catch that speaks is not silent": ({"b.html": "<script>try{localStorage.setItem('x',JSON.stringify({a:1}))}catch(e){warn(e)}</script>"},
                                              {"silent_saves": {}, "wired": []}, False),
        "listed silent save passes": ({"b.html": "<script>try{localStorage.setItem('x','1')}catch(e){}</script>"},
                                      {"silent_saves": {"b.html": 1}, "wired": []}, False),
        "a page may not gain one": ({"b.html": "<script>try{localStorage.setItem('x','1')}catch(e){}\ntry{localStorage.setItem('y','1')}catch(_){}</script>"},
                                    {"silent_saves": {"b.html": 1}, "wired": []}, True),
        "a stale baseline reddens": ({"b.html": "<script>try{localStorage.setItem('x','1')}catch(e){alert(e)}</script>"},
                                     {"silent_saves": {"b.html": 1}, "wired": []}, True),
        "a tampered block reddens": ({"a.html": good.replace("Saved in this browser only", "Saved")},
                                     {"silent_saves": {}, "wired": ["a.html"]}, True),
        "a missing fail call reddens": ({"a.html": good.replace("mbmSave.fail(again);", "")},
                                        {"silent_saves": {}, "wired": ["a.html"]}, True),
        "an unlisted block reddens": ({"a.html": good}, {"silent_saves": {}, "wired": []}, True),
    }
    for name, (files, baseline, want_red) in cases.items():
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for rel, body in files.items():
                (root / rel).write_text(body, encoding="utf-8")
            red = bool(check(root, block, baseline))
        if red != want_red:
            raise SystemExit(f"self-test failed: {name} (red={red}, wanted {want_red})")
    print(f"self-test: {len(cases)} controls behave (unit: control; universe: this script's own cases)")


def main() -> int:
    block = BLOCK_SRC.read_text(encoding="utf-8").strip("\n")
    if not (block.startswith(BEGIN) and block.endswith(END)):
        raise SystemExit("tools/save_state_block.js must start and end with its markers")
    baseline = json.loads(BASELINE.read_text(encoding="utf-8"))
    if "--self-test" in sys.argv:
        self_test(block)
    if "--write" in sys.argv:
        changed = write(ROOT, block, baseline)
        print("wrote:", ", ".join(changed) if changed else "nothing to change")
    errors = check(ROOT, block, baseline)
    total = sum(baseline.get("silent_saves", {}).values())
    print(f"storage safety: {len(pages(ROOT))} pages read; {len(baseline.get('wired', []))} report every save; "
          f"{total} silent save(s) still listed across {len(baseline.get('silent_saves', {}))} page(s) "
          f"(unit: save call; universe: served .html minus .git/node_modules/_attic/_reference)")
    for e in errors:
        print("RED:", e)
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
