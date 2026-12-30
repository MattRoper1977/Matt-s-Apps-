"""Exercise the read-only verifier against isolated mutations of the current files."""
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

sys.dont_write_bytecode = True
from verify_teacher_upgrade import ADDED, BASELINE_FILES, EXCLUDED, TARGETS

HERE = Path(__file__).resolve().parent
SOURCE = HERE.parents[1]


def verify(root, expected):
    result = subprocess.run(
        [sys.executable, str(HERE / "verify_teacher_upgrade.py"), str(root), "--json"],
        text=True, capture_output=True,
    )
    if result.returncode != int(bool(expected)):
        raise AssertionError(result.stderr or result.stdout)
    report = json.loads(result.stdout)
    failed = {item["check"] for item in report["findings"] if item["status"] != "pass"}
    if failed != expected or report["summary"]["pass"] < 45 - len(expected):
        raise AssertionError(report["summary"], failed, expected)


def main():
    catalogue = json.loads((SOURCE / "apps.json").read_text(encoding="utf-8"))
    local = {item["f"] for space in catalogue["spaces"] for item in space["items"]
             if not item["f"].startswith(("https://", "http://"))}
    with tempfile.TemporaryDirectory() as td:
        root = Path(td)
        for rel in sorted(local.union(BASELINE_FILES, ADDED, TARGETS)):
            if Path(rel).is_absolute() or ".." in Path(rel).parts:
                raise ValueError("Expected a relative catalogue path")
            (root / rel).parent.mkdir(exist_ok=True, parents=True)
            shutil.copyfile(SOURCE / rel, root / rel)
        verify(root, set())
        bridge = '<script src="teacher-workflow.js"></script>'
        changes = [(name, bridge, f"privacy exclusion: {name}") for name in EXCLUDED]
        changes += [
            ("StageSightlineStudio.html", bridge, "workflow integration: StageSightlineStudio.html"),
            ("ChoreoStudio.html", bridge, "studio forward"),
            ("Data_Manager_Studio.html", '<img src="//example.invalid/a">', "offline runtime: Data_Manager_Studio.html"),
            ("Evidence_Binder.html", "<!-- mbm-outcome-id-safety:v1 -->", "Evidence Binder criterion identity"),
        ]
        for name, extra, check in changes:
            path = root / name
            original = path.read_bytes()
            path.write_bytes(original + extra.encode("utf-8"))
            verify(root, {check})
            path.write_bytes(original)
        print(f"Valid checkout accepted and {len(changes)} isolated regressions rejected")


if __name__ == "__main__":
    main()
