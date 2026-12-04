"""Save source checkpoints and verification results without copying API keys."""
import argparse
import hashlib
import json
import os
import subprocess
import sys
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from contextlib import contextmanager
from tempfile import NamedTemporaryFile

ROOT = Path(__file__).resolve().parent.parent
DESTINATION = ROOT / "verification"
REPORT = DESTINATION / "report.json"


@contextmanager
def report_lock():
    DESTINATION.mkdir(exist_ok=True)
    with (DESTINATION / "report.lock").open("a+b") as lock:
        lock.write(b"0")
        lock.flush()
        lock.seek(0)
        if os.name == "nt":
            import msvcrt
            msvcrt.locking(lock.fileno(), msvcrt.LK_LOCK, 1)
        else:
            import fcntl
            fcntl.flock(lock, fcntl.LOCK_EX)
        try:
            yield
        finally:
            lock.seek(0)
            if os.name == "nt":
                msvcrt.locking(lock.fileno(), msvcrt.LK_UNLCK, 1)
            else:
                fcntl.flock(lock, fcntl.LOCK_UN)


def record(name, status, details):
    with report_lock():
        report = json.loads(REPORT.read_text(encoding="utf-8")) if REPORT.exists() else {"steps": []}
        report["steps"].append({"time_utc": datetime.now(timezone.utc).isoformat(), "step": name, "status": status, "details": details})
        report["limits"] = ["Automated checks cannot prove the absence of every bug.", "Physical microphone capture and audible speaker output require a check on the user's device."]
        with NamedTemporaryFile(mode="w", encoding="utf-8", dir=DESTINATION, suffix=".tmp", delete=False) as saved:
            saved.write(json.dumps(report, indent=2) + "\n")
            temporary = saved.name
        try:
            os.replace(temporary, REPORT)
        except PermissionError:
            # Some Windows workspace ACLs permit writes but deny replacement.
            # The report lock still serializes these writes across processes.
            REPORT.write_text(Path(temporary).read_text(encoding="utf-8"), encoding="utf-8")
            Path(temporary).unlink(missing_ok=True)


def checkpoint(label):
    if not label.replace("-", "").replace("_", "").isalnum():
        raise ValueError("Use letters, digits, underscores, or hyphens for a checkpoint name.")
    destination = DESTINATION / "checkpoints"
    destination.mkdir(parents=True, exist_ok=True)
    listing = subprocess.check_output(["git", "ls-files", "-c", "-o", "--exclude-standard"], cwd=ROOT, text=True, encoding="utf-8")
    manifest = {}
    archive = destination / f"{label}.zip"
    with zipfile.ZipFile(archive, "w", compression=zipfile.ZIP_DEFLATED) as saved:
        for name in sorted(set(listing.splitlines())):
            path = Path(name)
            if any(part in {".git", ".vscode", "verification", ".runtime", "node_modules", "venv", "__pycache__", "test-results"} for part in path.parts):
                continue
            if path.name.startswith(".env") and path.name != ".env.example":
                continue
            source = ROOT / path
            if source.is_file():
                data = source.read_bytes()
                manifest[path.as_posix()] = hashlib.sha256(data).hexdigest()
                saved.writestr(path.as_posix(), data)
        saved.writestr("checkpoint-manifest.json", json.dumps(manifest, indent=2))
    record(label, "saved", {"archive": archive.relative_to(ROOT).as_posix(), "files": len(manifest), "sha256": hashlib.sha256(archive.read_bytes()).hexdigest(), "secrets_excluded": True})
    print(f"Saved {label}: {len(manifest)} files; API keys excluded")


def checks():
    commands = [
        ("python_dependencies", [str(ROOT / "backend/venv/Scripts/python.exe"), "-m", "pip", "check"], ROOT),
        ("backend_tests", [str(ROOT / "backend/venv/Scripts/python.exe"), "-X", "utf8", "-m", "unittest", "discover", "-s", "tests", "-v"], ROOT / "backend"),
        ("frontend_tests", ["node", "--test", *[str(path.relative_to(ROOT / "frontend")) for path in sorted((ROOT / "frontend/tests").glob("*.test.js"))]], ROOT / "frontend"),
        ("frontend_lint", ["node", "node_modules/eslint/bin/eslint.js", "."], ROOT / "frontend"),
        ("frontend_build", ["node", "node_modules/vite/bin/vite.js", "build", "--configLoader", "runner"], ROOT / "frontend"),
        ("diff_whitespace", ["git", "diff", "--check"], ROOT),
    ]
    failed = False
    logs = DESTINATION / "logs"
    logs.mkdir(parents=True, exist_ok=True)
    for name, command, directory in commands:
        result = subprocess.run(command, cwd=directory, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=180)
        log = logs / f"{name}.log"
        log.write_text(result.stdout + result.stderr, encoding="utf-8")
        status = "passed" if result.returncode == 0 else "failed"
        record(name, status, {"exit_code": result.returncode, "log": log.relative_to(ROOT).as_posix()})
        print(f"{name}: {status}")
        if result.returncode:
            print(result.stdout + result.stderr)
            failed = True
    if failed:
        sys.exit(1)


def browser_check():
    result = subprocess.run(["node", "scripts/check-ui.mjs"], cwd=ROOT / "frontend", capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=120)
    logs = DESTINATION / "logs"
    logs.mkdir(parents=True, exist_ok=True)
    (logs / "browser.log").write_text(result.stdout + result.stderr, encoding="utf-8")
    record("browser_checks", "passed" if result.returncode == 0 else "failed", {"log": "verification/logs/browser.log", "uses_synthetic_microphone": True})
    print(result.stdout + result.stderr)
    if result.returncode:
        sys.exit(result.returncode)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--checkpoint")
    parser.add_argument("--checks", action="store_true")
    parser.add_argument("--browser", action="store_true")
    parser.add_argument("--record", nargs=3, metavar=("STEP", "STATUS", "DETAILS"))
    arguments = parser.parse_args()
    if arguments.checkpoint:
        checkpoint(arguments.checkpoint)
    if arguments.checks:
        checks()
    if arguments.browser:
        browser_check()
    if arguments.record:
        record(*arguments.record)
