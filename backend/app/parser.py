"""Deterministic resume file extraction and structural segmentation."""

from __future__ import annotations

import io
import re
from dataclasses import dataclass, field
from datetime import datetime
from typing import Iterable

from docx import Document
from pypdf import PdfReader


EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
PHONE_RE = re.compile(r"(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)?\d{3}[\s.-]?\d{4}")
LINKEDIN_RE = re.compile(r"(?:https?://)?(?:www\.)?linkedin\.com/in/[A-Za-z0-9_-]+", re.I)
GITHUB_RE = re.compile(r"(?:https?://)?(?:www\.)?github\.com/[A-Za-z0-9_-]+", re.I)
URL_RE = re.compile(r"https?://[^\s)\]>]+", re.I)

BULLET_PREFIX_RE = re.compile(r"^\s*(?:[•●▪▫‣◦\-–—*]|\d+[.)])\s+(.+)$")

SECTION_PATTERNS: dict[str, tuple[str, ...]] = {
    "summary": (
        "summary",
        "professional summary",
        "career summary",
        "profile",
        "about",
        "about me",
        "objective",
        "career objective",
    ),
    "experience": (
        "experience",
        "work experience",
        "professional experience",
        "employment history",
        "work history",
        "internships",
        "internship experience",
    ),
    "projects": (
        "projects",
        "personal projects",
        "key projects",
        "academic projects",
        "selected projects",
    ),
    "skills": (
        "skills",
        "technical skills",
        "core competencies",
        "competencies",
        "technologies",
        "tech stack",
        "tools & technologies",
        "tools and technologies",
    ),
    "education": (
        "education",
        "academic background",
        "qualifications",
        "academic qualifications",
    ),
    "certifications": (
        "certifications",
        "certificates",
        "licenses",
        "licenses & certifications",
        "courses",
    ),
}

DATE_RANGE_RE = re.compile(
    r"(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+)?(20\d{2}|19\d{2})"
    r"\s*(?:-|–|—|to)\s*"
    r"(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+)?(20\d{2}|19\d{2}|present|current|now)",
    re.I,
)


@dataclass
class ParsedResume:
    filename: str
    file_type: str
    raw_text: str
    page_count: int = 1
    docx_table_count: int = 0
    layout_warnings: list[str] = field(default_factory=list)
    email: str | None = None
    phone: str | None = None
    linkedin: str | None = None
    github: str | None = None
    other_links: list[str] = field(default_factory=list)
    sections: dict[str, list[str]] = field(default_factory=dict)
    bullets: list[str] = field(default_factory=list)
    experience_bullets: list[str] = field(default_factory=list)
    word_count: int = 0
    estimated_years_experience: float = 0.0
    date_formats_found: int = 0


def _clean_line(line: str) -> str:
    return re.sub(r"\s+", " ", line).strip()


def _detect_section_header(line: str) -> str | None:
    stripped = line.strip().rstrip(":").strip()
    if not stripped or len(stripped) > 48 or len(stripped.split()) > 5:
        return None
    normalized = re.sub(r"[^a-z0-9 &/]", "", stripped.lower()).strip()
    for section_key, aliases in SECTION_PATTERNS.items():
        if normalized in aliases:
            return section_key
    return None


def _estimate_years_from_ranges(text: str) -> tuple[float, int]:
    """Merge non-overlapping year spans found in Experience/Project text."""
    current_year = datetime.now().year
    intervals: list[tuple[int, int]] = []
    matches = DATE_RANGE_RE.findall(text)
    for start_str, end_str in matches:
        start_year = int(start_str)
        end_year = current_year if end_str.lower() in {"present", "current", "now"} else int(end_str)
        if 1980 <= start_year <= current_year and start_year <= end_year <= current_year + 1:
            intervals.append((start_year, max(start_year, end_year)))

    if not intervals:
        return 0.0, 0

    intervals.sort()
    merged: list[tuple[int, int]] = [intervals[0]]
    for start, end in intervals[1:]:
        prev_start, prev_end = merged[-1]
        if start <= prev_end:
            merged[-1] = (prev_start, max(prev_end, end))
        else:
            merged.append((start, end))

    total_years = sum(max(0.5, float(end - start)) for start, end in merged)
    return round(min(total_years, 35.0), 1), len(matches)


def extract_text_from_bytes(filename: str, data: bytes) -> tuple[str, str, int, int, list[str]]:
    """Extract readable text and basic ATS layout metadata from PDF, DOCX, or TXT."""
    lower_name = filename.lower()
    warnings: list[str] = []

    if lower_name.endswith(".pdf"):
        reader = PdfReader(io.BytesIO(data))
        pages_text: list[str] = []
        for page in reader.pages:
            pages_text.append(page.extract_text() or "")
        combined = "\n".join(pages_text).strip()
        if not combined or len(combined.split()) < 25:
            warnings.append(
                "Very little selectable text was extracted from this PDF. "
                "If it was exported as an image or flattened Canva/Figma graphic, most ATS parsers will read it as blank."
            )
        else:
            lines = [ln.strip() for ln in combined.splitlines() if ln.strip()]
            short_lines = sum(1 for ln in lines if len(ln.split()) <= 2)
            if len(lines) > 20 and (short_lines / len(lines)) > 0.55:
                warnings.append(
                    "Over half the extracted PDF lines contain 1–2 words, which commonly happens with multi-column tables or text boxes that scramble reading order."
                )
        return combined, "pdf", len(reader.pages), 0, warnings

    if lower_name.endswith(".docx"):
        doc = Document(io.BytesIO(data))
        parts: list[str] = [p.text for p in doc.paragraphs if p.text and p.text.strip()]
        table_count = len(doc.tables)
        for table in doc.tables:
            for row in table.rows:
                row_cells = [cell.text.strip() for cell in row.cells if cell.text.strip()]
                if row_cells:
                    parts.append(" | ".join(dict.fromkeys(row_cells)))
        if table_count > 1:
            warnings.append(
                f"Detected {table_count} tables in this DOCX file. Legacy ATS parsers often skip or reorder content placed inside layout tables."
            )
        combined = "\n".join(parts).strip()
        return combined, "docx", 1, table_count, warnings

    if lower_name.endswith((".txt", ".md")):
        decoded = data.decode("utf-8", errors="replace").strip()
        return decoded, "txt", 1, 0, warnings

    raise ValueError("Unsupported file format. Please upload a .pdf, .docx, or .txt resume.")


def parse_resume(filename: str, raw_text: str, file_type: str = "text", page_count: int = 1, docx_table_count: int = 0, layout_warnings: Iterable[str] = ()) -> ParsedResume:
    """Segment extracted text into sections, bullets, contact metadata, and timeline signals."""
    lines = [_clean_line(ln) for ln in raw_text.splitlines()]
    non_empty_lines = [ln for ln in lines if ln]

    sections: dict[str, list[str]] = {"header": []}
    current_section = "header"
    all_bullets: list[str] = []
    experience_bullets: list[str] = []

    for ln in non_empty_lines:
        detected = _detect_section_header(ln)
        if detected:
            current_section = detected
            sections.setdefault(current_section, [])
            continue

        sections.setdefault(current_section, []).append(ln)

        bullet_match = BULLET_PREFIX_RE.match(ln)
        if bullet_match:
            bullet_text = bullet_match.group(1).strip()
            all_bullets.append(bullet_text)
            if current_section in {"experience", "projects"}:
                experience_bullets.append(bullet_text)

    # Fallback if candidate used plain lines without bullet symbols inside Experience/Projects.
    if not experience_bullets:
        for sec in ("experience", "projects"):
            for ln in sections.get(sec, []):
                if len(ln.split()) >= 7 and not DATE_RANGE_RE.search(ln):
                    experience_bullets.append(ln)
                    all_bullets.append(ln)

    email_match = EMAIL_RE.search(raw_text)
    phone_match = PHONE_RE.search(raw_text)
    linkedin_match = LINKEDIN_RE.search(raw_text)
    github_match = GITHUB_RE.search(raw_text)
    urls = URL_RE.findall(raw_text)
    other_links = [
        u for u in urls
        if "linkedin.com" not in u.lower() and "github.com" not in u.lower()
    ]

    exp_text = "\n".join(sections.get("experience", []))
    years_exp, date_count = _estimate_years_from_ranges(exp_text or raw_text)
    words = re.findall(r"\b\w+\b", raw_text)

    return ParsedResume(
        filename=filename,
        file_type=file_type,
        raw_text=raw_text,
        page_count=page_count,
        docx_table_count=docx_table_count,
        layout_warnings=list(layout_warnings),
        email=email_match.group(0) if email_match else None,
        phone=phone_match.group(0).strip() if phone_match else None,
        linkedin=linkedin_match.group(0) if linkedin_match else None,
        github=github_match.group(0) if github_match else None,
        other_links=other_links[:4],
        sections={k: v for k, v in sections.items() if v},
        bullets=all_bullets,
        experience_bullets=experience_bullets,
        word_count=len(words),
        estimated_years_experience=years_exp,
        date_formats_found=date_count,
    )
