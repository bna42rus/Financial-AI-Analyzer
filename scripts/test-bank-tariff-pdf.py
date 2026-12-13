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
