"""Offline contract checks: no privileged operation or provider access."""
import os
import runpy
import stat
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch, Mock

M = runpy.run_path(str(Path(__file__).with_name("staging-operations") /
                       "prepare-weak-only-20261214.py"))
G = M["main"].__globals__


class TransitionTests(unittest.TestCase):
    def test_exact_candidate_and_both_first_ci_runs(self):
        controller = Mock()
        controller.load_approval.return_value = {"ci": M["CI"], "treeDigest": "a" * 64}
        controller.tree_digest.return_value = "a" * 64
        self.assertEqual(M["verify_candidate"](controller), M["RELEASES"] / M["CANDIDATE"])
        controller.load_approval.return_value = {"ci": {"analyzer-r11-offline.yml": 49363565772}, "treeDigest": "a" * 64}
        with self.assertRaisesRegex(RuntimeError, "EXACT_CI_APPROVAL_REQUIRED"):
            M["verify_candidate"](controller)
        controller.load_approval.return_value = {"ci": M["CI"], "treeDigest": "b" * 64}
        with self.assertRaisesRegex(RuntimeError, "CANDIDATE_DIGEST_CHANGED"):
            M["verify_candidate"](controller)

    def test_unexpected_release_fails_closed(self):
        with patch.dict(G, {"run": Mock(return_value=Mock(stdout="/srv/production/apps/api\n"))}):
            with self.assertRaisesRegex(RuntimeError, "UNEXPECTED_ACTIVE_RELEASE"):
                M["active"]()

    def test_no_paid_ssh_dispatch(self):
        with patch.dict(G, {"run": Mock(return_value=Mock(stdout='{"paidCalls":1}', returncode=0))}):
            with self.assertRaisesRegex(RuntimeError, "SSH_STATUS_INVALID"):
                M["dispatch"]("status")

    def test_bundle_ignores_dependencies_and_rejects_source_links(self):
        # The production builder insists on root ownership. Use a mocked
        # inventory/trust here; verify the exact symlink behavior separately.
        with tempfile.TemporaryDirectory() as work:
            root = Path(work)
            source, dst = root / "source", root / "bundle"
            (source / "scripts/node_modules").mkdir(parents=True)
            (source / "scripts/node_modules/dependency").write_text("not copied")
            (source / "scripts/main.py").write_text("reviewed")
            (source / "scripts/link").symlink_to("/etc/passwd")
            with patch.dict(G, {"trust": Mock(),
                                "inventory": Mock(side_effect=RuntimeError("BUNDLE_ENTRY_UNTRUSTED"))}):
                with self.assertRaisesRegex(RuntimeError, "BUNDLE_ENTRY_UNTRUSTED"):
                    M["build_bundle"](source, dst, ("scripts",))
            self.assertEqual((dst / "scripts/main.py").read_text(), "reviewed")
            self.assertFalse((dst / "scripts/node_modules").exists())
            self.assertTrue((dst / "scripts/link").is_symlink())

    def test_private_umask_does_not_make_live_bundle_untraversable(self):
        with tempfile.TemporaryDirectory() as work:
            root = Path(work)
            source, dst = root / "source", root / "bundle"
            (source / "apps/api/src").mkdir(parents=True)
            (source / "apps/api/src/main.ts").write_text("reviewed")
            prior = os.umask(0o077)
            try:
                with patch.dict(G, {"trust": Mock(), "inventory": Mock()}):
                    M["build_bundle"](source, dst, ("apps/api/src",))
            finally:
                os.umask(prior)
            for entry in (dst, dst / "apps", dst / "apps/api", dst / "apps/api/src"):
                self.assertEqual(stat.S_IMODE(entry.stat().st_mode), 0o755)
            self.assertEqual(stat.S_IMODE((dst / "apps/api/src/main.ts").stat().st_mode), 0o644)

    def test_preview_does_not_fetch_reconcile_or_deploy(self):
        mock = Mock()
        with patch.dict(G, {"load_controller": Mock(return_value=mock),
                            "active": Mock(return_value=M["BASE"]),
                            "fetch_candidate": Mock(side_effect=AssertionError("fetch")),
                            "install_bundles": Mock(side_effect=AssertionError("install"))}), \
             patch("os.geteuid", return_value=0), patch("os.umask"), \
             patch("sys.argv", ["prepare"]):
            M["main"]()
        mock.assert_not_called()


if __name__ == "__main__":
    unittest.main()
