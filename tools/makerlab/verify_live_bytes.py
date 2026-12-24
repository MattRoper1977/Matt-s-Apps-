#!/usr/bin/env python3
"""Prove the Maker Lab suite serves exactly the bytes that were merged.

Pages publishes asynchronously, so this waits: it re-fetches until every file
matches or the attempts run out, and reports the attempt it succeeded on. The
inventory is the payload manifest, not a list typed here — a file added to the
suite without a manifest record would otherwise be silently unproven.

Every request is cache-busted with the merge SHA and sent with no-store, so a
match cannot be a CDN copy of the previous deploy.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

MANIFEST = "_release-docs/teesside-maker-lab-pro-v2.1/PAYLOAD_MANIFEST.json"
RUNTIME_PREFIX = "Teesside_Maker_Lab_PRO/"
# Exact reviewed raw and served pairs for the four pages with the staff footer.
STAFF_PAGES = {
  "Teesside_Maker_Lab_PRO/PORTFOLIO_MODERATION_HUB.html": [
    "7e025b2fe7e99dcc7e9622c30a652ea48ba7e9f8854a94f3894cf243fa38243b",
    "a95fee0dace28ac02953d9cc44b9d192b4cf60b309f4d5d304fa7bc73056cc9e"
  ],
  "Teesside_Maker_Lab_PRO/QUICK_START.html": [
    "ade038deb38d873969e8f78da764a7c28d62d5254b4adbb623d80773b0f1da17",
    "0fe219bee3c94256a5bc686711c63c2bca5ffd00b1d7d70bafc4ca92948bec77"
  ],
  "Teesside_Maker_Lab_PRO/RELEASE_SELF_CHECK.html": [
    "05e3d0858cd353f742e98dec8a3dd27c18278e24cddf8164aab9096163b3b2b1",
    "4400646ecd23a1f9c6d973c985039f17611d54f73c1eaebdbeb6e8adc61437d6"
  ],
  "Teesside_Maker_Lab_PRO/TEACHER_STUDIO_DIRECTOR.html": [
    "b51bf2ce31339a54942627cee3b64f56514502d240aa3aab3b1366748b745f25",
    "92943f71640688191e5668c62e5dca5ae2db2fe9e5f504229cb00fdc199858e6"
  ]
}
SOURCE_NOTES = frozenset([
  "Teesside_Maker_Lab_PRO/CHANGELOG.md",
  "Teesside_Maker_Lab_PRO/INTEROPERABILITY_AND_PORTABLE_EVIDENCE.md",
  "Teesside_Maker_Lab_PRO/PATCH_NOTES_v2.1.md",
  "Teesside_Maker_Lab_PRO/PATHWAY_AND_EVIDENCE_MAP_PRO.md",
  "Teesside_Maker_Lab_PRO/PROFESSIONAL_UPGRADE_ARCHITECTURE.md",
  "Teesside_Maker_Lab_PRO/README.md",
  "Teesside_Maker_Lab_PRO/SHA256SUMS.txt",
  "Teesside_Maker_Lab_PRO/SOURCE_NOTES.md",
  "Teesside_Maker_Lab_PRO/TEACHER_WORKSHOP_MATRIX_PRO.md",
  "Teesside_Maker_Lab_PRO/VERIFICATION_REPORT.md",
  "Teesside_Maker_Lab_PRO/VERSION.txt"
])
HEADERS = {
    "Cache-Control": "no-cache, no-store, max-age=0",
    "Pragma": "no-cache",
    "User-Agent": "MadeByMatt-MakerLab-Deploy-Proof/1",
}


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def fetch(url: str) -> tuple[bytes, int, str]:
    request = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(request, timeout=30) as response:
        return response.read(), response.status, response.headers.get("Content-Type", "")


def check(records: list[dict], base: str, sha: str, attempt: int) -> list[dict]:
    rows = []
    for record in records:
        url = urllib.parse.urljoin(base, record["path"])
        url += f"?source={urllib.parse.quote(sha)}&attempt={attempt}"
        try:
            body, status, ctype = fetch(url)
            served = sha256(body)
            if record['path'] in SOURCE_NOTES:
                raise ValueError('Working note unexpectedly served')
            raw, expected = STAFF_PAGES.get(record['path'], (record['sha256'], record['sha256']))
            if raw != record['sha256']:
                raise ValueError('Changed source requires a new public-page review')
            html_ok = not record["path"].endswith(".html") or "text/html" in ctype.lower()
            rows.append({
                "path": record["path"],
                "url": url,
                "http": status,
                "content_type": ctype,
                "source_sha256": raw, "expected_sha256": expected,
                "served_sha256": served,
                "match": status == 200 and served == expected and html_ok,
            })
        except urllib.error.HTTPError as error:
            rows.append({"path": record["path"], "url": url, "http": error.code,
                         "match": error.code == 404 and record["path"] in SOURCE_NOTES})
        except Exception as error:  # noqa: BLE001 - any failure is a failed proof
            rows.append({"path": record["path"], "url": url, "match": False, "error": str(error)})
    return rows


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--repo-root", type=Path, default=Path("."))
    parser.add_argument("--base", required=True, help="published Apps root, e.g. https://.../Matt-s-Apps-/")
    parser.add_argument("--sha", required=True, help="merge commit being proven")
    parser.add_argument("--attempts", type=int, default=60)
    parser.add_argument("--sleep", type=float, default=10)
    parser.add_argument("--json-out", type=Path)
    args = parser.parse_args()

    manifest = json.loads((args.repo_root.resolve() / MANIFEST).read_text(encoding="utf-8"))
    records = [r for r in manifest["records"] if r["path"].startswith(RUNTIME_PREFIX)]
    paths = {r['path'] for r in records}
    if not (SOURCE_NOTES | set(STAFF_PAGES)) <= paths:
        raise ValueError('Missing reviewed publication record')
    for row in records:
        if sha256((args.repo_root.resolve()/row['path']).read_bytes()) != row['sha256']:
            raise ValueError('Source manifest does not match ' + row['path'])
    if not records:
        raise SystemExit(f"no runtime records under {RUNTIME_PREFIX} in {MANIFEST}")

    base = args.base if args.base.endswith("/") else args.base + "/"
    rows: list[dict] = []
    attempt = 0
    passed = False
    for attempt in range(1, args.attempts + 1):
        rows = check(records, base, args.sha, attempt)
        if all(row["match"] for row in rows):
            passed = True
            break
        if attempt < args.attempts:
            time.sleep(args.sleep)

    report = {
        "status": "PASS" if passed else "FAIL",
        "base": base,
        "merge_sha": args.sha,
        "attempt": attempt,
        "files_proven": len(rows),
        "files": rows,
    }
    print(json.dumps(report, indent=2))
    if args.json_out:
        args.json_out.parent.mkdir(parents=True, exist_ok=True)
        args.json_out.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    return 0 if passed else 1


if __name__ == "__main__":
    raise SystemExit(main())
