"""Pack the exact checked-out Finance Staging revision, excluding dependencies."""
import io
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys
import tarfile
import tempfile

ROOT = Path(__file__).resolve().parents[2]
PATHS = (".github", "apps", "docs", "packages", "infra", "scripts", "package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml")


def git(*args):
    return subprocess.check_output(["git", "--no-replace-objects", *args], cwd=ROOT)


def require_connected_frontend(sha):
    """The archive identity must describe the Finance build actually packed."""
    dist = ROOT / "apps/web/dist"
    manifest = dist / "release.json"
    try:
        if dist.is_symlink() or not dist.is_dir() or manifest.is_symlink() or not manifest.is_file():
            raise ValueError()
        if manifest.stat().st_size > 8192:
            raise ValueError()
        frontend = json.loads(manifest.read_text(encoding="utf-8"))
    except (OSError, UnicodeError, ValueError):
        raise SystemExit("STAGING_PACK_CONNECTED_FRONTEND_REQUIRED") from None
    if frontend != {"schema": "cashneuro-web-build/1", "revision": sha, "profile": "finance",
                    "mode": "connected", "apiOrigin": "https://test.cashneuro.ru"}:
        raise SystemExit("STAGING_PACK_CONNECTED_FRONTEND_REQUIRED")
    try:
        checked = subprocess.run(
            ["node", "--experimental-transform-types", "--input-type=module", "-e",
             "import {assertConnectedBrowserEntry} from './scripts/connected-browser-entry.mts';"
             " await assertConnectedBrowserEntry(process.argv[1]);", str(dist)],
            cwd=ROOT, timeout=15, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except (OSError, subprocess.SubprocessError):
        raise SystemExit("STAGING_PACK_BROWSER_ENTRY_INVALID") from None
    if checked.returncode:
        raise SystemExit("STAGING_PACK_BROWSER_ENTRY_INVALID")
    return dist


def main():
    sha, output = sys.argv[1:]
    if not re.fullmatch(r"[a-f0-9]{40}", sha) or git("rev-parse", "HEAD").decode().strip() != sha:
        raise SystemExit("STAGING_PACK_WRONG_REVISION")
    if git("status", "--porcelain", "--untracked-files=no"):
        raise SystemExit("STAGING_PACK_TRACKED_FILES_CHANGED")
    dist = require_connected_frontend(sha)
    runtime = json.loads(subprocess.check_output(
        ["node", "--experimental-transform-types", "apps/api/src/assistant-staging-main.ts", "--prepare"], cwd=ROOT))
    if not re.fullmatch(r"[a-f0-9]{64}", runtime["sourceSha256"]) or runtime.get("paidCalls") != 0:
        raise SystemExit("STAGING_PACK_RUNTIME_INVALID")
    with tempfile.TemporaryDirectory() as work:
        source_tar = Path(work) / "source.tar"
        with source_tar.open("wb") as stream:
            subprocess.run(["git", "--no-replace-objects", "archive", sha, *PATHS],
                           cwd=ROOT, stdout=stream, check=True)
        with tarfile.open(source_tar) as source, tarfile.open(output, "x:gz") as artifact:
            for entry in source:
                if not (entry.isfile() or entry.isdir()):
                    raise SystemExit("STAGING_PACK_PATH_TYPE_DENIED")
                artifact.addfile(entry, source.extractfile(entry) if entry.isfile() else None)
            for path in sorted(dist.rglob("*")):
                if path.is_symlink() or not (path.is_dir() or path.is_file()):
                    raise SystemExit("STAGING_PACK_ASSET_TYPE_DENIED")
                artifact.add(path, path.relative_to(ROOT).as_posix(), recursive=False)
            proof = json.dumps({"sha": sha, "runtimeSha256": runtime["sourceSha256"]}).encode()
            entry = tarfile.TarInfo(".cashneuro-release.json")
            entry.size = len(proof)
            artifact.addfile(entry, io.BytesIO(proof))


if __name__ == "__main__":
    main()
