"""Unit and endpoint tests for Resume Ledger backend."""

from __future__ import annotations

import io
import unittest

from docx import Document
from fastapi.testclient import TestClient

from app.analyzer import analyze_resume, extract_skills
from app.main import SAMPLE_RESUME_TEXT, app
from app.parser import extract_text_from_bytes, parse_resume


class ResumeAnalyzerTests(unittest.TestCase):
    def setUp(self) -> None:
        self.client = TestClient(app)

    def test_go_language_not_falsely_matched_on_english_go(self) -> None:
        text = "I want to go to work and going forward I will build Python and SQL scripts."
        skills = extract_skills(text)
        self.assertIn("python", skills)
        self.assertIn("sql", skills)
        self.assertNotIn("go", skills)

        golang_skills = extract_skills("Built backend services in Go and PostgreSQL.")
        self.assertIn("go", golang_skills)
        self.assertIn("postgresql", golang_skills)

    def test_sample_resume_scoring_and_role_fit(self) -> None:
        parsed = parse_resume("sample.txt", SAMPLE_RESUME_TEXT, file_type="txt")
        report = analyze_resume(parsed)

        self.assertGreaterEqual(report["ats_score"], 60)
        self.assertLessEqual(report["ats_score"], 100)
        self.assertEqual(len(report["score_breakdown"]), 5)

        # Sample intentionally includes 'results-driven', 'spearheaded', 'utilized', and 'Responsible for'.
        flagged_phrases = {f["phrase"] for f in report["tone_flags"]}
        self.assertIn("results-driven", flagged_phrases)
        self.assertIn("spearheaded", flagged_phrases)
        self.assertIn("responsible for", flagged_phrases)

        top_titles = [r["title"] for r in report["recommended_roles"][:3]]
        self.assertTrue(
            any("Full-Stack" in t or "Backend" in t for t in top_titles),
            f"Expected engineering role near top, got {top_titles}",
        )
        top_links = report["recommended_roles"][0]["job_links"]
        self.assertGreaterEqual(len(top_links), 3)
        self.assertTrue(all(link["url"].startswith("https://") for link in top_links))

    def test_docx_extraction_and_table_warning(self) -> None:
        doc = Document()
        doc.add_paragraph("Alex Rivera\nalex.rivera@example.com | 555-234-5678")
        doc.add_paragraph("Skills\nSQL, Python, Tableau, Excel")
        for _ in range(2):
            tbl = doc.add_table(rows=1, cols=2)
            tbl.cell(0, 0).text = "Experience"
            tbl.cell(0, 1).text = "Analyzed 50,000 rows in SQL and Power BI."

        buf = io.BytesIO()
        doc.save(buf)
        text, ftype, _, table_count, warnings = extract_text_from_bytes(
            "resume.docx", buf.getvalue()
        )
        self.assertEqual(ftype, "docx")
        self.assertEqual(table_count, 2)
        self.assertTrue(warnings)
        self.assertIn("alex.rivera@example.com", text)

    def test_analyze_endpoint_with_job_description(self) -> None:
        resp = self.client.post(
            "/api/analyze",
            data={
                "resume_text": SAMPLE_RESUME_TEXT,
                "job_description": (
                    "Seeking a Backend Engineer with Python, FastAPI, PostgreSQL, "
                    "Docker, Kubernetes, Redis, and AWS experience."
                ),
            },
        )
        self.assertEqual(resp.status_code, 200)
        payload = resp.json()
        self.assertIsNotNone(payload["jd_comparison"])
        jd = payload["jd_comparison"]
        self.assertIn("python", jd["matched_keywords"])
        self.assertIn("kubernetes", jd["missing_keywords"])
        self.assertIn("aws", jd["missing_keywords"])

    def test_rejects_unsupported_extension(self) -> None:
        resp = self.client.post(
            "/api/analyze",
            files={"file": ("resume.png", b"fake-png-bytes", "image/png")},
        )
        self.assertEqual(resp.status_code, 400)


if __name__ == "__main__":
    unittest.main()
