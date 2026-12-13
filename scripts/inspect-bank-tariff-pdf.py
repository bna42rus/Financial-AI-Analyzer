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
PDFTOPPM = "/usr/bin/pdftoppm"
MAX_IMAGE = 12_000_000
MAX_IMAGE_SIDE = 1800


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


def limit_process(file_limit=MAX_TEXT):
    resource.setrlimit(resource.RLIMIT_CPU, (12, 12))
    resource.setrlimit(resource.RLIMIT_AS, (384 * 1024**2, 384 * 1024**2))
    resource.setrlimit(resource.RLIMIT_FSIZE, (file_limit, file_limit))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))


def invoke(command, cwd, out, file_limit=MAX_TEXT):
    # Fixed local binaries; no shell, user-controlled options, credentials
    # or unbounded pipe output. Files are created in a private temp directory.
    with out.open("xb") as f:
        subprocess.run(command, cwd=cwd, stdin=subprocess.DEVNULL,
                       stdout=f, stderr=subprocess.DEVNULL, check=True,
                       timeout=20, env={"PATH": "/usr/bin:/bin", "LC_ALL": "C"},
                       preexec_fn=lambda: limit_process(file_limit))
    return out.read_bytes()


def pdf_metadata(src, workspace):
    if not pathlib.Path(PDFINFO).is_file():
        raise RuntimeError("POPPLER_UTILS_REQUIRED")
    info = invoke([PDFINFO, str(src)], workspace, workspace / "info.txt").decode("utf-8", "strict")
    pages = re.findall(r"^Pages:\s+([0-9]+)\s*$", info, re.M)
    if len(pages) != 1 or not 1 <= int(pages[0]) <= MAX_PAGES:
        raise ValueError("PDF_PAGE_LIMIT")
    if not re.search(r"^Encrypted:\s+no\s*$", info, re.M):
        raise ValueError("PDF_ENCRYPTED")
    return int(pages[0])


def extract_pdf(data, workspace):
    if not pathlib.Path(PDFTOTEXT).is_file():
        raise RuntimeError("POPPLER_UTILS_REQUIRED")
    src = workspace / "input.pdf"
    src.write_bytes(data)
    count = pdf_metadata(src, workspace)
    raw = invoke([PDFTOTEXT, "-layout", "-enc", "UTF-8", str(src), "-"], workspace, workspace / "text.txt")
    return count, raw


def render_page(data, page, workspace):
    """Bounded visual evidence; not OCR or verified financial text."""
    if type(page) is not int or not 1 <= page <= MAX_PAGES:
        raise ValueError("PDF_RENDER_PAGE")
    if not pathlib.Path(PDFTOPPM).is_file():
        raise RuntimeError("POPPLER_UTILS_REQUIRED")
    src = workspace / "input.pdf"
    src.write_bytes(data)
    count = pdf_metadata(src, workspace)
    if page > count:
        raise ValueError("PDF_RENDER_PAGE")
    raw = invoke([PDFTOPPM, "-f", str(page), "-l", str(page), "-singlefile",
                  "-scale-to", str(MAX_IMAGE_SIDE), "-png", str(src)],
                 workspace, workspace / "page.png", MAX_IMAGE)
    if (len(raw) < 33 or len(raw) > MAX_IMAGE
            or raw[:8] != b"\x89PNG\r\n\x1a\n"
            or raw[8:16] != b"\x00\x00\x00\rIHDR"):
        raise ValueError("PDF_RENDER_FORMAT")
    width, height = (int.from_bytes(raw[i:i+4], "big") for i in (16, 20))
    if not 1 <= width <= MAX_IMAGE_SIDE or not 1 <= height <= MAX_IMAGE_SIDE:
        raise ValueError("PDF_RENDER_DIMENSIONS")
    return count, width, height, raw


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
    parser.add_argument("--render-page", type=int)
    args = parser.parse_args()
    if os.getuid() == 0:
        raise SystemExit("PDF_UNPRIVILEGED_REQUIRED")
    os.umask(0o077)
    data = read_pdf(args.pdf, args.sha256)
    if args.render_page is not None:
        with tempfile.TemporaryDirectory(prefix="cashneuro-pdf-render-") as work:
            count, width, height, png = render_page(data, args.render_page, pathlib.Path(work))
        target = pathlib.Path(tempfile.mkdtemp(prefix="cashneuro-pdf-visual-"))
        (target / "page.png").write_bytes(png)
        report = {"version": "cashneuro-pdf-visual-evidence/1", "bodySha256": args.sha256,
                  "page": args.render_page, "pageCount": count, "width": width, "height": height,
                  "imageSha256": sha(png), "reviewRequired": True, "sourceOriginVerified": False,
                  "ocrPerformed": False, "paidCalls": 0, "status": "BLOCKED_PENDING_INDEPENDENT_REVIEW"}
        (target / "manifest.json").write_text(json.dumps(report, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
        print(json.dumps({**report, "evidenceDirectory": str(target)}, ensure_ascii=False))
        return 2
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
