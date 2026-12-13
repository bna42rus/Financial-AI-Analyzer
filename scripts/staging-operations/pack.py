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


def main():
    sha, output = sys.argv[1:]
    if not re.fullmatch(r"[a-f0-9]{40}", sha) or git("rev-parse", "HEAD").decode().strip() != sha:
        raise SystemExit("STAGING_PACK_WRONG_REVISION")
    if git("status", "--porcelain", "--untracked-files=no"):
        raise SystemExit("STAGING_PACK_TRACKED_FILES_CHANGED")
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
            dist = ROOT / "apps/web/dist"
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
