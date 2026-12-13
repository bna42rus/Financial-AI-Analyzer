"""Run the pinned staging preflight and optionally verify SSH restrictions."""
import argparse
import base64
import binascii
from contextlib import contextmanager
import ipaddress
import json
import os
from pathlib import Path
import re
import runpy
import select
import shlex
import signal
import socket
import stat
import subprocess
import sys
import tempfile


def tailnet_address(value):
    address = ipaddress.IPv4Address(value)
    if address not in ipaddress.IPv4Network("100.64.0.0/10"):
        raise ValueError("Expected a Tailscale IPv4 address")
    return str(address)


def proxy_connect(address):
    target = (tailnet_address(address) + ":22").encode()
    with socket.create_connection(("proxy", 8088), timeout=12) as connection:
        connection.sendall(b"CONNECT " + target + b" HTTP/1.1\r\nHost: " + target + b"\r\n\r\n")
        header = bytearray()
        while not header.endswith(b"\r\n\r\n"):
            byte = connection.recv(1)
            if not byte or len(header) >= 16384:
                raise ValueError("Invalid HTTP CONNECT response")
            header += byte
        status = header.split(b"\r\n", 1)[0].split()
        if len(status) < 2 or status[1] != b"200":
            code = status[1].decode("ascii", "replace") if len(status) >= 2 else "unknown"
            raise ValueError("HTTP CONNECT rejected: " + code)
        connection.settimeout(None)
        inputs = [0, connection]
        while True:
            readable, _, _ = select.select(inputs, [], [])
            if connection in readable:
                data = connection.recv(65536)
                if not data:
                    return
                sys.stdout.buffer.write(data)
                sys.stdout.buffer.flush()
            if 0 in readable:
                data = os.read(0, 65536)
                if data:
                    connection.sendall(data)
                else:
                    inputs.remove(0)
                    connection.shutdown(socket.SHUT_WR)


def validate_file(path, private=False):
    path = Path(path).resolve(strict=True)
    metadata = path.stat()
    if not stat.S_ISREG(metadata.st_mode) or metadata.st_uid != os.getuid() or (
        metadata.st_mode & (0o077 if private else 0o022)
    ):
        raise ValueError("Unexpected SSH credential file owner or permissions")
    return str(path)


def audit(ssh, target):
    probes = (
        ("bash", ["-T", target, "bash"], "ACCESS_DENIED", 1),
        ("live selector", ["-T", target, "preflight --live"], "ACCESS_DENIED", 1),
        ("interactive PTY", ["-tt", target], "PTY allocation request failed", 255),
        ("direct forwarding", ["-T", "-W", "127.0.0.1:22", target], "administratively prohibited", 255),
        ("remote forwarding", ["-N", "-T", "-o", "ExitOnForwardFailure=yes",
                               "-R", "127.0.0.1:0:127.0.0.1:1", target], "remote port forwarding failed", 255),
    )
    for name, args, expected, code in probes:
        try:
            result = subprocess.run([*ssh, *args], capture_output=True, text=True, timeout=16)
        except subprocess.TimeoutExpired:
            raise ValueError(f"{name}: expected denial, timed out") from None
        if result.returncode != code or expected not in result.stdout + result.stderr:
            raise ValueError(f"{name}: expected denial was not observed (exit {result.returncode})")
        print(f"{name}: denied")


@contextmanager
def client_key(args):
    if args.key:
        yield validate_file(args.key, private=True)
        return
    expected = args.personal_key_fingerprint
    if not re.fullmatch(r"SHA256:[A-Za-z0-9+/]{43}", expected):
        raise ValueError("Invalid expected SSH fingerprint")
    encoded = os.environ.pop("CASHNEURO_SSH_KEY_B64", "")
    try:
        decoded = base64.b64decode("".join(encoded.split()), validate=True)
    except binascii.Error:
        raise ValueError("Invalid personal SSH key encoding") from None
    if not decoded:
        raise ValueError("CASHNEURO_SSH_KEY_B64 is missing")
    with tempfile.NamedTemporaryFile(prefix="cashneuro-staging-key.", dir="/tmp") as key:
        if stat.S_IMODE(os.fstat(key.fileno()).st_mode) != 0o600:
            raise ValueError("Unexpected temporary SSH key permissions")
        key.write(decoded)
        key.flush()
        del decoded, encoded
        public = subprocess.run(["/usr/bin/ssh-keygen", "-y", "-P", "", "-f", key.name],
                                capture_output=True, timeout=5)
        if public.returncode:
            raise ValueError("Personal SSH key could not be read")
        result = subprocess.run(["/usr/bin/ssh-keygen", "-lf", "-", "-E", "sha256"], input=public.stdout,
                                capture_output=True, timeout=5)
        fields = result.stdout.split()
        if result.returncode or len(fields) < 2 or fields[1] != expected.encode():
            raise ValueError("Personal SSH key fingerprint mismatch")
        yield key.name


def exit_on_termination(signum, _frame):
    raise SystemExit(128 + signum)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", required=True, type=tailnet_address)
    key = parser.add_mutually_exclusive_group(required=True)
    key.add_argument("--key")
    key.add_argument("--personal-key-fingerprint")
    parser.add_argument("--known-hosts", required=True)
    parser.add_argument("--expected-sha")
    action = parser.add_mutually_exclusive_group()
    action.add_argument("--audit", action="store_true")
    action.add_argument("--status", action="store_true")
    action.add_argument("--dataset", choices=("standard_ledger", "goal_history", "credit_ledger", "empty_workspace"))
    action.add_argument("--operation")
    args = parser.parse_args()
    if args.expected_sha and not re.fullmatch(r"[a-f0-9]{40}", args.expected_sha):
        raise ValueError("Expected a full Git SHA")
    if args.operation and not re.fullmatch(
        r"release (?:status|sources|job (?:deploy|rollback)-[a-f0-9]{40})|"
        r"(?:deploy|rollback) [a-f0-9]{40}|offline (?:start|status) [a-f0-9]{40}|"
        r"paid (?:start|status|pause) [a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}",
        args.operation,
    ):
        raise ValueError("Unknown staging operation")
    signal.signal(signal.SIGTERM, exit_on_termination)
    with client_key(args) as key_path:
        return check(args, key_path)


def check(args, key):
    hosts = validate_file(args.known_hosts)
    proxy = shlex.join([sys.executable, "-I", str(Path(__file__).resolve()), "--connect", args.host])
    ssh = ["/usr/bin/ssh", "-F", "/dev/null", "-p", "22", "-n", "-i", key,
           "-o", "BatchMode=yes", "-o", "IdentityAgent=none", "-o", "IdentitiesOnly=yes",
           "-o", "ConnectTimeout=12", "-o", "StrictHostKeyChecking=yes", "-o", "HostKeyAlgorithms=ssh-ed25519",
           "-o", "GlobalKnownHostsFile=/dev/null", "-o", "UserKnownHostsFile=" + shlex.quote(hosts),
           "-o", "ProxyCommand=" + proxy]
    target = "codex-staging@" + args.host
    if args.operation:
        result = subprocess.run([*ssh, "-T", target, args.operation], capture_output=True, timeout=120)
        if result.stdout == b"ACCESS_DENIED\n":
            raise ValueError("STAGING_OPERATIONS_EXTENSION_NOT_INSTALLED")
        if not result.stdout or len(result.stdout) > 8192:
            raise ValueError("STAGING_OPERATIONS_UNAVAILABLE")
        report = json.loads(result.stdout)
        if type(report) is not dict or type(report.get("paidCalls")) is not int or report["paidCalls"] != 0:
            raise ValueError("STAGING_OPERATIONS_INVALID_RESPONSE")
        print(json.dumps(report, separators=(",", ":")))
        return result.returncode
    if args.status or args.dataset:
        command = "status" if args.status else "readiness " + args.dataset
        result = subprocess.run([*ssh, "-T", target, command], capture_output=True, timeout=120)
        if result.stdout == b"ACCESS_DENIED\n":
            raise ValueError("STAGING_STATUS_EXTENSION_NOT_INSTALLED")
        if result.stdout == b"STAGING_STATUS_UNAVAILABLE\n":
            raise ValueError("STAGING_STATUS_UNAVAILABLE")
        if len(result.stdout) > 1024:
            raise ValueError("STAGING_STATUS_INVALID")
        validate = runpy.run_path(str(Path(__file__).with_name("staging-ssh-preflight.py")))["validate_status"]
        report = validate(result.stdout, command)
        ready = report["state"] == "ready"
        if result.returncode != (0 if ready else 1):
            raise ValueError("STAGING_STATUS_INVALID")
        if ready and args.expected_sha and report["activeSha"] != args.expected_sha:
            raise ValueError("Active SHA mismatch: " + report["activeSha"])
        print(json.dumps(report, separators=(",", ":")))
        return 0 if ready else 1
    result = subprocess.run([*ssh, "-T", target, "preflight"], capture_output=True, text=True, timeout=120)
    verified = re.fullmatch(r"ACTIVE_SHA ([a-f0-9]{40})\nANALYZER_PREFLIGHT_OK\nPREFLIGHT_OK\n", result.stdout)
    if result.returncode or not verified:
        failure = re.fullmatch(r"PREFLIGHT_FAILED [A-Z_]{2,90}\n", result.stdout)
        if failure:
            raise ValueError(failure[0].strip())
        raise ValueError(f"Full staging preflight was not verified (SSH exit {result.returncode})")
    if args.expected_sha and verified[1] != args.expected_sha:
        raise ValueError(f"Active SHA mismatch: {verified[1]}")
    print(result.stdout, end="")
    if args.audit:
        audit(ssh, target)
    return 0


if __name__ == "__main__":
    try:
        if len(sys.argv) == 3 and sys.argv[1] == "--connect":
            proxy_connect(sys.argv[2])
        else:
            sys.exit(main())
    except (OSError, ValueError, subprocess.SubprocessError) as error:
        sys.exit(str(error))
