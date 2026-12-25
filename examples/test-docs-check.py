"""Replay synthetic Git objects and Actions records. No checkout, gh or SPT needed."""
import contextlib
import importlib.util
import io
from pathlib import Path
import subprocess
import textwrap
import unittest
from types import SimpleNamespace
from unittest.mock import patch


here = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("scan", here / "check-docs.py")
scan = importlib.util.module_from_spec(spec)
spec.loader.exec_module(scan)
template = (here / "docs-check.yml").read_text(encoding="utf-8")
inline = template.split("        shell: python\n        run: |\n", 1)[1].split("\n  notify:", 1)[0]
gate = {"__name__": "offline"}
exec(compile(textwrap.dedent(inline), "docs-check.yml", "exec"), gate)

GOOD = "<!-- docs-check:start -->\n- [手册](./start/手册.md)\n<!-- docs-check:end -->"
TREE = b"100644 blob 123\tdocs/README.md\0"
TARGET = "100644 blob 234\tdocs/start/手册.md\0".encode()


def check(index=GOOD, target=TARGET, tree=TREE):
    blob = index.encode() if isinstance(index, str) else index
    commands = {
        ("ls-tree", "-rz", "HEAD", "--", "docs/"): tree + target,
        ("cat-file", "-s", "HEAD:docs/README.md"): str(len(blob)).encode(),
        ("cat-file", "blob", "HEAD:docs/README.md"): blob,
    }
    out = io.StringIO()
    with patch.object(scan, "git", lambda *args: commands[args]), \
            contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
        return scan.main(), out.getvalue()


def history():
    run = dict(id=11, workflow_id=2, event="schedule", head_branch="main",
               run_number=11, run_attempt=1, status="in_progress", conclusion=None,
               created_at="2026-01-12T22:17:00Z")
    before = dict(run, id=9, run_number=9, status="completed", conclusion="success",
                  created_at="2026-01-11T22:17:00Z")
    job = dict(run_id=9, name="Scan docs index", conclusion="success",
               steps=[dict(name="Inspect tracked targets", conclusion="success")])
    return [run, before], [job]


def transition(runs, jobs):
    return gate["should_alert"](runs, jobs, 11, "main")


class Replay(unittest.TestCase):
    def test_cycle(self):
        prior_ok = False
        for day, (target, expected, alert) in enumerate([
            (TARGET, 0, False), (b"", 3, True), (b"", 3, False),
            (TARGET, 0, False), (b"", 3, True)
        ], 1):
            code, _ = check(target=target)
            runs, jobs = history()
            if not prior_ok:
                runs[1]["conclusion"] = "failure"
            would_notify = code == 3 and transition(runs, jobs)
            print(f"Day {day}   exit={code}   would_notify={would_notify}")
            self.assertEqual((code, would_notify), (expected, alert))
            prior_ok = code == 0

    def test_missing(self):
        for target in (b"", TARGET.replace(b"start/", b"Start/"),
                       TARGET.replace(b"100644", b"120000"), TARGET.replace(b"100644", b"160000")):
            status, output = check(target=target)
            self.assertEqual(status, 3)
            self.assertIn("lines: 2", output)
            self.assertNotIn("手册", output)

    def test_invalid_never_means_broken(self):
        for invalid in ("", b"\xff", GOOD + "\n" + GOOD, scan.START + "\n" + scan.STOP,
                        "x" * (scan.LIMIT + 1), GOOD.replace("start/", "../"),
                        GOOD.replace("start/", "https://example.invalid/"),
                        GOOD.replace(".md)", ".md#part)"),
                        GOOD.replace(scan.STOP, "- broken\n" + scan.STOP)):
            self.assertEqual(check(index=invalid, target=b"")[0], 2)
        self.assertEqual(check(tree=b"")[0], 2)
        with patch.object(scan, "git", side_effect=subprocess.TimeoutExpired("git", 30)), \
                contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(scan.main(), 2)

    def test_ambiguous_history(self):
        runs, jobs = history()
        self.assertTrue(transition(runs, jobs))
        for missing in ([], runs[:1], runs[::-1]):
            self.assertFalse(transition(missing, jobs))
        for change in (dict(event="workflow_dispatch"), dict(head_branch="other"),
                       dict(workflow_id=8), dict(run_attempt=2)):
            for i in (0, 1):
                runs, jobs = history()
                runs[i].update(change)
                self.assertFalse(transition(runs, jobs))
        for change in (dict(status="queued"), dict(status="in_progress"),
                       dict(created_at="2026-01-10T22:17:00Z"),
                       dict(created_at="2026-01-12T21:17:00Z"),
                       *(dict(conclusion=c) for c in ("failure", "cancelled", "skipped", None))):
            runs, jobs = history()
            runs[1].update(change)
            self.assertFalse(transition(runs, jobs))
        runs, jobs = history()
        self.assertFalse(transition(runs, []))
        jobs[0]["steps"][0]["conclusion"] = "skipped"
        self.assertFalse(transition(runs, jobs))

    def test_unavailable_api(self):
        def offline(*args):
            raise OSError("offline")
        fake = SimpleNamespace(environ={"GITHUB_RUN_ID": "11", "DEFAULT_BRANCH": "main"})
        with patch.dict(gate, {"api": offline, "os": fake}), self.assertRaises(OSError):
            gate["main"]()

    def test_separation(self):
        self.assertNotIn("pull_request", template)
        self.assertEqual(template.count("secrets."), 1)
        self.assertEqual(template.count("github.run_attempt == '1'"), 3)
        for name in ("gate", "notify"):
            part = template.split("\n  " + name + ":", 1)[1].split("\n  notify:", 1)[0]
            self.assertIn("github.event_name == 'schedule'", part)
            self.assertIn("!cancelled()", part)
            self.assertIn("vars.WXPUSHER_DOCS_ALERTS == 'on'", part)
            self.assertNotIn("actions/checkout", part)


if __name__ == "__main__":
    unittest.main(verbosity=2)
