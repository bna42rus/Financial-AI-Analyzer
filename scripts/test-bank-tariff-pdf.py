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

    def test_exact_page_boundaries_and_empty_pages(self):
        raw = "Условия\n\f\fСноски\n\f".encode("utf-8")
        rows = mod.page_records(raw, 3)
        self.assertEqual([r["hasText"] for r in rows], [True, False, True])
        self.assertEqual(rows[2]["textSha256"], mod.sha("Сноски\n".encode("utf-8")))
        with self.assertRaises(ValueError):
            mod.page_records(raw, 2)
        with self.assertRaises(UnicodeDecodeError):
            mod.page_records(b"\xff\f", 1)


if __name__ == "__main__":
    unittest.main()
