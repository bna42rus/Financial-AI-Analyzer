"""Read-only dispatcher checks. No systemd, SSH, credentials, or model calls."""
import contextlib
import io
import json
import os
from pathlib import Path
import runpy
import tempfile
import unittest
from unittest.mock import patch

MODULE = runpy.run_path(str(Path(__file__).with_name("staging-ssh-preflight.py")))
NAMESPACE = MODULE["dispatch"].__globals__
SHA = "a" * 40


class StatusTests(unittest.TestCase):
    def dispatch(self, command, enabled=True):
        with patch.dict(os.environ, {"SSH_ORIGINAL_COMMAND": command}), contextlib.redirect_stdout(io.StringIO()) as output:
            result = MODULE["dispatch"](status_enabled=enabled)
        return result, output.getvalue()

    def test_denials_are_local(self):
        with patch.dict(NAMESPACE), patch.object(NAMESPACE["socket"], "socket") as socket:
            for command in ("", "bash", "preflight --live", "status\n", "readiness ../account", "deploy", "rollback",
                            "readiness standard_ledger --live", "readiness goal_history; bash"):
                self.assertEqual(self.dispatch(command), (1, "ACCESS_DENIED\n"))
            self.assertEqual(self.dispatch("status", enabled=False), (1, "ACCESS_DENIED\n"))
            socket.assert_not_called()

    def test_verified_json_rejects_other_realms_fields_and_values(self):
        report = {"version": "cashneuro-staging-status/1", "activeSha": SHA, "dataset": "standard_ledger",
                  "state": "ready", "code": None, "paidCalls": 0}
        command = "readiness standard_ledger"
        self.assertEqual(MODULE["validate_status"](json.dumps(report), command), report)
        for override in ({"dataset": "goal_history"}, {"activeSha": "HEAD"}, {"password": "discard"},
                         {"paidCalls": False}, {"code": "INTERNAL"}, {"state": "production"}):
            with self.subTest(override=override), self.assertRaises(ValueError):
                MODULE["validate_status"](json.dumps(report | override), command)
        with patch.dict(NAMESPACE, {"socket_request": lambda *args: json.dumps(report).encode()}):
            result, output = self.dispatch(command)
            self.assertEqual(result, 0)
            self.assertEqual(json.loads(output), report)

    def test_missing_dataset_never_checks_another_accounts_credentials(self):
        fake = {"dataSet": "standard_ledger"}
        with tempfile.TemporaryDirectory() as directory:
            account = Path(directory) / "account.json"
            with patch.dict(NAMESPACE, {"ACCOUNT": account, "active_sha": lambda: SHA, "verify_account": self.fail,
                                        "read_account": lambda path: fake if path == account else path.read_text()}):
                with patch.object(NAMESPACE["os"], "geteuid", return_value=0):
                    result = MODULE["status_report"]("readiness goal_history")
                    self.assertEqual(result["code"], "PREFLIGHT_ACCOUNT_NOT_CONFIGURED")
                    self.assertEqual(result["paidCalls"], 0)

    def test_release_change_is_not_reported_ready(self):
        releases = iter([SHA, "b" * 40])
        with patch.dict(NAMESPACE, {"active_sha": lambda: next(releases),
                                    "dataset_account": lambda dataset: {"dataSet": dataset},
                                    "verify_account": lambda account: None}):
            with patch.object(NAMESPACE["os"], "geteuid", return_value=0):
                result = MODULE["status_report"]("readiness credit_ledger")
                self.assertEqual(result["code"], "STAGING_ACTIVE_RELEASE_CHANGED")
                self.assertIsNone(result["activeSha"])

    def test_existing_preflight_protocol_is_preserved(self):
        data = f"ACTIVE_SHA {SHA}\nANALYZER_PREFLIGHT_OK\nPREFLIGHT_OK\n"
        with patch.dict(NAMESPACE, {"socket_request": lambda *args: data.encode()}):
            self.assertEqual(self.dispatch("preflight"), (0, data))


if __name__ == "__main__":
    unittest.main()
