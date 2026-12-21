"""Exercise the local packer CLI; no services, installation or deployment."""
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tarfile
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
PACK = "scripts/staging-operations/pack.py"


class PackArtifact(unittest.TestCase):
    def setUp(self):
        scratch = tempfile.TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        self.workspace = Path(scratch.name)
        self.repo = self.workspace / "repo"
        self.repo.mkdir()
        for name in (PACK, "scripts/connected-browser-entry.mts"):
            target = self.repo / name
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(ROOT / name, target)
        for name in (".github/fixture", "docs/fixture", "packages/fixture", "infra/fixture",
                     "package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml"):
            self.write(name, "{}\n")
        self.write(".gitignore", "apps/web/dist/\n")
        self.write("apps/api/src/assistant-staging-main.ts",
                   'console.log(JSON.stringify({sourceSha256:"a".repeat(64),paidCalls:0}));\n')
        self.git("init", "-q")
        self.git("add", ".")
        self.git("-c", "user.name=Synthetic", "-c", "user.email=synthetic@example.test", "commit", "-qm", "Exact synthetic package")
        self.sha = self.git("rev-parse", "HEAD")
        self.dist = "apps/web/dist/"
        self.release = {"schema": "cashneuro-web-build/1", "revision": self.sha, "profile": "finance",
                        "mode": "connected", "apiOrigin": "https://test.cashneuro.ru"}
        self.index = ('<!doctype html><html lang="ru"><head>'
                      '<script type="module" crossorigin src="/assets/index-test.js"></script>'
                      '</head><body><div id="root"></div></body></html>')
        self.write(self.dist + "index.html", self.index)
        self.write(self.dist + "assets/index-test.js", 'console.log("Synthetic executable");\n')
        self.manifest()

    def git(self, *args):
        return subprocess.check_output(["git", *args], cwd=self.repo, text=True, stderr=subprocess.PIPE).strip()

    def write(self, name, value):
        path = self.repo / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(value, encoding="utf-8")
        return path

    def manifest(self, **overrides):
        return self.write(self.dist + "release.json", json.dumps({**self.release, **overrides}))

    def pack(self, sequence):
        artifact = self.workspace / f"package-{sequence}.tar.gz"
        run = subprocess.run([sys.executable, "-I", PACK, self.sha, str(artifact)],
                             cwd=self.repo, capture_output=True, text=True, timeout=25)
        self.assertEqual(self.git("status", "--porcelain"), "")
        return run, artifact

    def test_exact_package_preserves_both_matching_identities_and_the_executable(self):
        run, artifact = self.pack("exact")
        self.assertEqual(run.returncode, 0, run.stderr)
        with tarfile.open(artifact, "r:gz") as tar:
            self.assertEqual(json.load(tar.extractfile(".cashneuro-release.json")),
                             {"sha": self.sha, "runtimeSha256": "a" * 64})
            self.assertEqual(json.load(tar.extractfile(self.dist + "release.json")), self.release)
            self.assertIn(b"Synthetic executable", tar.extractfile(self.dist + "assets/index-test.js").read())

    def test_stale_wrong_profile_wrong_origin_or_missing_manifest_is_not_an_artifact(self):
        samples = ({"revision": "b" * 40}, {"profile": "control"}, {"apiOrigin": "http://127.0.0.1:56590"}, {"scope": "unknown"}, None)
        for i, sample in enumerate(samples):
            with self.subTest(sample=sample):
                path = self.manifest(**(sample or {}))
                if sample is None:
                    path.unlink()
                run, artifact = self.pack(i)
                self.assertNotEqual(run.returncode, 0)
                self.assertIn("STAGING_PACK_CONNECTED_FRONTEND_REQUIRED", run.stderr)
                self.assertFalse(artifact.exists())

    def test_manifest_cannot_stamp_a_missing_empty_or_unlinked_browser_entry(self):
        for index, content in enumerate((None, " \n", 'console.log("still present");')):
            with self.subTest(content=content):
                entry = self.repo / (self.dist + "assets/index-test.js")
                if content is None:
                    entry.unlink()
                else:
                    self.write(self.dist + "assets/index-test.js", content)
                if index == 2:
                    self.write(self.dist + "index.html", self.index.replace('<script', '<!-- <script').replace('</script>', '</script> -->'))
                run, artifact = self.pack(index)
                self.assertNotEqual(run.returncode, 0)
                self.assertIn("STAGING_PACK_BROWSER_ENTRY_INVALID", run.stderr)
                self.assertFalse(artifact.exists())


if __name__ == "__main__":
    unittest.main()
