#!/usr/bin/env python3
import importlib.util
import pathlib
import tempfile
import unittest

spec = importlib.util.spec_from_file_location("bank_pdf", pathlib.Path(__file__).with_name("inspect-bank-tariff-pdf.py"))
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)


class BankPdfTest(unittest.TestCase):
    def test_hash_and_type(self):
        with tempfile.TemporaryDirectory() as work:
            p = pathlib.Path(work) / "sample.pdf"
            data = b"%PDF-1.4\n%%EOF\n"
            p.write_bytes(data)
            self.assertEqual(mod.read_pdf(p, mod.sha(data)), data)
            with self.assertRaises(ValueError):
                mod.read_pdf(p, "0"*64)
            p.write_bytes(b"<html>not a PDF</html>")
            with self.assertRaises(ValueError):
                mod.read_pdf(p, mod.sha(p.read_bytes()))
            link = pathlib.Path(work) / "link.pdf"
            link.symlink_to(p)
            with self.assertRaises(OSError):
                mod.read_pdf(link, mod.sha(p.read_bytes()))

    @unittest.skipUnless(all(pathlib.Path(binary).is_file() for binary in (mod.PDFINFO, mod.PDFTOTEXT)), "Poppler unavailable")
    def test_real_poppler_with_generated_single_page(self):
        # A minimal, independently generated PDF fixture; no bank data.
        stream = b"BT /F1 12 Tf 72 720 Td (Tariff evidence test) Tj ET\n"
        objects = [
            b"<< /Type /Catalog /Pages 2 0 R >>",
            b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
            b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
            b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
            b"<< /Length " + str(len(stream)).encode() + b" >>\nstream\n" + stream + b"endstream",
        ]
        data = bytearray(b"%PDF-1.4\n")
        offsets = [0]
        for i, obj in enumerate(objects, 1):
            offsets.append(len(data))
            data += f"{i} 0 obj\n".encode() + obj + b"\nendobj\n"
        xref = len(data)
        data += b"xref\n0 6\n0000000000 65535 f \n"
        for offset in offsets[1:]:
            data += f"{offset:010d} 00000 n \n".encode()
        data += f"trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
        with tempfile.TemporaryDirectory() as work:
            count, raw = mod.extract_pdf(bytes(data), pathlib.Path(work))
            self.assertEqual(count, 1)
            self.assertIn(b"Tariff evidence test", raw)
            self.assertTrue(mod.page_records(raw, count)[0]["hasText"])
        if pathlib.Path(mod.PDFTOPPM).is_file():
            with tempfile.TemporaryDirectory() as work:
                count, width, height, image = mod.render_page(bytes(data), 1, pathlib.Path(work))
                self.assertEqual(count, 1)
                self.assertTrue(0 < width <= mod.MAX_IMAGE_SIDE)
                self.assertTrue(0 < height <= mod.MAX_IMAGE_SIDE)
                self.assertTrue(image.startswith(b"\x89PNG\r\n\x1a\n"))
            with tempfile.TemporaryDirectory() as work:
                with self.assertRaisesRegex(ValueError, "PDF_RENDER_PAGE"):
                    mod.render_page(bytes(data), 2, pathlib.Path(work))

    def test_render_rejects_invalid_page_before_starting_poppler(self):
        for page in (0, -1, 81, True):
            with tempfile.TemporaryDirectory() as work:
                with self.assertRaisesRegex(ValueError, "PDF_RENDER_PAGE"):
                    mod.render_page(b"", page, pathlib.Path(work))

    def test_exact_page_boundaries_and_empty_pages(self):
        raw = "Условия\n\f\fСноски\n\f".encode("utf-8")
        rows = mod.page_records(raw, 3)
        self.assertEqual([r["hasText"] for r in rows], [True, False, True])
        self.assertEqual(rows[2]["textSha256"], mod.sha("Сноски\n".encode("utf-8")))
        with self.assertRaises(ValueError):
            mod.page_records(raw, 2)
        with self.assertRaises(UnicodeDecodeError):
            mod.page_records(b"\xff\f", 1)



review_spec = importlib.util.spec_from_file_location(
    "bank_pdf_review", pathlib.Path(__file__).with_name("review-bank-tariff-pdf.py"))
review_mod = importlib.util.module_from_spec(review_spec)
review_spec.loader.exec_module(review_mod)


class BankPdfReviewTest(unittest.TestCase):
    def setUp(self):
        self.a, self.b = "a"*64, "b"*64
        self.pages = ["Ставка 10%\n", "Сноски: условия индивидуальны.\n", ""]
        self.raw = review_mod.template(self.a, self.b)
        self.raw["reviewer"] = "Test reviewer"
        for field in self.raw["fields"]:
            field["notes"] = "Requires independent reading"
        rate = next(f for f in self.raw["fields"] if f["field"] == "nominal_rate")
        rate.update(state="documented", citations=[{
            "page": 1, "start": 0, "end": 10, "quote": "Ставка 10%"}])

    def check_review(self):
        return review_mod.review(self.raw, self.a, self.b, self.pages)

    def test_exact_unicode_quote_and_blocked_status(self):
        result = self.check_review()
        self.assertEqual(len(result["unresolvedFields"]), len(review_mod.FIELDS)-1)
        self.assertEqual(result["blankPages"], [3])
        self.assertEqual(result["paidCalls"], 0)
        self.assertEqual(result["authorship"], "NOT_VERIFIED")
        self.assertEqual(result["status"], "BLOCKED_PENDING_INDEPENDENT_REVIEW")
        self.assertFalse(result["extractionReplayed"])

    def test_rejects_wrong_page_quote_and_offsets(self):
        cite = next(f for f in self.raw["fields"] if f["field"] == "nominal_rate")["citations"][0]
        for key, wrong in (("page", 2), ("start", -1), ("end", 9),
                           ("quote", "Ставка 20%"), ("page", True)):
            original = cite[key]
            cite[key] = wrong
            with self.subTest(key=key, wrong=wrong), self.assertRaises(ValueError):
                self.check_review()
            cite[key] = original

    def test_rejects_missing_fields_duplicate_fields_and_uncited_claims(self):
        field = self.raw["fields"].pop()
        with self.assertRaises(ValueError):
            self.check_review()
        self.raw["fields"].append(field)
        original = field["field"]
        field["field"] = self.raw["fields"][0]["field"]
        with self.assertRaises(ValueError):
            self.check_review()
        field["field"] = original
        field["state"] = "not_applicable"
        with self.assertRaises(ValueError):
            self.check_review()

    def test_rejects_duplicate_json_and_manifest_change(self):
        with self.assertRaises(ValueError):
            review_mod.decode_json(b'{"reviewer":"a","reviewer":"b"}')
        self.raw["captureManifestSha256"] = "c"*64
        with self.assertRaises(ValueError):
            self.check_review()

    def test_rejects_changed_document_or_text_and_replays_extraction(self):
        import json
        from unittest.mock import patch
        with tempfile.TemporaryDirectory() as work:
            folder = pathlib.Path(work)
            capture_dir, evidence_dir = folder/"capture", folder/"evidence"
            capture_dir.mkdir()
            evidence_dir.mkdir()
            document = b"%PDF-1.4\n%%EOF\n"
            text = "\f".join(self.pages).encode("utf-8")+b"\f"
            (capture_dir/"document.pdf").write_bytes(document)
            (evidence_dir/"pages.txt").write_bytes(text)
            capture = {
                "version": "cashneuro-bank-pdf-capture/1", "provenance": "synthetic_test",
                "paidCalls": 0, "status": "BLOCKED_PENDING_INDEPENDENT_REVIEW",
                "filename": "document.pdf", "bodySha256": mod.sha(document),
                "bodyBytes": len(document), "sourceManifestSha256": self.a,
                "sourceBodySha256": self.b, "bank": "tbank", "product": "cash_credit",
                "url": "https://example.test/tariff.pdf", "sourceUrl": "https://example.test/tariff",
                "checkedAt": "2026-12-13T00:00:00Z", "sourceCapturedAt": "2026-12-13T00:00:00Z",
                "revision": "a"*40}
            evidence = {
                "version": "cashneuro-pdf-evidence/1", "paidCalls": 0,
                "status": "BLOCKED_PENDING_INDEPENDENT_REVIEW",
                "bodySha256": mod.sha(document), "textSha256": mod.sha(text),
                "pages": mod.page_records(text, 3)}
            c, e = json.dumps(capture).encode(), json.dumps(evidence).encode()
            (capture_dir/"pdf-capture.json").write_bytes(c)
            (evidence_dir/"manifest.json").write_bytes(e)
            args = capture_dir, evidence_dir, mod.sha(c), mod.sha(e)
            with patch.object(review_mod.pdf, "extract_pdf", return_value=(3, text)):
                self.assertEqual(review_mod.load_evidence(*args, reproduce=True)[2], self.pages)
            with patch.object(review_mod.pdf, "extract_pdf", return_value=(3, b"wrong")):
                with self.assertRaises(ValueError):
                    review_mod.load_evidence(*args, reproduce=True)
            (evidence_dir/"pages.txt").write_bytes(text+b"modified")
            with self.assertRaises(ValueError):
                review_mod.load_evidence(*args)
            (evidence_dir/"pages.txt").write_bytes(text)
            (capture_dir/"document.pdf").write_bytes(document+b"modified")
            with self.assertRaises(ValueError):
                review_mod.load_evidence(*args)



    def test_candidate_cells_require_resolved_fields_and_exact_page_evidence(self):
        cite = {"page": 1, "start": 0, "end": 10, "quote": "Ставка 10%"}
        cell = {"value": "10", "citations": [cite]}
        table = {"headings": [{"value": "ставка, % годовых", "citations": [cite]}],
                 "rows": [[cell]]}
        self.raw["candidateTable"] = table
        with self.assertRaises(ValueError):
            self.check_review()
        self.pages.pop()  # blank pages cannot support executable-term candidates
        for field in self.raw["fields"]:
            field.update(state="documented", citations=[cite])
        with self.assertRaises(ValueError):
            self.check_review()
        self.raw["pageCoverage"] = [{"page": i, "textSha256": mod.sha(page.encode("utf-8")),
                                     "visualChecked": True, "notes": "Synthetic visual review"}
                                    for i, page in enumerate(self.pages, 1)]
        result = self.check_review()
        self.assertEqual(result["claimedReviewedPages"], len(self.pages))
        self.assertEqual(result["candidateTable"]["rows"], [["10"]])
        self.raw["pageCoverage"][1]["visualChecked"] = False
        with self.assertRaises(ValueError):
            self.check_review()
        self.raw["pageCoverage"][1]["visualChecked"] = True
        self.assertEqual(result["status"], "BLOCKED_PENDING_INDEPENDENT_REVIEW")
        self.pages.append("")
        with self.assertRaises(ValueError):
            self.check_review()
        self.pages.pop()
        cell["citations"] = []
        with self.assertRaises(ValueError):
            self.check_review()
        cell["citations"] = [{**cite, "quote": "Ставка 20%"}]
        with self.assertRaises(ValueError):
            self.check_review()


if __name__ == "__main__":
    unittest.main()
