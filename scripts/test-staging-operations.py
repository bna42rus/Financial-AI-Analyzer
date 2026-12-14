"""Contract checks for the fixed activation and SSH boundaries."""
import io
import json
import os
from pathlib import Path
import runpy
import subprocess
import sys
import tarfile
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).with_name("staging-operations")
R = runpy.run_path(str(ROOT / "release.py"))
G = runpy.run_path(str(ROOT / "github-release.py"))
S = runpy.run_path(str(ROOT / "ssh.py"))
O = runpy.run_path(str(ROOT / "offline.py"))
P = runpy.run_path(str(ROOT / "paid.py"))
SHA = "a" * 40
OTHER = "b" * 40
RUN = "22222222-2222-4222-8222-222222222222"


def archive(name, contents=b"sample", kind=tarfile.REGTYPE):
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode="w:gz") as stream:
        member = tarfile.TarInfo(name)
        member.type = kind
        if kind == tarfile.REGTYPE:
            member.size = len(contents)
            stream.addfile(member, io.BytesIO(contents))
        else:
            member.linkname = "/etc/passwd"
            stream.addfile(member)
    buffer.seek(0)
    return buffer


class StagingOperationsTests(unittest.TestCase):
    def test_ssh_parser_accepts_only_fixed_operations_and_ids(self):
        for command in ("release status", "release sources", "deploy " + SHA, "rollback " + SHA,
                        "release job deploy-" + SHA, "offline start " + SHA, "offline status " + SHA,
                        "paid start " + RUN, "paid pause " + RUN):
            self.assertTrue(S["permitted"](command))
        for command in ("", "bash", "preflight --live", "paid start " + SHA, "deploy HEAD", "rollback ../x",
                        "deploy " + SHA + "; id", "offline start " + SHA + "\n", "release job ../status"):
            self.assertFalse(S["permitted"](command))

    def test_metered_owner_policy_preserves_period_without_ssh_privilege(self):
        for version, limit, extra in (
            ("cashneuro-staging-monthly/1", "100", {}),
            ("cashneuro-staging-monthly/2", "150", {"restartedAt": "2026-12-01T10:00:00.000Z"}),
        ):
            original = {"realm": "staging/finance", "sourceSha256": "a" * 64,
                        "cost": {"projectId": "staging/finance"}, "apiKey": "synthetic",
                        "monthly": {"version": version, "limitRub": limit,
                                    "activatedAt": "2026-11-01T00:00:00.000Z", **extra}}
            converted = R["metered_settings"](original)
            self.assertEqual(converted["monthly"], {**original["monthly"],
                "version": "cashneuro-staging-monthly/3", "limitRub": None, "ledgerReferenceRub": limit})
            self.assertEqual({k:v for k,v in original.items() if k != "monthly"},
                             {k:v for k,v in converted.items() if k != "monthly"})
            self.assertEqual(original["monthly"]["limitRub"], limit)
            self.assertEqual(R["metered_settings"](converted), converted)
            for invalid in ({**original, "realm": "production/finance"},
                            {**original, "cost": {"projectId": "staging/acceptance/" + RUN}},
                            {**original, "monthly": {**original["monthly"], "limitRub": "999"}}):
                with self.assertRaises(R["Blocked"]):
                    R["metered_settings"](invalid)
        self.assertFalse(S["permitted"]("deploy-metered " + SHA))

    def test_root_unpack_is_data_only_with_no_links_or_traversal(self):
        with tempfile.TemporaryDirectory() as work:
            output = Path(work)
            R["extract_source"](archive("apps/api/src/main.ts"), output)
            self.assertEqual((output / "apps/api/src/main.ts").read_bytes(), b"sample")
            for name, kind in (("../outside", tarfile.REGTYPE), ("/etc/passwd", tarfile.REGTYPE),
                               ("apps/api/copy", tarfile.SYMTYPE), ("apps/api/file", tarfile.LNKTYPE),
                               ("apps/api/node_modules/bin", tarfile.REGTYPE), ("etc/passwd", tarfile.REGTYPE)):
                with self.subTest(name=name), self.assertRaises(R["Blocked"]):
                    R["extract_source"](archive(name, kind=kind), output)

    def test_full_tree_identity_changes_on_file_and_rejects_external_links(self):
        with tempfile.TemporaryDirectory() as work:
            directory = Path(work)
            source = directory / "file"
            source.write_bytes(b"a")
            source.chmod(0o644)
            digest = R["tree_digest"](directory, os.getuid())
            source.write_bytes(b"b")
            self.assertNotEqual(digest, R["tree_digest"](directory, os.getuid()))
            (directory / "external").symlink_to("/etc/passwd")
            with self.assertRaisesRegex(R["Blocked"], "ARTIFACT_LINK_DENIED"):
                R["tree_digest"](directory, os.getuid())

    def test_caddy_adaptation_allows_only_exact_generated_hide_filename(self):
        original = Path("/etc/caddy/Caddyfile")
        draft = Path("/etc/caddy/.cashneuro-candidate-example")
        baseline = {"apps": {"http": {"routes": [
            {"handle": [{"handler": "file_server", "hide": [str(original), "/private"],
                         "root": "/production"}]},
            {"handle": [{"handler": "file_server", "hide": [str(original)],
                         "root": "/staging"}]},
            {"handle": [{"handler": "reverse_proxy", "upstreams": [{"dial": "localhost:3000"}]}]},
        ]}}}
        compare = R["equivalent_caddy_adaptation"]
        def candidate():
            value = json.loads(json.dumps(baseline))
            for route in value["apps"]["http"]["routes"][:2]:
                route["handle"][0]["hide"][0] = str(draft)
            return value
        self.assertTrue(compare(baseline, candidate(), original, draft))
        self.assertTrue(compare(baseline, baseline, original, draft))
        for change in (
            lambda v: v[0]["handle"][0]["hide"].pop(),
            lambda v: v[0]["handle"][0]["hide"].append("/other"),
            lambda v: v[0]["handle"][0]["hide"].reverse(),
            lambda v: v[0]["handle"][0]["hide"].__setitem__(0, "/etc/caddy/unknown"),
            lambda v: v[0]["handle"][0]["hide"].__setitem__(1, str(draft)),
            lambda v: v[0]["handle"][0].__setitem__("root", "/different-production"),
            lambda v: v[2]["handle"][0]["upstreams"][0].__setitem__("dial", "localhost:4000"),
            lambda v: v.reverse(),
        ):
            value = candidate()
            change(value["apps"]["http"]["routes"])
            self.assertFalse(compare(baseline, value, original, draft))
        self.assertFalse(compare({"handler":"other","hide":[str(original)]},
                                 {"handler":"other","hide":[str(draft)]}, original, draft))
        self.assertFalse(compare({"other":str(original)}, {"other":str(draft)}, original, draft))

    def test_privileged_hook_is_pinned_before_promotion_or_restoration(self):
        old = R["RELEASES"] / SHA
        new = R["RELEASES"] / OTHER
        config = ("[Service]\nWorkingDirectory=" + str(old / "apps/api") +
                  "\nExecStart=\nExecStart=/usr/bin/env CREDENTIALS_DIRECTORY=/run/cashneuro-assistant-finance "
                  "ASSISTANT_ENABLED=1 AI_ENABLED=0 /usr/bin/node --import tsx src/main.ts\n"
                  "ExecStartPre=+/usr/bin/python3 " + str(old / "scripts/install-assistant-staging.py") +
                  " --copy-credentials\n").encode()
        for target in (old, new):
            result = R["normalized_backend"](config, old, target)
            self.assertIn(str(target / "apps/api").encode(), result)
            self.assertIn(str(R["PREFLIGHT"] / "scripts/install-assistant-staging.py").encode(), result)
            self.assertNotIn(str(old / "scripts").encode(), result)
        with self.assertRaisesRegex(R["Blocked"], "DROPIN_UNSUPPORTED"):
            R["normalized_backend"](config.replace(b"/usr/bin/python3", b"/bin/sh"), old, new)

    def test_sandbox_reads_empty_systemd_properties_and_fails_closed(self):
        names = ("WorkingDirectory", "NoNewPrivileges", "DynamicUser", "ProtectSystem",
                 "ExecCondition", "ExecStartPre", "ExecStart", "ExecStartPost", "ExecStop", "ExecStopPost",
                 "ExecReload", "ExecStartEx", "DropInPaths")
        values = dict.fromkeys(names, "")
        values.update(NoNewPrivileges="yes", DynamicUser="yes", ProtectSystem="strict")

        def systemctl(*args):
            self.assertIn("--all", args)
            return "".join(f"{key}={value}\n" for key, value in values.items()).encode()

        with patch.dict(R["show_systemd"].__globals__, {"run": systemctl}):
            self.assertEqual(R["show_systemd"]()["ExecStartPost"], "")
            values["ProtectSystem"] = "full"
            with self.assertRaisesRegex(R["Blocked"], "PROTECT_SYSTEM_REQUIRED"):
                R["show_systemd"]()
            del values["ExecStartEx"]
            with self.assertRaisesRegex(R["Blocked"], "SERVICE_PROPERTIES_REQUIRED"):
                R["show_systemd"]()

    def test_systemd_259_missing_hooks_require_typed_empty_dbus_arrays(self):
        hooks = ("ExecCondition", "ExecStartPost", "ExecStop", "ExecStopPost", "ExecReload")
        values = {"WorkingDirectory": "/staging", "NoNewPrivileges": "yes", "DynamicUser": "yes",
                  "ProtectSystem": "strict", "ExecStartPre": "pre", "ExecStart": "start",
                  "ExecStartEx": "start-ex", "DropInPaths": "/dropin"}
        observed = []
        reply = b"a(sasbttttuii) 0\n"

        def execute(*args):
            if args[0] == "/usr/bin/systemctl":
                return "".join(f"{key}={value}\n" for key, value in values.items()).encode()
            self.assertEqual(args[:-1], ("/usr/bin/busctl", "--system", "--no-pager", "get-property",
                "org.freedesktop.systemd1",
                "/org/freedesktop/systemd1/unit/cashneuro_2dstaging_2dapi_40finance_2eservice",
                "org.freedesktop.systemd1.Service"))
            observed.append(args[-1])
            return reply

        with patch.dict(R["show_systemd"].__globals__, {"run": execute}):
            result = R["show_systemd"]()
            self.assertEqual(tuple(observed), hooks)
            self.assertTrue(all(result[hook] == "" for hook in hooks))
            for invalid in (b"", b"s \"\"", b"a(sasbttttuii) 1 malicious"):
                reply = invalid
                with self.assertRaisesRegex(R["Blocked"], "SERVICE_HOOK_DENIED"):
                    R["show_systemd"]()
            reply = b"a(sasbttttuii) 0\n"
            values["ExecStop"] = "unexpected command"
            with self.assertRaisesRegex(R["Blocked"], "SERVICE_HOOK_DENIED"):
                R["show_systemd"]()
            del values["ExecStop"]
            del values["ExecStartEx"]
            with self.assertRaisesRegex(R["Blocked"], "SERVICE_PROPERTIES_REQUIRED"):
                R["show_systemd"]()

        def denied(*args):
            if args[0] == "/usr/bin/busctl":
                raise R["Blocked"]("STAGING_PROMOTION_COMMAND_FAILED")
            return "".join(f"{key}={value}\n" for key, value in values.items()).encode()

        values["ExecStartEx"] = "start-ex"
        with patch.dict(R["show_systemd"].__globals__, {"run": denied}):
            with self.assertRaisesRegex(R["Blocked"], "COMMAND_FAILED"):
                R["show_systemd"]()

    def test_migrations_and_lockfile_cannot_ride_a_compatible_switch(self):
        with tempfile.TemporaryDirectory() as work:
            old, new = (Path(work) / name for name in ("old", "new"))
            for root in (old, new):
                (root / R["MIGRATIONS"]).mkdir(parents=True)
                (root / R["MIGRATIONS"] / "one.sql").write_text("-- frozen")
                (root / "pnpm-lock.yaml").write_text("identical")
            R["compatible"](old, new)
            (new / R["MIGRATIONS"] / "one.sql").write_text("-- changed")
            with self.assertRaisesRegex(R["Blocked"], "MIGRATION_OR_INFRA"):
                R["compatible"](old, new)

    def test_github_expected_branch_and_first_successful_attempt(self):
        data = {"head_sha":SHA, "head_branch":G["BRANCH"], "head_repository":{"full_name":G["REPO"]},
                "event":"push", "status":"completed", "conclusion":"success", "id":101, "run_attempt":1}
        def fetch(endpoint, unused):
            if endpoint.startswith("actions/workflows/"):
                workflow = endpoint.split("/")[2]
                return {"workflow_runs":[{**data,"path":".github/workflows/"+workflow}]}
            if endpoint.startswith("contents/"):
                return {"encoding":"base64","content":"eA=="}
            return {"status":"ahead","merge_base_commit":{"sha":SHA}}
        import hashlib
        proof = {name:hashlib.sha256(b"x").hexdigest() for name in (*G["WORKFLOWS"],"pack.py")}
        with patch.dict(G["prove_workflows"].__globals__, {"metadata":fetch}):
            self.assertEqual(set(G["prove_workflows"](SHA,"unused",proof)), set(G["WORKFLOWS"]))
            data["run_attempt"] = 2
            with self.assertRaisesRegex(ValueError, "GITHUB_REQUIRED_CI_UNVERIFIED"):
                G["prove_workflows"](SHA,"unused",proof)

    def test_interrupted_switch_restores_snapshot_and_checks_old_release(self):
        with tempfile.TemporaryDirectory() as work:
            root = Path(work)
            transaction = root / "release-example"
            transaction.mkdir()
            old = {"api": b"api", "assistant": b"settings", "caddy": b"caddy"}
            next_config = {key: value + b"-new" for key, value in old.items()}
            for name in old:
                (transaction / (name + ".old")).write_bytes(old[name])
                (transaction / (name + ".new")).write_bytes(next_config[name])
            (transaction / "api.original").write_bytes(b"old legacy hook")
            (transaction / "seals.json").write_text("{}")
            state = {"id": transaction.name, "sha": OTHER, "previous": SHA, "phase": "switching"}
            steps = []
            observed = {**old, "api": b"old legacy hook", "caddy": next_config["caddy"]}
            with patch.dict(R["restore"].__globals__, {
                "STATE": root, "directory_chain": lambda path: None, "private_file": lambda p, limit: p.read_bytes(),
                "current_bytes": lambda: observed, "apply_config": lambda values: steps.append(("restore", values)),
                "apply_seals": lambda values, restore: steps.append(("seals", restore)),
                "run": lambda *args: steps.append(("systemd", args[-1])),
                "prove_effective_backend": lambda path: steps.append(("sandbox", path.name)),
                "restart_backend": lambda: steps.append(("restart", None)),
                "wait_release": lambda helper, sha: steps.append(("health", sha)),
                "save": lambda path, value: steps.append(("phase", value["phase"])),
            }):
                R["restore"](state, object())
                self.assertEqual(steps, [("seals", True), ("restore", old), ("systemd", "daemon-reload"), ("sandbox", SHA),
                                         ("restart", None), ("systemd", "caddy"), ("health", SHA),
                                         ("phase", "restored")])
                observed["assistant"] = b"external edit"
                with self.assertRaisesRegex(R["Blocked"], "STAGING_PROMOTION_EXTERNAL_CHANGE"):
                    R["restore"](state, object())

    def test_offline_resume_skips_completed_groups_and_verifies_combined_report(self):
        with tempfile.TemporaryDirectory() as work:
            root = Path(work)
            pg = root / "pg"
            pg.mkdir()
            (pg / "initdb").touch()
            release = root / SHA
            loader = release / "apps/api/node_modules/tsx"
            loader.mkdir(parents=True)
            state = root / "state"
            state.mkdir()
            completed = []
            def execute(args, cwd, timeout, *, output=None, stderr=None):
                self.assertIsNotNone(stderr)
                stderr.write(b"Node warning on stderr\n")
                if "--batches" in args:
                    output.write(b'["first","second"]')
                else:
                    output.write(json.dumps({"status":"PASS","commit":SHA,"planned":2,"paidCalls":0,"counts":{"PASS":2}}).encode())
            def batch(source, directory, pending, update):
                for pattern, log in pending:
                    completed.append(pattern)
                    if pattern == "second" and completed.count("second") == 1:
                        raise RuntimeError("interrupted")
                    log.write_text("test " + pattern)
                    update()
            with patch.dict(O["run_tests"].__globals__, {"PG":pg,"run":execute,"run_pending":batch}):
                with self.assertRaisesRegex(RuntimeError, "interrupted"):
                    O["run_tests"](release,state,lambda done,total: None)
                self.assertEqual(O["run_tests"](release,state,lambda done,total: None)["checks"],2)
            self.assertEqual(completed,["first","second","second"])

    def test_pending_batches_get_distinct_disposable_clusters_and_publish_after_shutdown(self):
        with tempfile.TemporaryDirectory() as work:
            root = Path(work)
            state = root / "state"
            state.mkdir()
            paths, order, urls = [], [], []
            pending = [("one", state / "1.log"), ("two", state / "2.log")]
            def execute(args, cwd, timeout, *, output=None, env=None):
                if args[0].endswith("/initdb"):
                    data = Path(args[args.index("-D") + 1])
                    self.assertFalse(data.exists())
                    paths.append(data)
                    order.append("init")
                elif args[0].endswith("/pg_ctl"):
                    if args[-1] == "start":
                        order.append("start")
                    else:
                        order.append("stop")
                        self.assertFalse(pending[len(urls)-1][1].exists())
                else:
                    order.append("test")
                    urls.append(env["SECURITY_TEST_DATABASE_URL"])
                    output.write("PASS")
            with patch.dict(O["run_batch"].__globals__, {"run": execute}):
                O["run_pending"](root, state, pending, lambda: order.append("checkpoint"))
            self.assertEqual(order, ["init", "start", "test", "stop", "checkpoint"] * 2)
            self.assertEqual(len(set(paths)), 2)
            self.assertEqual(len(set(urls)), 2)
            self.assertTrue(all(not path.parent.exists() for path in paths))
            self.assertTrue(all(log.is_file() for _, log in pending))

    def test_failed_batch_never_publishes_checkpoint_and_stops_cluster(self):
        with tempfile.TemporaryDirectory() as work:
            root = Path(work)
            completed = root / "1.log"
            calls = []
            def execute(args, cwd, timeout, *, output=None, env=None):
                calls.append(args[-1])
                if args[0] == "/usr/bin/node":
                    raise subprocess.CalledProcessError(1, args)
            with patch.dict(O["run_batch"].__globals__, {"run": execute}):
                with self.assertRaises(subprocess.CalledProcessError):
                    O["run_pending"](root, root, [("one", completed)], lambda: self.fail("unexpected checkpoint"))
            self.assertEqual(calls[-1], "stop")
            self.assertFalse(completed.exists())
            self.assertTrue(completed.with_suffix(".partial").is_file())

    def test_promotion_lock_contention_has_explicit_code(self):
        with tempfile.TemporaryDirectory() as work:
            root = Path(work)
            lock_path = root / "lock"
            # @contextmanager wraps the generator in contextlib; patch the actual module globals.
            with patch.dict(R["lock"].__wrapped__.__globals__, {"STATE": root, "INSTALL_LOCK": lock_path,
                    "directory_chain": lambda path: None,
                    "trusted": lambda path, private=False: path.lstat()}):
                with R["lock"]():
                    with self.assertRaisesRegex(R["Blocked"], "STAGING_PROMOTION_LOCK_BUSY"):
                        with R["lock"]():
                            self.fail("second lock acquired")
                with R["lock"]():
                    self.assertTrue(lock_path.is_file())

    def test_offline_json_keeps_real_subprocess_stderr_out_of_stdout(self):
        with tempfile.TemporaryDirectory() as work:
            root = Path(work)
            data, errors = root / "data.json", root / "stderr.log"
            command = [sys.executable, "-c",
                       'import sys; print("warning", file=sys.stderr); print("[1, 2]")']
            self.assertEqual(O["run_json"](command, root, 5, data, errors), [1, 2])
            self.assertEqual(errors.read_text(), "warning\n")
            self.assertEqual(json.loads(data.read_bytes()), [1, 2])
            with self.assertRaises(ValueError):
                O["run_json"]([sys.executable, "-c", 'print("not json")'], root, 5, data, errors)
            with self.assertRaises(subprocess.CalledProcessError):
                O["run_json"]([sys.executable, "-c", 'import sys; sys.exit(1)'], root, 5, data, errors)

    def test_offline_distinguishes_selector_batch_and_evidence_failures(self):
        with tempfile.TemporaryDirectory() as work:
            root = Path(work)
            pg, source, state = root / "pg", root / SHA, root / "state"
            pg.mkdir()
            (pg / "initdb").touch()
            (source / "apps/api/node_modules/tsx").mkdir(parents=True)
            state.mkdir()
            stage = "selector"

            def json_runner(*args):
                if "--batches" in args[0]:
                    if stage == "selector":
                        raise ValueError("invalid JSON")
                    return ["one"]
                if stage == "evidence":
                    return {"status": "PASS", "commit": SHA, "paidCalls": False,
                            "planned": 1, "counts": {"PASS": 1}}
                raise AssertionError("unexpected evidence execution")

            def batch(source, state, pending, update):
                if stage == "batch":
                    raise subprocess.CalledProcessError(1, ["test"])
                for _, log in pending:
                    log.write_text("test result")
                    update()

            with patch.dict(O["run_tests"].__globals__, {"PG": pg, "run_json": json_runner, "run_pending": batch}):
                for stage, code in (("selector", "SELECTOR"), ("batch", "BATCH"), ("evidence", "EVIDENCE")):
                    with self.subTest(stage=stage):
                        result = O["run_tests"](source, state, lambda *_: None)
                        self.assertEqual(result, {"phase": "blocked", "code": "STAGING_OFFLINE_" + code + "_FAILED"})

    def test_paid_bridge_requires_exact_registered_request_and_blocks_other_hosts_and_routes(self):
        hits = []
        class Connection:
            def __init__(self, host, port, timeout):
                hits.append((host, port))
            def request(self, method, path, *, body, headers):
                hits.append((method, path, headers["X-CashNeuro-Acceptance-Run"], headers["Cookie"]))
            def getresponse(self):
                return self
            def read(self, length):
                return b'{}'
            def getheaders(self):
                return []
            def close(self):
                pass
            status = 200
        account = {"email":"synthetic@example.test","password":"dummy"}
        request = {"op":"http","method":"POST","path":"/finance/analyzer-task","body":{"id":RUN},"cookie":"ignored"}
        with tempfile.TemporaryDirectory() as work, patch.dict(P["bridge_http"].__globals__, {"PERMITS":Path(work)}):
            with patch.object(P["http"].client, "HTTPConnection", Connection):
                for bad, ids in (({**request,"path":"/finance/commit"},{RUN}),
                                 ({**request,"path":"https://example.test/finance/analyzer-task"},{RUN}),
                                 (request, set())):
                    with self.assertRaises(P["controller"].Blocked):
                        P["bridge_http"](bad,RUN,ids,account,{},lambda value: None)
                self.assertEqual(hits, [])
                result = P["bridge_http"](request,RUN,{RUN},account,{"session":"session=pinned"},lambda value:hits.append(value))
                (Path(work) / ("paused-" + RUN)).touch()
                with self.assertRaisesRegex(P["controller"].Blocked, "REQUEST_NOT_APPROVED"):
                    P["bridge_http"](request,RUN,{RUN},account,{},lambda value: None)
                self.assertEqual(result["cookies"], [])
                self.assertEqual(hits,[RUN,("127.0.0.1",3000),("POST","/finance/analyzer-task",RUN,"session=pinned")])


if __name__ == "__main__":
    unittest.main()
