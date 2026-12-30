#!/usr/bin/env python3
"""Run the current Apps workflow on localhost using disposable synthetic data.

Only the six files copied in build_site are taken from the checkout. The hub,
adapter hosts and root HUD are fixtures. No installer or saved profile is used.
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import json
import secrets
import shutil
import tempfile
import threading
from contextlib import contextmanager
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Iterator

from playwright.sync_api import Browser, Page, sync_playwright

SOURCE = Path(__file__).resolve().parents[2]
ATTACHMENT = b"Fixture evidence attachment"


def isolated_context(browser: Browser, base: str, width: int, height: int, errors: list[str]):
    context = browser.new_context(accept_downloads=True, service_workers="block",
                                  viewport={"width": width, "height": height})
    context.set_default_timeout(6000)

    def restrict(route):
        if route.request.url.startswith(base + "/") and route.request.method in {"GET", "HEAD"}:
            route.continue_()
        else:
            errors.append("Unexpected outbound request")
            route.abort()

    context.route("**/*", restrict)
    context.on("page", lambda page: attach_errors(page, errors))
    return context


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, fmt: str, *args: object) -> None:
        return


@contextmanager
def serve(root: Path) -> Iterator[str]:
    handler = lambda *a, **kw: QuietHandler(*a, directory=str(root), **kw)  # noqa: E731
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield f"http://127.0.0.1:{server.server_port}"
    finally:
        server.shutdown()
        thread.join(timeout=5)
        server.server_close()


def fixture_html(title: str, body: str, pre_script: str = "") -> str:
    return f'''<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{title} — Made by Matt</title><link rel="stylesheet" href="teacher-workflow.css"><style>body{{font-family:system-ui;margin:24px}}textarea{{display:block;width:min(640px,100%);min-height:80px;margin:8px 0}}button{{min-height:44px}}</style></head><body>{body}<script>{pre_script}</script><script defer src="teacher-workflow.js"></script></body></html>'''


def build_site(root: Path) -> None:
    for rel in [
        "Data_Manager_Studio.html", "teacher-workflow.js", "teacher-workflow.css",
        "evidence-schema-v2.json", "awarding-body-templates.json", "suite-health.html",
    ]:
        shutil.copy2(SOURCE / rel, root / rel)
    (root / "favicon.ico").write_bytes(b"\x00\x00\x01\x00")
    # The estate HUD lives in the Site repository.
    (root / "hud.js").write_text("/* estate hud stub for the fixture site */\n", encoding="utf-8")
    (root / "index.html").write_text('<!doctype html><title>Fixture Hub</title>', encoding="utf-8")

    classroom_script = r'''
window.used=[];window.keepApart=[];window.pupils=[];
window.renderTags=function(){document.getElementById("rosterStatus").textContent=document.getElementById("pickNames").value.split(/\n/).filter(Boolean).length+" names"};
window.persist=function(){localStorage.setItem("fixture.classroom.saved","1")};
'''
    (root / "Classroom_Toolkit.html").write_text(
        fixture_html(
            "Classroom Toolkit",
            '<h1>Classroom Toolkit fixture</h1><textarea id="pickNames"></textarea><textarea id="grpNames"></textarea><p id="rosterStatus"></p>',
            classroom_script,
        ), encoding="utf-8"
    )

    writing_script = r'''
window.curFrame="science";window.texts={science:["The result increased.","This supports the prediction."]};
window.frameById=function(){return {title:"Science method"}};
window.stitch=function(parts){return parts.join("\n\n")};
'''
    (root / "Writing_Frames.html").write_text(
        fixture_html(
            "Writing Frames Studio",
            '<h1>Writing fixture</h1><div class="box"><div id="previewBox">The result increased.\n\nThis supports the prediction.</div><div class="acts"><button id="copyB">Copy</button></div></div>',
            writing_script,
        ), encoding="utf-8"
    )
    (root / "Feelings_Checkin.html").write_text(
        fixture_html("Synthetic host", '<h1>Feelings Check-in fixture</h1><p>Private wellbeing tool.</p>'), encoding="utf-8"
    )

    (root / "Regulation_Station.html").write_text(
        fixture_html("Synthetic host", "<h1>Second privacy fixture</h1>"), encoding="utf-8"
    )
    apps = {
        "title": "Studio Suite fixture",
        "spaces": [
            {
                "cat": "Teacher tools",
                "items": [
                    {"f": "Data_Manager_Studio.html", "n": "Data Manager Studio", "d": "Data workflow", "i": "🧭", "c": "#2F6B4D"},
                    {"f": "Classroom_Toolkit.html", "n": "Classroom Toolkit", "d": "Roster adapter", "i": "⏲️", "c": "#c2410c"},
                ],
            },
            {
                "cat": "Learn & organise",
                "items": [
                    {"f": "Writing_Frames.html", "n": "Writing Frames Studio", "d": "Evidence hand-off", "i": "✍️", "c": "#0d9488"},
                    {"f": "Feelings_Checkin.html", "n": "Feelings Check-in", "d": "Privacy exclusion", "i": "😊", "c": "#e8b13a"},
                ],
            },
            {
                "cat": "Integration",
                "items": [
                    {"f": "https://example.invalid/official", "n": "External integration fixture", "d": "External links are reported, not fetched", "i": "🔗", "c": "#334455"}
                ],
            },
        ],
    }
    (root / "apps.json").write_text(json.dumps(apps, ensure_ascii=False, indent=2), encoding="utf-8")


def attach_errors(page: Page, errors: list[str]) -> None:
    page.on("response", lambda r: errors.append(f"HTTP {r.status} {r.url}") if r.status >= 400 else None)
    page.on("pageerror", lambda exc: errors.append(f"pageerror {page.url}: {exc}"))
    page.on("console", lambda msg: errors.append(f"console {page.url}: {msg.text}") if msg.type == "error" else None)
    page.on("requestfailed", lambda req: errors.append(f"requestfailed {req.url}: {req.failure}"))


def check(tests: list[dict], name: str, condition: bool, detail: str) -> None:
    if not condition:
        raise AssertionError(name)
    tests.append({"name": name, "detail": detail})


def click_nav(page: Page, view: str) -> None:
    page.locator(f'nav button[data-view="{view}"]').click()
    page.locator(f'[data-view-panel="{view}"]').wait_for(state="visible")


def button_heights(page: Page) -> list[float]:
    return page.locator("button:visible").evaluate_all("els => els.map(e => e.getBoundingClientRect().height)")


def run_workflow(browser: Browser, base: str, work: Path, tests: list[dict], errors: list[str], password: str) -> tuple[Path, Path]:
    context = isolated_context(browser, base, 1366, 768, errors)
    page = context.new_page()
    page.goto(base + "/Data_Manager_Studio.html", wait_until="load")
    page.locator("#dashNotice").wait_for()
    check(tests, "Data Manager boots", "Teacher command centre" in page.locator("main").inner_text(), "dashboard rendered")

    click_nav(page, "learners")
    page.locator("#addCohortB").focus()
    page.locator("#addCohortB").click()
    page.locator("#cohortDialog").wait_for(state="visible")
    page.wait_for_function("document.activeElement && document.activeElement.id === 'cohortName'")
    focused = page.evaluate("document.activeElement && document.activeElement.id")
    check(tests, "Dialog focus enters first field", focused == "cohortName", f"focused element was {focused!r}")
    page.locator("#cohortName").fill("Year 10 Art")
    page.locator("#cohortYear").fill("2026–27")
    page.locator('#cohortForm button[type="submit"]').click()
    page.locator("#cohortDialog").wait_for(state="hidden")
    page.wait_for_function("document.activeElement.id === 'addCohortB'")
    returned = page.evaluate("document.activeElement && document.activeElement.id")
    check(tests, "Dialog focus returns to trigger", returned == "addCohortB", f"focus returned to {returned!r}")

    page.locator("#bulkLearnerB").click()
    page.locator("#bulkDialog").wait_for(state="visible")
    page.locator("#bulkNames").fill("L001\tFixture Alpha\nL002\tFixture Beta")
    page.locator('#bulkForm button[type="submit"]').click()
    page.locator("#bulkDialog").wait_for(state="hidden")
    page.locator("#learnerRows tr").first.wait_for()
    check(tests, "Bulk class import", page.locator("#learnerRows tr").count() == 2, "two stable learner records shown")

    page.locator("#learnerCohortFilter").select_option(label="Year 10 Art")
    page.locator("#publishRosterB").click()
    page.locator("#shareDialog").wait_for(state="visible")
    page.locator("#sharePart [data-close]").click()
    shared_keys = ["mbm.teacher.v1.rosters", "ps_coldcall_roster", "ps_coldcall_roster__stamp"]
    empty = "keys => keys.every(k => localStorage.getItem(k) === null)"
    check(tests, "Cancel sharing", page.evaluate(empty, shared_keys), "no class list stored")
    page.locator("#publishRosterB").click()
    page.locator("#shareGoB").click()
    cohorts = page.evaluate("JSON.parse(localStorage.getItem('mbm.teacher.v1.rosters')).cohorts")
    roster = ["Fixture Alpha", "Fixture Beta"]
    check(tests, "Shared roster publication",
          len(cohorts) == 1 and cohorts[0]["learners"] == [{"displayName": n} for n in roster]
          and page.evaluate("JSON.parse(localStorage.getItem('ps_coldcall_roster'))") == roster,
          "one cohort, names only, both formats")

    click_nav(page, "programmes")
    page.locator("#addProgrammeB").click()
    page.locator("#programmeDialog").wait_for(state="visible")
    page.locator("#programmeFramework").select_option("aqa-uas")
    page.locator("#programmeName").fill("AQA UAS Science Skills")
    # UAS records achievement and has no level or grade.
    check(
        tests,
        "UAS has no level (C5)",
        page.locator("#programmeLevel").is_disabled()
        and page.locator("#programmeLevel").input_value() == "",
        "Level / size is disabled and empty while the AQA UAS profile is active",
    )
    page.locator("#programmeVersion").fill("Fixture version")
    page.locator('#programmeForm button[type="submit"]').click()
    page.locator("#programmeDialog").wait_for(state="hidden")
    page.locator("[data-new-unit]").click()
    page.locator("#unitDialog").wait_for(state="visible")
    page.locator("#unitCode").fill("SCI-001")
    page.locator("#unitName").fill("Plan and review a practical")
    page.locator("#unitSource").fill("Current centre unit document")
    page.locator("#unitCriteria").fill("1 | Plans a fair test | Written plan or observation\n2 | Reviews results using evidence | Learner review and data")
    page.locator('#unitForm button[type="submit"]').click()
    page.locator("#unitDialog").wait_for(state="hidden")
    check(tests, "Programme and criterion setup", page.locator(".criterion").count() == 2, "two coded criteria rendered")

    click_nav(page, "evidence")
    page.locator('#evidenceView [data-action="new-evidence"]').click()
    page.locator("#evidenceDialog").wait_for(state="visible")
    for checkbox in page.locator("#evLearners input").all():
        checkbox.check()
    page.locator("#evUnit").select_option(index=1)
    page.locator("#evCriteria input").first.check()
    page.locator("#evRecordTitle").fill("Practical planning evidence")
    page.locator("#evNote").fill("Both learners identified variables and recorded a plan. Staff review is still required.")
    page.locator("#evAssessor").fill("Test Assessor")
    page.locator("#evDecision").select_option("not-assessed")
    page.locator("#evIndependence").select_option("supported")
    attachment = work / "planning-note.txt"
    attachment.write_bytes(ATTACHMENT)
    page.locator("#evFiles").set_input_files(str(attachment))
    page.locator('#evidenceForm button[type="submit"]').click()
    page.locator("#evidenceDialog").wait_for(state="hidden", timeout=15000)
    page.locator("#evidenceRows tr").first.wait_for()
    check(tests, "Evidence with hashed attachment", page.locator("#evidenceRows tr").count() == 1 and "1" in page.locator("#evidenceRows tr").first.inner_text(), "one evidence record saved with one attachment")

    click_nav(page, "coverage")
    page.locator("#coverageUnitSel").select_option(index=1)
    page.locator("#coverageCohortSel").select_option(label="Year 10 Art")
    page.locator("#coverageBody tr").first.wait_for()
    check(tests, "Coverage matrix", page.locator("#coverageBody tr").count() == 2 and page.locator("#coverageHead th").count() == 3, "two learners by two criteria rendered")

    click_nav(page, "exports")
    page.locator("#backupB").click()
    with page.expect_download(timeout=15000) as info:
        page.locator("#vaultPlainB").click()
    download = info.value
    backup_path = work / "fixture.mbm-data.json"
    download.save_as(str(backup_path))
    page.wait_for_function("document.querySelector('#backupBanner').textContent.includes('Backup is current')")
    payload = json.loads(backup_path.read_text(encoding="utf-8"))
    state = payload["state"]
    attachment_data = payload["attachmentData"]
    valid_backup = (
        payload.get("format") == "made-by-matt-data-manager-backup"
        and len(state.get("learners", [])) == 2
        and len(state.get("evidence", [])) == 1
        and len(state.get("attachments", [])) == 1
        and len(attachment_data) == 1
        and state["attachments"][0]["hash"] == hashlib.sha256(ATTACHMENT).hexdigest()
        and base64.b64decode(attachment_data[0]["data"], validate=True) == ATTACHMENT
        and state["evidence"][0]["decision"] == "not-assessed"
    )
    check(tests, "Full backup integrity", valid_backup, "backup contains 2 learners, 1 evidence record, attachment bytes and SHA-256")

    locked_path = work / "fixture.mbm-vault.json"
    page.locator("#backupB").click()
    page.locator("#vaultPass1").fill(password)
    page.locator("#vaultPass2").fill(password)
    page.locator("#vaultAck").check()
    with page.expect_download(timeout=15000) as info:
        page.locator("#vaultLockB").click()
    info.value.save_as(str(locked_path))
    envelope = json.loads(locked_path.read_text(encoding="utf-8"))
    check(tests, "Locked download", envelope["format"] == "MBM_DMS_ENCRYPTED_BACKUP"
          and "state" not in envelope and bool(envelope["ciphertextB64"]),
          "locked backup contains an envelope")
    heights = button_heights(page)
    check(tests, "44px visible controls", bool(heights) and min(heights) >= 44, f"minimum visible button height {min(heights):.1f}px")

    click_nav(page, "dashboard")
    page.reload(wait_until="load")
    click_nav(page, "learners")
    check(tests, "IndexedDB reload persistence", page.locator("#learnerRows tr").count() == 2, "two learners remained after reload")

    classroom = context.new_page()
    classroom.goto(base + "/Classroom_Toolkit.html", wait_until="load")
    classroom.locator("#mbm-teacher-launcher").click()
    classroom.locator("#mbm-teacher-dialog").wait_for(state="visible")
    classroom.locator("#mbm-use-roster").click()
    pick = classroom.locator("#pickNames").input_value().splitlines()
    groups = classroom.locator("#grpNames").input_value().splitlines()
    check(tests, "Classroom Toolkit roster adapter", pick == roster and groups == roster, f"picker/groups received {pick}")

    writing = context.new_page()
    writing.goto(base + "/Writing_Frames.html", wait_until="load")
    check(tests, "Teacher launcher off by default", writing.locator("#mbm-teacher-launcher").count() == 0,
          "writing host has no teacher panel")
    writing.locator("[data-mbm-handoff]").click()
    outbox = writing.evaluate("JSON.parse(localStorage.getItem('mbm.teacher.v1.outbox')).records")
    check(tests, "Writing evidence hand-off", len(outbox) == 1 and outbox[0]["status"] == "draft" and outbox[0]["recordType"] == "learner-evidence" and "supports the prediction" in outbox[0]["evidence"]["note"], "draft queued without an automatic assessment decision")

    for name in ("Feelings_Checkin.html", "Regulation_Station.html"):
        private = context.new_page()
        private.goto(base + "/" + name + "?teacher=1")
        check(tests, "Wellbeing exclusion " + name,
              private.locator("#mbm-teacher-launcher, [data-mbm-handoff], #mbm-teacher-dialog").count() == 0
              and private.evaluate("typeof window.MBMTeacher === 'undefined'"),
              "no teacher API or controls even with an unrelated title and teacher query")
    page.locator("#clearRosterB").click()
    page.locator("#clearGoB").click()
    check(tests, "Clear shared roster", page.evaluate(empty, shared_keys)
          and page.locator("#learnerRows tr").count() == 2, "local learners retained")

    health = context.new_page()
    health.goto(base + "/suite-health.html", wait_until="load")
    health.locator("#runB").click()
    health.wait_for_function("document.querySelector('#live').textContent.includes('Check complete')")
    fails = int(health.locator(".stat.fail b").inner_text())
    check(tests, "Suite Health v2", fails == 0 and health.locator("#catalogueRows tr").count() == 5
          and health.locator("#integrationRows tr .s-pass").count() == 5, "catalogue and five upgrade assets pass; external target is informational")

    context.close()
    return backup_path, locked_path


def restore_and_mobile(browser: Browser, base: str, backup_path: Path, tests: list[dict], errors: list[str], password: str = "") -> None:
    context = isolated_context(browser, base, 1366, 768, errors)
    page = context.new_page()
    page.goto(base + "/Data_Manager_Studio.html", wait_until="load")
    click_nav(page, "exports")
    page.locator("#restoreFile").set_input_files(str(backup_path))
    if password:
        page.locator("#vaultPassR").fill(password)
        page.locator("#vaultUnlockB").click()
    page.locator("#restoreDialog").wait_for(state="visible")
    check(tests, "Restore defaults", page.locator("#replaceRestoreB").is_disabled(),
          "destructive replacement disabled")
    page.locator("#mergeRestoreB").click()
    page.locator("#restoreDialog").wait_for(state="hidden", timeout=15000)
    page.reload()
    click_nav(page, "learners")
    learners = page.locator("#learnerRows tr").count()
    click_nav(page, "evidence")
    evidence = page.locator("#evidenceRows tr").count()
    page.locator("[data-edit-evidence]").first.click()
    page.locator("#evidenceDialog").wait_for(state="visible")
    attachment_visible = "planning-note.txt" in page.locator("#existingFiles").inner_text()
    with page.expect_download() as download:
        page.locator("#existingFiles [data-download-attachment]").click()
    restored = download.value.path().read_bytes()
    kind = "locked" if password else "plain"
    check(tests, f"Restored attachment ({kind})", restored == ATTACHMENT,
          "download from restored evidence matches original bytes")
    page.locator("#evidenceDialog [data-close]").first.click()
    check(tests, "Fresh-context backup restore", learners == 2 and evidence == 1 and attachment_visible, "learners, evidence metadata and attachment blob restored")

    page.set_viewport_size({"width": 390, "height": 844})
    click_nav(page, "dashboard")
    overflow = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    heights = button_heights(page)
    check(tests, "Mobile layout and targets", overflow <= 1 and min(heights) >= 44, f"horizontal overflow {overflow}px; minimum button {min(heights):.1f}px")
    context.close()


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--browser-executable", default="", help="optional Chromium/Chrome executable; blank uses Playwright bundled Chromium")
    args = ap.parse_args()
    tests: list[dict] = []
    errors: list[str] = []
    with tempfile.TemporaryDirectory(prefix="mbm-browser-smoke-") as td:
        root = Path(td) / "site"
        root.mkdir()
        build_site(root)
        with serve(root) as base, sync_playwright() as pw:
            launch_args = {"headless": True}
            if args.browser_executable:
                launch_args["executable_path"] = args.browser_executable
            browser = pw.chromium.launch(**launch_args)
            try:
                password = secrets.token_urlsafe(24)
                backup, locked = run_workflow(browser, base, Path(td), tests, errors, password)
                restore_and_mobile(browser, base, backup, tests, errors)
                restore_and_mobile(browser, base, locked, tests, errors, password)
            finally:
                browser.close()

    if errors:
        raise AssertionError("; ".join(errors))
    tests.append({"name": "Browser console and network", "detail": "no console errors, page errors or failed requests"})
    for item in tests:
        print(f"PASS {item['name']}: {item['detail']}")
    print(f"{len(tests)} checks passed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
