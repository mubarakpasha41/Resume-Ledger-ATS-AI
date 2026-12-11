"""FastAPI application exposing deterministic ATS & role-fit endpoints."""

from __future__ import annotations

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from .analyzer import analyze_resume
from .parser import extract_text_from_bytes, parse_resume
from .taxonomy import ROLE_PROFILES


SAMPLE_RESUME_TEXT = """Maya Krishnan
maya.krishnan@example.com | +1 (415) 555-0148 | linkedin.com/in/maya-krishnan | github.com/mayakrishnan

Summary
Results-driven software engineer with 2 years of experience building internal web tools and data workflows. Passionate about leveraging cutting-edge backend services to solve operational problems.

Experience
Software Developer — Northwind Logistics (Jun 2024 – Present)
• Built FastAPI endpoints in Python backed by PostgreSQL to replace manual CSV uploads, cutting weekly ops reconciliation from 6 hours to 35 minutes.
• Responsible for maintaining React dashboards and fixing frontend bugs reported by the dispatch team.
• Spearheaded Docker containerization for three internal services and wired up GitHub Actions CI/CD checks.
• Helped with writing SQL queries for monthly shipment volume reports.

Junior Web Developer — Harbor Retail (May 2023 – May 2024)
• Implemented customer order-tracking views in TypeScript and React with REST APIs.
• Reduced API response time by 42% on order lookup queries by adding composite PostgreSQL indexes.
• Utilized Jest and Playwright to cover checkout flows across 18 automated test cases.

Projects
Warehouse Slot Optimizer (Python, FastAPI, SQL, Docker)
• Designed a scheduling script and REST endpoint that balanced dock assignments across 12 bays.

Skills
Python, FastAPI, SQL, PostgreSQL, JavaScript, TypeScript, React, Docker, Git, GitHub Actions, REST APIs, Linux, Jest, Playwright

Education
B.S. in Computer Science — State University (2019 – 2023)
"""


app = FastAPI(
    title="Resume Ledger API",
    description="Deterministic, offline ATS scoring, developing-area review, and role suitability engine.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok", "engine": "deterministic-nlp-v1"}


@app.get("/api/roles")
def list_roles() -> dict[str, object]:
    return {
        "count": len(ROLE_PROFILES),
        "roles": [
            {
                "id": role.id,
                "title": role.title,
                "category": role.category,
                "summary": role.summary,
                "core_skills": list(role.core_skills),
                "secondary_skills": list(role.secondary_skills),
            }
            for role in ROLE_PROFILES
        ],
    }


@app.get("/api/sample-resume")
def sample_resume() -> dict[str, str]:
    return {"filename": "maya_krishnan_sample.txt", "resume_text": SAMPLE_RESUME_TEXT}


@app.post("/api/analyze")
async def analyze_endpoint(
    file: UploadFile | None = File(default=None),
    resume_text: str | None = Form(default=None),
    job_description: str | None = Form(default=None),
) -> dict[str, object]:
    if file is not None and file.filename:
        raw_bytes = await file.read()
        if not raw_bytes:
            raise HTTPException(status_code=400, detail="Uploaded file is empty.")
        if len(raw_bytes) > 6 * 1024 * 1024:
            raise HTTPException(status_code=400, detail="File exceeds 6 MB limit.")
        try:
            extracted_text, file_type, page_count, table_count, warnings = (
                extract_text_from_bytes(file.filename, raw_bytes)
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except Exception as exc:
            raise HTTPException(
                status_code=400,
                detail=f"Could not read '{file.filename}'. Make sure it is a valid, unencrypted PDF, DOCX, or TXT file.",
            ) from exc

        parsed = parse_resume(
            filename=file.filename,
            raw_text=extracted_text,
            file_type=file_type,
            page_count=page_count,
            docx_table_count=table_count,
            layout_warnings=warnings,
        )
    elif resume_text and resume_text.strip():
        parsed = parse_resume(
            filename="pasted_resume.txt",
            raw_text=resume_text.strip(),
            file_type="text",
        )
    else:
        raise HTTPException(
            status_code=400,
            detail="Please upload a resume file (.pdf, .docx, .txt) or paste resume text.",
        )

    if parsed.word_count < 15 and not parsed.layout_warnings:
        raise HTTPException(
            status_code=400,
            detail="Not enough readable text found in the resume to run an analysis.",
        )

    return analyze_resume(parsed, job_description=job_description)
