#!/usr/bin/env python3
"""Offline public PDF inspection, never part of API or model execution.
Run in a dedicated unprivileged, network-isolated environment without secrets.
No URLs are downloaded here. Extracted pages are evidence, not tariffs."""
import argparse
import hashlib
import json
import os
import pathlib
import re
import resource
import subprocess
import tempfile

MAX_PDF = 8_000_000
MAX_TEXT = 2_000_000
MAX_PAGES = 80
PDFINFO = "/usr/bin/pdfinfo"
PDFTOTEXT = "/usr/bin/pdftotext"


def sha(data):
    return hashlib.sha256(data).hexdigest()


def read_pdf(path, expected):
    if not re.fullmatch(r"[a-f0-9]{64}", expected):
        raise ValueError("PDF_SHA_REQUIRED")
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    try:
        import stat
        meta = os.fstat(fd)
        if not stat.S_ISREG(meta.st_mode) or not 1 <= meta.st_size <= MAX_PDF:
            raise ValueError("PDF_SIZE_OR_TYPE")
        with os.fdopen(fd, "rb", closefd=False) as f:
            data = f.read(MAX_PDF + 1)
        if len(data) > MAX_PDF or sha(data) != expected:
            raise ValueError("PDF_HASH_MISMATCH")
        if not data.startswith(b"%PDF-") or b"%%EOF" not in data[-2048:]:
            raise ValueError("PDF_FORMAT")
        return data
    finally:
        os.close(fd)


def limit_process():
    resource.setrlimit(resource.RLIMIT_CPU, (12, 12))
    resource.setrlimit(resource.RLIMIT_AS, (384 * 1024**2, 384 * 1024**2))
    resource.setrlimit(resource.RLIMIT_FSIZE, (MAX_TEXT, MAX_TEXT))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))


def invoke(command, cwd, out):
    # Fixed local binaries; no shell, user-controlled options, credentials
    # or unbounded pipe output. Files are created in a private temp directory.
    with out.open("xb") as f:
        subprocess.run(command, cwd=cwd, stdin=subprocess.DEVNULL,
                       stdout=f, stderr=subprocess.DEVNULL, check=True,
                       timeout=20, env={"PATH": "/usr/bin:/bin", "LC_ALL": "C"},
                       preexec_fn=limit_process)
    return out.read_bytes()


def extract_pdf(data, workspace):
    if not all(pathlib.Path(binary).is_file() for binary in (PDFINFO, PDFTOTEXT)):
        raise RuntimeError("POPPLER_UTILS_REQUIRED")
    src = workspace / "input.pdf"
    src.write_bytes(data)
    info = invoke([PDFINFO, str(src)], workspace, workspace / "info.txt").decode("utf-8", "strict")
    pages = re.findall(r"^Pages:\s+([0-9]+)\s*$", info, re.M)
    if len(pages) != 1 or not 1 <= int(pages[0]) <= MAX_PAGES:
        raise ValueError("PDF_PAGE_LIMIT")
    if not re.search(r"^Encrypted:\s+no\s*$", info, re.M):
        raise ValueError("PDF_ENCRYPTED")
    raw = invoke([PDFTOTEXT, "-layout", "-enc", "UTF-8", str(src), "-"], workspace, workspace / "text.txt")
    return int(pages[0]), raw


def page_records(raw, expected_pages):
    if len(raw) > MAX_TEXT:
        raise ValueError("PDF_TEXT_LIMIT")
    text = raw.decode("utf-8", "strict")
    # Poppler emits a form-feed after each page. Preserve exact boundaries.
    pages = text.split("\f")
    if pages and pages[-1] == "":
        pages.pop()
    if len(pages) != expected_pages:
        raise ValueError("PDF_PAGE_BOUNDARY_MISMATCH")
    records = []
    for i, page in enumerate(pages, 1):
        records.append({"page": i, "textSha256": sha(page.encode("utf-8")),
                        "characters": len(page), "hasText": bool(page.strip())})
    return records


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pdf", type=pathlib.Path, required=True)
    parser.add_argument("--sha256", required=True)
    args = parser.parse_args()
    if os.getuid() == 0:
        raise SystemExit("PDF_UNPRIVILEGED_REQUIRED")
    os.umask(0o077)
    data = read_pdf(args.pdf, args.sha256)
    with tempfile.TemporaryDirectory(prefix="cashneuro-pdf-work-") as work:
        count, text = extract_pdf(data, pathlib.Path(work))
        records = page_records(text, count)
    target = pathlib.Path(tempfile.mkdtemp(prefix="cashneuro-pdf-evidence-"))
    (target / "pages.txt").write_bytes(text)
    report = {"version": "cashneuro-pdf-evidence/1", "bodySha256": args.sha256,
              "textSha256": sha(text), "pages": records, "paidCalls": 0,
              "status": "BLOCKED_PENDING_INDEPENDENT_REVIEW",
              "reviewRequired": True, "sourceOriginVerified": False,
              "containsBlankPages": any(not r["hasText"] for r in records)}
    (target / "manifest.json").write_text(json.dumps(report, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
    print(json.dumps({**report, "evidenceDirectory": str(target)}, ensure_ascii=False))
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
