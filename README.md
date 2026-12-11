# Resume Ledger

A deterministic, offline resume audit workbench that scores ATS readiness, highlights practical developing areas, flags robotic/AI-sounding clichés, and recommends suitable job roles from your uploaded resume (`.pdf`, `.docx`, or `.txt`).

## Architecture

- **Backend (`backend/`)**: Python + FastAPI
  - `app/parser.py` — Extracts text and layout metadata from PDF, DOCX, and TXT files (`pypdf`, `python-docx`), detects standard resume sections, contact fields, bullet points, and timeline span.
  - `app/taxonomy.py` — Curated skill alias dictionary, plain-spoken cliché replacements, and 16 realistic job role profiles.
  - `app/analyzer.py` — Deterministic 100-point ATS scoring rubric + TF-IDF cosine similarity + weighted skill-overlap role matcher. Zero external LLM API keys required.
- **Frontend (`frontend/`)**: Next.js (App Router) + React + Tailwind CSS
  - Editorial, paper-and-ink workbench layout (`Newsreader` + `IBM Plex Sans` + `IBM Plex Mono`).
  - Proxies `/api/*` requests to the FastAPI backend on `http://127.0.0.1:8000`.

## Running Locally

### 1. Start the FastAPI backend

From `c:\Users\mubar\documind-rag\venv\resume-ledger\backend`:

```powershell
..\..\Scripts\uvicorn.exe app.main:app --reload --port 8000
```

### 2. Start the Next.js frontend

From `c:\Users\mubar\documind-rag\venv\resume-ledger\frontend`:

```powershell
npm run dev
```

Open `http://localhost:3000`.

### 3. Run backend tests

From `c:\Users\mubar\documind-rag\venv\resume-ledger\backend`:

```powershell
..\..\Scripts\python.exe -m unittest discover -s tests -v
```
