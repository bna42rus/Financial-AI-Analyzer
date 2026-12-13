#!/usr/bin/env python3
"""Bind a human tariff review to exact captured PDF bytes and page excerpts.
Offline evidence only. Does not produce executable tariffs or admission tokens.
Run in the existing unprivileged, network-isolated PDF inspection environment.
"""
import argparse
import importlib.util
import json
import os
import pathlib
import re
import stat
import tempfile

spec = importlib.util.spec_from_file_location(
    "bank_pdf", pathlib.Path(__file__).with_name("inspect-bank-tariff-pdf.py"))
pdf = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pdf)

FIELDS = ("product_identity", "effective_dates", "nominal_rate", "total_cost_rate",
          "amount_limits", "term_limits", "eligibility", "fees_and_services",
          "interest_and_payment_rules", "rate_changes", "footnotes_and_exceptions")
STATES = ("documented", "not_applicable", "unresolved")
MAX_JSON = 1_000_000


def fail():
    raise ValueError("BANK_PDF_REVIEW_INVALID")


def read_bytes(path, limit):
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    try:
        meta = os.fstat(fd)
        if not stat.S_ISREG(meta.st_mode) or not 1 <= meta.st_size <= limit:
            fail()
        with os.fdopen(fd, "rb", closefd=False) as f:
            data = f.read(limit + 1)
        if len(data) > limit:
            fail()
        return data
    finally:
        os.close(fd)


def unique_pairs(items):
    result = {}
    for key, value in items:
        if key in result:
            fail()
        result[key] = value
    return result


def decode_json(data):
    def invalid_constant(_):
        fail()
    result = json.loads(data.decode("utf-8", "strict"),
                        object_pairs_hook=unique_pairs, parse_constant=invalid_constant)
    if not isinstance(result, dict):
        fail()
    return result


def hex64(value):
    return isinstance(value, str) and re.fullmatch(r"[a-f0-9]{64}", value) is not None


def bounded_string(value, limit):
    return isinstance(value, str) and 0 < len(value.strip()) <= limit and len(value) <= limit


def load_evidence(capture_dir, evidence_dir, capture_hash, evidence_hash, reproduce=False):
    if not hex64(capture_hash) or not hex64(evidence_hash):
        fail()
    capture_bytes = read_bytes(capture_dir / "pdf-capture.json", MAX_JSON)
    evidence_bytes = read_bytes(evidence_dir / "manifest.json", MAX_JSON)
    if pdf.sha(capture_bytes) != capture_hash or pdf.sha(evidence_bytes) != evidence_hash:
        fail()
    capture, evidence = decode_json(capture_bytes), decode_json(evidence_bytes)
    if (capture.get("version") != "cashneuro-bank-pdf-capture/1"
            or evidence.get("version") != "cashneuro-pdf-evidence/1"
            or capture.get("provenance") not in ("live_public_http", "synthetic_test")
            or type(capture.get("paidCalls")) is not int or capture["paidCalls"] != 0
            or type(evidence.get("paidCalls")) is not int or evidence["paidCalls"] != 0
            or capture.get("status") != "BLOCKED_PENDING_INDEPENDENT_REVIEW"
            or evidence.get("status") != "BLOCKED_PENDING_INDEPENDENT_REVIEW"
            or capture.get("filename") != "document.pdf"
            or not hex64(capture.get("bodySha256"))
            or capture["bodySha256"] != evidence.get("bodySha256")
            or not hex64(capture.get("sourceManifestSha256"))
            or not hex64(capture.get("sourceBodySha256"))
            or not all(bounded_string(capture.get(k), 2000) for k in
                       ("bank", "product", "url", "sourceUrl", "checkedAt", "sourceCapturedAt"))
            or not isinstance(capture.get("revision"), str)
            or not re.fullmatch(r"[a-f0-9]{40}", capture["revision"])):
        fail()
    document = pdf.read_pdf(capture_dir / "document.pdf", capture["bodySha256"])
    if type(capture.get("bodyBytes")) is not int or len(document) != capture["bodyBytes"]:
        fail()
    raw = read_bytes(evidence_dir / "pages.txt", pdf.MAX_TEXT)
    records = evidence.get("pages")
    if (not isinstance(records, list) or not 1 <= len(records) <= pdf.MAX_PAGES
            or pdf.sha(raw) != evidence.get("textSha256")
            or pdf.page_records(raw, len(records)) != records):
        fail()
    if reproduce:
        with tempfile.TemporaryDirectory(prefix="cashneuro-pdf-review-") as work:
            count, replayed = pdf.extract_pdf(document, pathlib.Path(work))
        if count != len(records) or replayed != raw:
            fail()
    pages = raw.decode("utf-8").split("\f")
    if pages[-1] == "":
        pages.pop()
    return capture, evidence, pages


def template(capture_hash, evidence_hash):
    return {"version": "cashneuro-bank-pdf-review/1",
            "captureManifestSha256": capture_hash, "evidenceManifestSha256": evidence_hash,
            "reviewer": "", "fields": [
                {"field": key, "state": "unresolved", "notes": "", "citations": []}
                for key in FIELDS]}



def validate_citations(cites, pages):
    if not isinstance(cites, list) or len(cites) > 20:
        fail()
    used = set()
    for cite in cites:
        if not isinstance(cite, dict):
            fail()
        page, start, end = cite.get("page"), cite.get("start"), cite.get("end")
        quote = cite.get("quote")
        if (any(type(n) is not int for n in (page, start, end))
                or not 1 <= page <= len(pages)
                or not 0 <= start < end <= len(pages[page - 1])
                or not bounded_string(quote, 4000)
                or pages[page - 1][start:end] != quote
                or (page, start, end) in used):
            fail()
        used.add((page, start, end))


def validate_page_coverage(coverage, pages):
    if not isinstance(coverage, list) or len(coverage) != len(pages):
        fail()
    seen = set()
    for item in coverage:
        if not isinstance(item, dict) or set(item) != {"page", "textSha256", "visualChecked", "notes"}:
            fail()
        page = item["page"]
        if (type(page) is not int or not 1 <= page <= len(pages) or page in seen
                or item["textSha256"] != pdf.sha(pages[page-1].encode("utf-8"))
                or item["visualChecked"] is not True or not bounded_string(item["notes"], 4000)):
            fail()
        seen.add(page)


def candidate_table(raw, results, pages, coverage):
    """Human-normalized cells with exact evidence for every cell.
    Normalization is a claim, not verified meaning; this is never an API source.
    """
    if not isinstance(raw, dict) or set(raw) != {"headings", "rows"}:
        fail()
    if any(r["state"] == "unresolved" for r in results) or any(not p.strip() for p in pages):
        fail()
    validate_page_coverage(coverage, pages)
    required = {"product_identity", "effective_dates", "nominal_rate",
                "amount_limits", "term_limits", "interest_and_payment_rules"}
    if any(r["field"] in required and r["state"] != "documented" for r in results):
        fail()
    headings, rows = raw["headings"], raw["rows"]
    if (not isinstance(headings, list) or not 1 <= len(headings) <= 20
            or not isinstance(rows, list) or not 1 <= len(rows) <= 29
            or any(not isinstance(row, list) or len(row) != len(headings) for row in rows)):
        fail()

    def cell(item):
        if (not isinstance(item, dict) or set(item) != {"value", "citations"}
                or not bounded_string(item["value"], 1000)
                or item["value"] != item["value"].strip()
                or not isinstance(item["citations"], list) or not item["citations"]):
            fail()
        validate_citations(item["citations"], pages)
        return item["value"]

    values = [cell(item) for item in headings]
    if len(set(values)) != len(values):
        fail()
    return {"headings": values, "rows": [[cell(item) for item in row] for row in rows]}


def review(raw, capture_hash, evidence_hash, pages):
    if (raw.get("version") != "cashneuro-bank-pdf-review/1"
            or raw.get("captureManifestSha256") != capture_hash
            or raw.get("evidenceManifestSha256") != evidence_hash
            or not bounded_string(raw.get("reviewer"), 160)):
        fail()
    fields = raw.get("fields")
    if not isinstance(fields, list) or len(fields) != len(FIELDS):
        fail()
    seen, results = set(), []
    for field in fields:
        if not isinstance(field, dict):
            fail()
        key, state = field.get("field"), field.get("state")
        cites = field.get("citations")
        if (not isinstance(key, str) or key not in FIELDS or key in seen
                or state not in STATES or not bounded_string(field.get("notes"), 4000)
                or not isinstance(cites, list) or len(cites) > 20
                or (state != "unresolved" and not cites)):
            fail()
        seen.add(key)
        validate_citations(cites, pages)
        results.append({"field": key, "state": state, "citations": len(cites)})
    candidate = candidate_table(raw["candidateTable"], results, pages, raw.get("pageCoverage")) if "candidateTable" in raw else None
    return {"reviewer": raw["reviewer"], "fields": results,
            **({"candidateTable": candidate, "claimedReviewedPages": len(pages),
                "pageCount": len(pages)} if candidate is not None else {}),
            "unresolvedFields": [r["field"] for r in results if r["state"] == "unresolved"],
            "blankPages": [i for i, page in enumerate(pages, 1) if not page.strip()],
            "authorship": "NOT_VERIFIED", "semanticCorrectness": "NOT_VERIFIED",
            "sourceOriginVerified": False, "extractionReplayed": False,
            "paidCalls": 0, "status": "BLOCKED_PENDING_INDEPENDENT_REVIEW"}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--capture-dir", type=pathlib.Path, required=True)
    parser.add_argument("--evidence-dir", type=pathlib.Path, required=True)
    parser.add_argument("--capture-sha", required=True)
    parser.add_argument("--evidence-sha", required=True)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--template", action="store_true")
    mode.add_argument("--review", type=pathlib.Path)
    args = parser.parse_args()
    if os.getuid() == 0:
        raise SystemExit("PDF_UNPRIVILEGED_REQUIRED")
    os.umask(0o077)
    capture, evidence, pages = load_evidence(
        args.capture_dir, args.evidence_dir, args.capture_sha, args.evidence_sha,
        reproduce=bool(args.review))
    if args.template:
        output = template(args.capture_sha, args.evidence_sha)
    else:
        raw = read_bytes(args.review, MAX_JSON)
        output = review(decode_json(raw), args.capture_sha, args.evidence_sha, pages)
        output.update(version="cashneuro-bank-pdf-review-result/1",
                      reviewSha256=pdf.sha(raw), captureManifestSha256=args.capture_sha,
                      evidenceManifestSha256=args.evidence_sha,
                      extractionReplayed=True,
                      bank=capture["bank"], product=capture["product"],
                      bodySha256=capture["bodySha256"], provenance=capture["provenance"],
                      captureRevision=capture["revision"], capturedAt=capture["checkedAt"],
                      documentUrl=capture["url"], sourceUrl=capture["sourceUrl"])
    print(json.dumps(output, ensure_ascii=False))
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
