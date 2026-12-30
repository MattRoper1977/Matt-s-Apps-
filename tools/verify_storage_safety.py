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
   A page listed under "telling" instead carries the block without that exact
   persist() shape: a page whose only stored thing is a setting, or whose save
   is written another way. It must still use the block for every failure.
5. SPEAKS. On every page that carries the block, each try that writes to
   localStorage (outside the shared blocks themselves) has a catch that calls
   mbmSave.fail( or mbmSave.pref(, or the page's own toast( where it already
   says something more exact -- so the person is told on screen, and a catch
   that merely is not empty does not pass.
4. COPY. Every page that carries the shared "Download a copy / Open a copy"
   block carries it byte for byte as tools/copy_block.js holds it, is named in
   the baseline's "copies" list, and starts it exactly once with its own
   settings. A file read from disk is only ever used through that block.

6. TINT. Every page that carries the shared reading-background block carries
   it byte for byte as tools/tint_block.js holds it, exactly once, and is
   named in the baseline's "tints" list. The block may read the site's
   reading-background choice and may never write it.

--write copies the block into the pages named in the baseline's "wired" list
and rewrites their persist() to report through it. It also refreshes the copy
block in the pages named in "copies". --self-test proves the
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
# _release-docs holds the pinned, byte-for-byte records that packaged lesson apps
# are built from. The publisher does not serve that folder (its pages answer
# 404 on the live site), so nobody can lose work there, and editing a record
# would break the build that checks it against its recorded fingerprint.
SKIP_PARTS = {".git", "node_modules", "_attic", "_reference", "_release-docs"}
BEGIN = "/* mbm-save-state:v1 BEGIN"
END = "/* mbm-save-state:v1 END */"
COPY_SRC = ROOT / "tools" / "copy_block.js"
COPY_BEGIN = "/* mbm-copy:v1 BEGIN"
COPY_END = "/* mbm-copy:v1 END */"
COPY_START = "mbmCopy.start({key:\""
TINT_SRC = ROOT / "tools" / "tint_block.js"
TINT_BEGIN = "/* mbm-tint:v1 BEGIN"
TINT_END = "/* mbm-tint:v1 END */"
TINT_KEY = "mbm_reading_theme"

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


SPEAKS = ("mbmSave.fail(", "mbmSave.pref(", "toast(")


def own_code(text: str) -> str:
    """The page without the shared blocks, which have their own guarded writes."""
    for begin, end_mark in ((BEGIN, END), (COPY_BEGIN, COPY_END)):
        got = block_of(text, begin, end_mark)
        if got:
            text = text.replace(got, "")
    return text


def mute_saves(text: str) -> int:
    """Writing tries, outside the shared blocks, whose catch does not report through mbmSave."""
    code = own_code(text)
    n = 0
    for m in TRY.finditer(code):
        body_end = block_end(code, m.end() - 1)
        if body_end < 0 or "localStorage.setItem(" not in code[m.end():body_end]:
            continue
        c = CATCH.match(code, body_end)
        if not c:
            n += 1
            continue
        catch_end = block_end(code, c.end() - 1)
        if catch_end < 0 or not any(s in code[c.end():catch_end] for s in SPEAKS):
            n += 1
    return n


def telling_ok(text: str) -> str | None:
    """None when a "telling" page uses the block properly, else what is wrong."""
    code = own_code(text)
    fails, prefs = code.count("mbmSave.fail("), code.count("mbmSave.pref(")
    if not fails and not prefs:
        return "carries the save-status block but never reports through it"
    if fails and (code.count("mbmSave.start(") != 1 or "mbmSave.ok(" not in code):
        return "reports a failed save but lacks mbmSave.ok( or a single mbmSave.start("
    return None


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


def block_of(text: str, begin: str = BEGIN, end_mark: str = END) -> str | None:
    start = text.find(begin)
    if start < 0:
        return None
    end = text.find(end_mark, start)
    if end < 0:
        return ""
    return text[start:end + len(end_mark)]


def tint_errors(root: Path, tint_block: str | None, baseline: dict) -> list[str]:
    errors: list[str] = []
    listed: list[str] = baseline.get("tints", [])
    if tint_block is not None and re.search(r"setItem\(\s*K\b|removeItem\(|" + TINT_KEY + r"[\"']\s*,", tint_block):
        errors.append("tools/tint_block.js writes to storage; it may only read the reading-background choice")
    carrying = []
    for path in pages(root):
        rel = path.relative_to(root).as_posix()
        text = path.read_text(encoding="utf-8", errors="replace")
        got = block_of(text, TINT_BEGIN, TINT_END)
        if got is None:
            continue
        carrying.append(rel)
        if tint_block is None or got != tint_block:
            errors.append(f"{rel}: its reading-background block differs from tools/tint_block.js")
        if text.count(TINT_BEGIN) != 1:
            errors.append(f"{rel}: the reading-background block appears {text.count(TINT_BEGIN)} times, expected once")
        if rel not in listed:
            errors.append(f"{rel}: carries the reading-background block but is not in the baseline's tints list")
    for rel in listed:
        if rel not in carrying:
            errors.append(f"{rel}: listed under tints but carries no reading-background block")
    return errors


def write_tints(root: Path, tint_block: str, baseline: dict) -> list[str]:
    changed = []
    for rel in baseline.get("tints", []):
        path = root / rel
        text = path.read_text(encoding="utf-8")
        old = block_of(text, TINT_BEGIN, TINT_END)
        if old:
            new = text.replace(old, tint_block)
        elif text.count("</head>") == 1:
            new = text.replace("</head>", "<script>\n" + tint_block + "\n</script>\n</head>")
        else:
            raise SystemExit(f"{rel}: no single </head> to place the reading-background block before; add it by hand")
        if new != text:
            path.write_text(new, encoding="utf-8")
            changed.append(rel)
    return changed


def check(root: Path, block: str, baseline: dict, copy_block: str | None = None, tint_block: str | None = None) -> list[str]:
    errors: list[str] = tint_errors(root, tint_block, baseline)
    copies: list[str] = baseline.get("copies", [])
    copying: list[str] = []
    known: dict[str, int] = baseline.get("silent_saves", {})
    wired: list[str] = baseline.get("wired", [])
    telling: list[str] = baseline.get("telling", [])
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
            if rel in telling and rel not in wired:
                wrong = telling_ok(text)
                if wrong:
                    errors.append(f"{rel}: {wrong}")
            elif not wired_ok(text):
                errors.append(f"{rel}: persist() does not report through mbmSave (ok, fail and start are all required)")
            mute = mute_saves(text)
            if mute:
                errors.append(f"{rel}: {mute} save(s) whose catch tells nobody (no mbmSave.fail(, mbmSave.pref( or toast()")
        got_copy = block_of(text, COPY_BEGIN, COPY_END)
        if got_copy is not None:
            copying.append(rel)
            if copy_block is None or got_copy != copy_block:
                errors.append(f"{rel}: its copy block differs from tools/copy_block.js")
            if text.count(COPY_BEGIN) != 1:
                errors.append(f"{rel}: the copy block appears {text.count(COPY_BEGIN)} times, expected once")
            if text.count(COPY_START) != 1 or text.count("mbmCopy.start(") != 1:
                errors.append(f"{rel}: the copy block must be started exactly once, with this tool's own settings")
        elif "mbmCopy." in text:
            errors.append(f"{rel}: uses mbmCopy but does not carry the copy block")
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
    for rel in telling:
        if rel in wired:
            errors.append(f"{rel}: listed as both wired and telling")
        if rel not in carrying:
            errors.append(f"{rel}: listed as telling but carries no save-status block")
        if seen.get(rel, 0):
            errors.append(f"{rel}: telling pages may not keep a silent save")
    for rel in carrying:
        if rel not in wired and rel not in telling:
            errors.append(f"{rel}: carries the save-status block but is not in the baseline's wired or telling list")
    for rel in copies:
        if rel not in copying:
            errors.append(f"{rel}: listed under copies but carries no copy block")
    for rel in copying:
        if rel not in copies:
            errors.append(f"{rel}: carries the copy block but is not in the baseline's copies list")
    return errors


def write_copies(root: Path, copy_block: str, baseline: dict) -> list[str]:
    changed = []
    for rel in baseline.get("copies", []):
        path = root / rel
        text = path.read_text(encoding="utf-8")
        old = block_of(text, COPY_BEGIN, COPY_END)
        if old:
            new = text.replace(old, copy_block)
        elif text.count(END) == 1:
            new = text.replace(END, END + "\n" + copy_block)
        else:
            raise SystemExit(f"{rel}: no save-status block to place the copy block after; add it by hand")
        if new != text:
            path.write_text(new, encoding="utf-8")
            changed.append(rel)
    return changed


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
    for rel in baseline.get("telling", []):
        path = root / rel
        text = path.read_text(encoding="utf-8")
        old_block = block_of(text)
        if not old_block:
            raise SystemExit(f"{rel}: listed as telling but carries no save-status block; add it by hand")
        if old_block != block:
            path.write_text(text.replace(old_block, block), encoding="utf-8")
            changed.append(rel)
    return changed


def self_test(block: str, copy_block: str, tint_block: str) -> None:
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
    with_copy = good.replace("mbmSave.start(persist);", "mbmSave.start(persist);\n" + copy_block
                             + "\nmbmCopy.start({key:\"k\",title:\"T\"});")
    cases.update({
        "a page with the copy block passes": ({"a.html": with_copy}, {"silent_saves": {}, "wired": ["a.html"], "copies": ["a.html"]}, False),
        "a tampered copy block reddens": ({"a.html": with_copy.replace("Nothing was changed", "All fine")},
                                          {"silent_saves": {}, "wired": ["a.html"], "copies": ["a.html"]}, True),
        "a copy block that is never started reddens": ({"a.html": with_copy.replace("mbmCopy.start({key:\"k\",title:\"T\"});", "")},
                                                       {"silent_saves": {}, "wired": ["a.html"], "copies": ["a.html"]}, True),
        "an unlisted copy block reddens": ({"a.html": with_copy}, {"silent_saves": {}, "wired": ["a.html"]}, True),
        "a listed page with no copy block reddens": ({"a.html": good}, {"silent_saves": {}, "wired": ["a.html"], "copies": ["a.html"]}, True),
    })
    pref_page = ("<html><body><script>\n" + block + "\nfunction calm(on){try{localStorage.setItem(\"c\",on);}"
                 "catch(e){mbmSave.pref();}}\n</script></body></html>")
    work_page = ("<html><body><script>\n" + block + "\nfunction keep(again){try{localStorage.setItem(\"k\",\"v\");"
                 "mbmSave.ok();}catch(e){mbmSave.fail(again);}}\nmbmSave.start(keep);\n</script></body></html>")
    cases.update({
        "a settings-only page that tells passes": ({"p.html": pref_page}, {"silent_saves": {}, "wired": [], "telling": ["p.html"]}, False),
        "a telling page with its own save shape passes": ({"w.html": work_page}, {"silent_saves": {}, "wired": [], "telling": ["w.html"]}, False),
        "a catch that speaks some other way reddens on a block page": (
            {"p.html": pref_page.replace("mbmSave.pref();", "console.log(e);")}, {"silent_saves": {}, "wired": [], "telling": ["p.html"]}, True),
        "a telling page that never starts the retry reddens": (
            {"w.html": work_page.replace("mbmSave.start(keep);", "")}, {"silent_saves": {}, "wired": [], "telling": ["w.html"]}, True),
        "a telling page that never says saved reddens": (
            {"w.html": work_page.replace("mbmSave.ok();", "")}, {"silent_saves": {}, "wired": [], "telling": ["w.html"]}, True),
        "a second, unreported save on a wired page reddens": (
            {"a.html": good.replace("</script>", "try{localStorage.setItem('z','1')}catch(e){note(e)}</script>")},
            {"silent_saves": {}, "wired": ["a.html"]}, True),
        "a page listed as wired and telling reddens": ({"a.html": good}, {"silent_saves": {}, "wired": ["a.html"], "telling": ["a.html"]}, True),
    })
    tinted = "<html><head><script>\n" + tint_block + "\n</script>\n</head><body></body></html>"
    cases.update({
        "a page with the reading-background block passes": ({"t.html": tinted}, {"silent_saves": {}, "wired": [], "tints": ["t.html"]}, False),
        "a tampered reading-background block reddens": ({"t.html": tinted.replace("never writes it", "writes it")}, {"silent_saves": {}, "wired": [], "tints": ["t.html"]}, True),
        "an unlisted reading-background block reddens": ({"t.html": tinted}, {"silent_saves": {}, "wired": []}, True),
        "a listed page with no reading-background block reddens": ({"t.html": "<html><head></head><body></body></html>"}, {"silent_saves": {}, "wired": [], "tints": ["t.html"]}, True),
        "the block twice on one page reddens": ({"t.html": tinted.replace("</head>", "<script>\n" + tint_block + "\n</script></head>")}, {"silent_saves": {}, "wired": [], "tints": ["t.html"]}, True),
    })
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        (root / "t.html").write_text(tinted, encoding="utf-8")
        writing = tint_block.replace("function read(){", "function read(){try{localStorage.setItem(K,\"pink\")}catch(e){}")
        if not tint_errors(root, writing, {"tints": ["t.html"]}):
            raise SystemExit("self-test failed: a reading-background block that writes the choice must redden")
    cases.update({
        "a pinned release record that is never served is not read": (
            {"_release-docs/x/b.html": "<script>try{localStorage.setItem('x','1')}catch(e){}</script>"},
            {"silent_saves": {}, "wired": []}, False),
        "the same page outside that folder still reddens": (
            {"x/b.html": "<script>try{localStorage.setItem('x','1')}catch(e){}</script>"},
            {"silent_saves": {}, "wired": []}, True),
    })
    for name, (files, baseline, want_red) in cases.items():
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for rel, body in files.items():
                (root / rel).parent.mkdir(parents=True, exist_ok=True)
                (root / rel).write_text(body, encoding="utf-8")
            red = bool(check(root, block, baseline, copy_block, tint_block))
        if red != want_red:
            raise SystemExit(f"self-test failed: {name} (red={red}, wanted {want_red})")
    print(f"self-test: {len(cases)} controls behave (unit: control; universe: this script's own cases)")


def main() -> int:
    block = BLOCK_SRC.read_text(encoding="utf-8").strip("\n")
    if not (block.startswith(BEGIN) and block.endswith(END)):
        raise SystemExit("tools/save_state_block.js must start and end with its markers")
    copy_block = COPY_SRC.read_text(encoding="utf-8").strip("\n")
    if not (copy_block.startswith(COPY_BEGIN) and copy_block.endswith(COPY_END)):
        raise SystemExit("tools/copy_block.js must start and end with its markers")
    tint_block = TINT_SRC.read_text(encoding="utf-8").strip("\n")
    if not (tint_block.startswith(TINT_BEGIN) and tint_block.endswith(TINT_END)):
        raise SystemExit("tools/tint_block.js must start and end with its markers")
    baseline = json.loads(BASELINE.read_text(encoding="utf-8"))
    if "--self-test" in sys.argv:
        self_test(block, copy_block, tint_block)
    if "--write" in sys.argv:
        changed = write(ROOT, block, baseline) + write_copies(ROOT, copy_block, baseline) + write_tints(ROOT, tint_block, baseline)
        print("wrote:", ", ".join(changed) if changed else "nothing to change")
    errors = check(ROOT, block, baseline, copy_block, tint_block)
    total = sum(baseline.get("silent_saves", {}).values())
    print(f"storage safety: {len(pages(ROOT))} pages read; {len(baseline.get('wired', []))} report every save; "
          f"{len(baseline.get('telling', []))} more say when a save or a setting is not kept; "
          f"{len(baseline.get('copies', []))} offer a copy; "
          f"{len(baseline.get('tints', []))} follow the reading background; "
          f"{total} silent save(s) still listed across {len(baseline.get('silent_saves', {}))} page(s) "
          f"(unit: save call; universe: served .html minus .git/node_modules/_attic/_reference/_release-docs)")
    for e in errors:
        print("RED:", e)
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
