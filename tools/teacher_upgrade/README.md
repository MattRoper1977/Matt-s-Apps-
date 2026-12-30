# Teacher workflow checks

Run the **Teacher upgrade contract** workflow manually, or use Python 3.12,
Node.js 22 and Playwright for Python from the repository root.

```sh
python tools/teacher_upgrade/verify_teacher_upgrade.py
python tools/teacher_upgrade/test_verify_teacher_upgrade.py
python -m pip install playwright==1.62.0
python -m playwright install chromium
python tools/teacher_upgrade/browser_smoke.py
```

The verifier reads the current catalogue and source files. Its negative controls
change only temporary copies. The browser test accepts an optional
`--browser-executable` path for an existing Chromium installation.

The browser test uses temporary localhost files and new browser contexts.
It exercises the current Data Manager, teacher workflow, schema, templates
and Suite Health with synthetic data. Classroom Toolkit, Writing Frames,
wellbeing hosts, the catalogue and root HUD are fixtures. The test checks
adapter behaviour separately from the source checks on the actual studios.
It does not test the published site or the full HUD.

Plain and locked backups are restored in separate contexts. The test downloads
the restored attachments and compares their bytes with the original. Backups,
passphrases and profiles are discarded when the test ends. Results go to the
test log. No studio installer, runtime copies or historical reports are needed.
