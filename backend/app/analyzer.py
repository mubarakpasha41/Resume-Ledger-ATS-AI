"""Deterministic ATS scoring, developing-area diagnostics, tone audit, and role matching."""

from __future__ import annotations

import math
import re
from collections import Counter
from typing import Any
from urllib.parse import quote_plus

import numpy as np

from .parser import ParsedResume
from .taxonomy import (
    CLICHE_REPLACEMENTS,
    KNOWN_SKILLS,
    ROLE_PROFILES,
    SKILL_ALIASES,
    STRONG_VERBS,
    WEAK_OPENERS,
    RoleProfile,
)


METRIC_RE = re.compile(
    r"(?:\b\d+(?:\.\d+)?\s*%|\$\s?\d[\d,]*(?:\.\d+)?[kKmMbB]?|\b\d[\d,]*\s*(?:\+|x|ms|s|sec|mins?|hrs?|hours?|days?|weeks?|months?|users?|customers?|clients?|requests?|reqs|rps|tickets?|endpoints?|pipelines?|models?|engineers?|members?|people)\b)",
    re.I,
)

STOPWORDS: set[str] = {
    "the", "and", "for", "with", "that", "this", "from", "into", "using", "used",
    "across", "within", "over", "under", "via", "per", "all", "are", "was", "were",
    "have", "has", "had", "been", "being", "their", "our", "your", "you", "they",
    "can", "will", "would", "should", "may", "such", "other", "more", "than",
    "well", "also", "who", "what", "when", "where", "which", "while", "during",
    "both", "each", "between", "through", "about", "including", "based", "work",
    "working", "team", "teams", "project", "projects", "role", "responsibilities",
    "experience", "years", "year", "skills", "summary", "education",
}


def _compile_term_pattern(term: str) -> re.Pattern[str]:
    escaped = re.escape(term)
    # Match whole tokens while respecting symbols like C++, C#, Node.js, CI/CD.
    return re.compile(rf"(?<![A-Za-z0-9_]){escaped}(?![A-Za-z0-9_])", re.I)


def extract_skills(text: str) -> list[str]:
    """Extract normalized canonical skills from resume or job description text."""
    found: set[str] = set()
    lowered = text.lower()

    # Check aliases first (case-insensitive except strict handling for 'go').
    for alias, canonical in SKILL_ALIASES.items():
        if alias == "go":
            # Avoid matching English verb 'go' in lowercase prose.
            if re.search(r"(?<![A-Za-z0-9_])Go(?![A-Za-z0-9_])", text) or re.search(
                r"\bgolang\b", lowered
            ):
                found.add("go")
            continue
        if _compile_term_pattern(alias).search(lowered):
            found.add(canonical)

    # Check canonical names directly.
    for skill in KNOWN_SKILLS:
        if skill == "go":
            if re.search(r"(?<![A-Za-z0-9_])Go(?![A-Za-z0-9_])", text) or re.search(
                r"\bgolang\b", lowered
            ):
                found.add("go")
            continue
        if _compile_term_pattern(skill).search(lowered):
            found.add(skill)

    return sorted(found)


def _tokenize_for_tfidf(text: str) -> list[str]:
    tokens = [
        tok
        for tok in re.findall(r"[a-z0-9][a-z0-9+#./-]*", text.lower())
        if len(tok) > 1 and tok not in STOPWORDS
    ]
    bigrams = [f"{tokens[i]} {tokens[i + 1]}" for i in range(len(tokens) - 1)]
    return tokens + bigrams


def _tfidf_cosine_similarities(query_text: str, corpus_texts: list[str]) -> list[float]:
    """Compute TF-IDF cosine similarity between query_text and each corpus document."""
    docs_tokens = [_tokenize_for_tfidf(query_text)] + [
        _tokenize_for_tfidf(doc) for doc in corpus_texts
    ]
    n_docs = len(docs_tokens)
    df: Counter[str] = Counter()
    for toks in docs_tokens:
        df.update(set(toks))

    vocab = {term: idx for idx, term in enumerate(df.keys())}
    if not vocab:
        return [0.0 for _ in corpus_texts]

    idf = np.zeros(len(vocab), dtype=np.float64)
    for term, idx in vocab.items():
        idf[idx] = math.log((n_docs + 1) / (df[term] + 1)) + 1.0

    def vectorize(toks: list[str]) -> np.ndarray:
        vec = np.zeros(len(vocab), dtype=np.float64)
        counts = Counter(toks)
        total = max(1, len(toks))
        for term, cnt in counts.items():
            idx = vocab.get(term)
            if idx is not None:
                vec[idx] = (1.0 + math.log(cnt)) * idf[idx] / math.sqrt(total)
        norm = np.linalg.norm(vec)
        return vec / norm if norm > 0 else vec

    q_vec = vectorize(docs_tokens[0])
    sims: list[float] = []
    for doc_toks in docs_tokens[1:]:
        d_vec = vectorize(doc_toks)
        sim = float(np.dot(q_vec, d_vec))
        sims.append(max(0.0, min(1.0, sim)))
    return sims


def _detect_tone_flags(parsed: ParsedResume) -> list[dict[str, str]]:
    """Flag robotic/AI clichés and weak passive bullet openers with plain-English fixes."""
    flags: list[dict[str, str]] = []
    seen_keys: set[tuple[str, str]] = set()
    lines = [ln.strip() for ln in parsed.raw_text.splitlines() if ln.strip()]

    for ln in lines:
        lowered = ln.lower()
        for phrase, suggestion in CLICHE_REPLACEMENTS.items():
            if _compile_term_pattern(phrase).search(lowered):
                key = ("ai_cliche", phrase)
                if key not in seen_keys:
                    seen_keys.add(key)
                    flags.append(
                        {
                            "phrase": phrase,
                            "category": "ai_cliche",
                            "excerpt": ln[:180] + ("..." if len(ln) > 180 else ""),
                            "plain_alternative": suggestion,
                        }
                    )

    for bullet in parsed.experience_bullets:
        lowered = bullet.lower().strip()
        for opener in WEAK_OPENERS:
            if lowered.startswith(opener):
                key = ("passive_opener", bullet[:45].lower())
                if key not in seen_keys:
                    seen_keys.add(key)
                    flags.append(
                        {
                            "phrase": opener,
                            "category": "passive_opener",
                            "excerpt": bullet[:180] + ("..." if len(bullet) > 180 else ""),
                            "plain_alternative": (
                                "Start directly with what you built, fixed, analyzed, or shipped "
                                "(e.g., 'Built...', 'Reduced...', 'Automated...')."
                            ),
                        }
                    )
                break

    return flags[:12]


def _seniority_alignment(years: float, role: RoleProfile) -> tuple[float, str]:
    if years == 0.0:
        if role.min_years <= 0.5:
            return 0.78, "Entry / Early-career aligned"
        return 0.45, f"Typically asks for {role.min_years:.0f}+ yrs (stretch role)"

    if role.min_years <= years <= role.max_years:
        return 1.0, "Matches typical experience range"
    if years < role.min_years:
        gap = role.min_years - years
        score = max(0.35, 1.0 - 0.28 * gap)
        return score, f"Slightly early ({years:g} yrs vs ~{role.min_years:g}+ yrs typical)"
    return 0.85, f"Seniority exceeds baseline ({years:g} yrs)"


def _build_job_links(title: str, matched_skills: list[str]) -> list[dict[str, str]]:
    """Build direct job-board search URLs tailored to the matched role and top skills."""
    skill_suffix = " ".join(matched_skills[:2])
    targeted_query = f"{title} {skill_suffix}".strip()
    return [
        {
            "platform": "LinkedIn",
            "label": "LinkedIn Jobs",
            "url": f"https://www.linkedin.com/jobs/search/?keywords={quote_plus(targeted_query)}",
        },
        {
            "platform": "Indeed",
            "label": "Indeed",
            "url": f"https://www.indeed.com/jobs?q={quote_plus(targeted_query)}",
        },
        {
            "platform": "Glassdoor",
            "label": "Glassdoor",
            "url": f"https://www.glassdoor.com/Job/jobs.htm?sc.keyword={quote_plus(title)}",
        },
        {
            "platform": "Wellfound",
            "label": "Wellfound",
            "url": f"https://wellfound.com/jobs?q={quote_plus(title)}",
        },
    ]


def _match_roles(parsed: ParsedResume, skills: list[str]) -> list[dict[str, Any]]:
    skill_set = set(skills)
    corpus_texts = [role.corpus_text for role in ROLE_PROFILES]
    tfidf_sims = _tfidf_cosine_similarities(parsed.raw_text, corpus_texts)

    # Rescale TF-IDF similarities relative to realistic resume-to-taxonomy range.
    max_sim = max(tfidf_sims) if tfidf_sims else 0.0
    results: list[dict[str, Any]] = []

    for role, raw_sim in zip(ROLE_PROFILES, tfidf_sims):
        core_matched = [s for s in role.core_skills if s in skill_set]
        sec_matched = [s for s in role.secondary_skills if s in skill_set]
        missing_core = [s for s in role.core_skills if s not in skill_set]
        missing_sec = [s for s in role.secondary_skills if s not in skill_set]

        total_weight = (len(role.core_skills) * 2.0) + len(role.secondary_skills)
        earned_weight = (len(core_matched) * 2.0) + len(sec_matched)
        skill_ratio = earned_weight / total_weight if total_weight > 0 else 0.0

        norm_sim = min(1.0, raw_sim / max(0.28, max_sim)) if raw_sim > 0 else 0.0
        exp_score, seniority_label = _seniority_alignment(
            parsed.estimated_years_experience, role
        )

        # Weighted blend: concrete skill evidence (60%) + TF-IDF context (25%) + seniority (15%).
        fit_score = round((0.60 * skill_ratio + 0.25 * norm_sim + 0.15 * exp_score) * 100)
        fit_score = max(5, min(98, fit_score))

        if fit_score >= 68:
            fit_band = "Strong Fit"
        elif fit_score >= 46:
            fit_band = "Good Fit"
        else:
            fit_band = "Developing Fit"

        matched_all = core_matched + sec_matched
        if matched_all:
            top_matched = ", ".join(matched_all[:4])
            if missing_core:
                rationale = (
                    f"Matches {len(core_matched)}/{len(role.core_skills)} core skills ({top_matched}). "
                    f"Adding {missing_core[0]}"
                    + (f" and {missing_core[1]}" if len(missing_core) > 1 else "")
                    + " would make this a stronger target."
                )
            else:
                rationale = (
                    f"Covers all core skills for this track ({top_matched}) with relevant context across your experience."
                )
        else:
            rationale = (
                "Low direct keyword overlap so far; relevant only if you plan to pivot and build the core stack listed."
            )

        results.append(
            {
                "id": role.id,
                "title": role.title,
                "category": role.category,
                "summary": role.summary,
                "fit_score": fit_score,
                "fit_band": fit_band,
                "seniority_alignment": seniority_label,
                "matched_skills": matched_all,
                "missing_core_skills": missing_core,
                "missing_nice_to_have": missing_sec[:5],
                "rationale": rationale,
                "job_links": _build_job_links(role.title, matched_all),
            }
        )

    results.sort(key=lambda r: (r["fit_score"], len(r["matched_skills"])), reverse=True)
    return results[:6]


def _analyze_job_description(resume_text: str, resume_skills: list[str], jd_text: str) -> dict[str, Any]:
    jd_skills = extract_skills(jd_text)
    resume_set = set(resume_skills)
    matched = [s for s in jd_skills if s in resume_set]
    missing = [s for s in jd_skills if s not in resume_set]

    sim = _tfidf_cosine_similarities(resume_text, [jd_text])[0]
    skill_cov = len(matched) / len(jd_skills) if jd_skills else sim
    blended = round((0.65 * skill_cov + 0.35 * min(1.0, sim / 0.42)) * 100)
    blended = max(0, min(100, blended))

    if jd_skills:
        summary = (
            f"Your resume covers {len(matched)} of {len(jd_skills)} recognized technical/domain skills in the job post."
        )
    else:
        summary = "Compared overall text overlap against the pasted job description."

    return {
        "match_score": blended,
        "matched_keywords": matched,
        "missing_keywords": missing,
        "summary": summary,
    }


def analyze_resume(parsed: ParsedResume, job_description: str | None = None) -> dict[str, Any]:
    """Run full deterministic ATS audit, developing-area review, and role recommendations."""
    skills = extract_skills(parsed.raw_text)
    tone_flags = _detect_tone_flags(parsed)
    roles = _match_roles(parsed, skills)
    jd_clean = (job_description or "").strip()
    jd_comparison = (
        _analyze_job_description(parsed.raw_text, skills, jd_clean) if jd_clean else None
    )

    # 1. Contact & Parsing Hygiene (max 20)
    contact_pts = 0
    if parsed.email:
        contact_pts += 5
    if parsed.phone:
        contact_pts += 4
    if parsed.linkedin or parsed.github or parsed.other_links:
        contact_pts += 3
    if not parsed.layout_warnings:
        contact_pts += 5
    else:
        contact_pts += max(1, 5 - 2 * len(parsed.layout_warnings))

    if 250 <= parsed.word_count <= 1100:
        contact_pts += 3
    elif 150 <= parsed.word_count <= 1400:
        contact_pts += 2
    else:
        contact_pts += 0
    contact_pts = min(20, contact_pts)

    # 2. Structure & Sections (max 20)
    secs = set(parsed.sections.keys())
    struct_pts = 0
    if "experience" in secs or "projects" in secs:
        struct_pts += 8
    if "skills" in secs:
        struct_pts += 5
    if "education" in secs:
        struct_pts += 4
    if "summary" in secs:
        struct_pts += 3
    struct_pts = min(20, struct_pts)

    # 3. Impact & Evidence (max 25)
    exp_bullets = parsed.experience_bullets or parsed.bullets
    quantified_bullets = [b for b in exp_bullets if METRIC_RE.search(b)]
    strong_verb_bullets = [
        b for b in exp_bullets if b.split() and b.split()[0].lower().strip(",.") in STRONG_VERBS
    ]

    if exp_bullets:
        quant_ratio = len(quantified_bullets) / len(exp_bullets)
        verb_ratio = len(strong_verb_bullets) / len(exp_bullets)
        impact_pts = round(min(15.0, quant_ratio * 22.0) + min(10.0, verb_ratio * 13.0))
    else:
        impact_pts = 4
    impact_pts = max(0, min(25, impact_pts))

    # 4. Keyword & Skill Coverage (max 25)
    if jd_comparison:
        keyword_pts = round((jd_comparison["match_score"] / 100.0) * 25.0)
    else:
        top_role_score = roles[0]["fit_score"] if roles else 0
        skill_depth_bonus = min(8, len(skills) * 0.8)
        keyword_pts = round(min(17.0, (top_role_score / 100.0) * 20.0) + skill_depth_bonus)
    keyword_pts = max(0, min(25, keyword_pts))

    # 5. Clarity & Human Tone (max 10)
    clarity_pts = 10
    cliche_count = sum(1 for f in tone_flags if f["category"] == "ai_cliche")
    passive_count = sum(1 for f in tone_flags if f["category"] == "passive_opener")
    clarity_pts -= min(4, cliche_count * 1.5)
    clarity_pts -= min(3, passive_count)

    if exp_bullets:
        avg_words = sum(len(b.split()) for b in exp_bullets) / len(exp_bullets)
        if avg_words > 36 or avg_words < 7:
            clarity_pts -= 2
    if parsed.date_formats_found == 0 and "experience" in secs:
        clarity_pts -= 1
    clarity_pts = max(0, round(clarity_pts))

    ats_score = contact_pts + struct_pts + impact_pts + keyword_pts + clarity_pts
    ats_score = max(0, min(100, ats_score))

    if ats_score >= 82:
        score_label = "Strong ATS Readiness"
    elif ats_score >= 65:
        score_label = "Competitive — Worth Tightening"
    elif ats_score >= 48:
        score_label = "Needs Structural & Evidence Work"
    else:
        score_label = "High Risk of ATS Filtering"

    # Build grounded, plain-spoken Developing Areas list.
    developing_areas: list[dict[str, str]] = []

    for warn in parsed.layout_warnings:
        developing_areas.append(
            {
                "priority": "high",
                "title": "ATS parsing / layout risk",
                "evidence": f"Detected in {parsed.filename} ({parsed.file_type.upper()}, {parsed.page_count} page(s)).",
                "action": warn + " Switch to a single-column layout using standard headings.",
            }
        )

    if not parsed.email or not parsed.phone:
        missing_c = [lbl for lbl, val in [("email", parsed.email), ("phone number", parsed.phone)] if not val]
        developing_areas.append(
            {
                "priority": "high",
                "title": "Missing contact details",
                "evidence": f"Could not find: {', '.join(missing_c)}.",
                "action": "Place your email and phone number as plain text in the document body (not inside a PDF header graphic).",
            }
        )

    missing_sections = [s for s in ("experience", "skills", "education") if s not in secs]
    if missing_sections:
        developing_areas.append(
            {
                "priority": "high",
                "title": "Standard ATS section headings missing",
                "evidence": f"No clear section header detected for: {', '.join(s.title() for s in missing_sections)}.",
                "action": "Use plain, predictable headings ('Experience', 'Skills', 'Education') instead of creative labels like 'My Journey' or 'Toolbox'.",
            }
        )

    if exp_bullets:
        q_pct = round((len(quantified_bullets) / len(exp_bullets)) * 100)
        if q_pct < 45:
            developing_areas.append(
                {
                    "priority": "high",
                    "title": "Experience bullets lack measurable outcomes",
                    "evidence": f"Only {len(quantified_bullets)} of {len(exp_bullets)} bullets ({q_pct}%) include numbers, percentages, or scale.",
                    "action": (
                        "Add concrete scope to your bullets: latency reduced, hours saved per week, "
                        "dataset size, team size, test coverage, or user count."
                    ),
                }
            )
    else:
        developing_areas.append(
            {
                "priority": "high",
                "title": "No clear bullet points in Experience or Projects",
                "evidence": "Experience text appears as dense paragraphs or could not be segmented into bullets.",
                "action": "Break each role or project into 3–5 concise single-sentence bullets starting with a direct action verb.",
            }
        )

    if jd_comparison and jd_comparison["missing_keywords"]:
        missing_jd = ", ".join(jd_comparison["missing_keywords"][:7])
        developing_areas.append(
            {
                "priority": "high" if len(jd_comparison["missing_keywords"]) >= 4 else "medium",
                "title": "Missing keywords from target job description",
                "evidence": f"JD match is {jd_comparison['match_score']}%. Missing terms: {missing_jd}.",
                "action": "Only add missing terms you genuinely have hands-on experience with, and show where you used them inside a project or job bullet.",
            }
        )
    elif roles and roles[0]["missing_core_skills"]:
        top_role = roles[0]
        developing_areas.append(
            {
                "priority": "medium",
                "title": f"Skill gaps for your closest role ({top_role['title']})",
                "evidence": f"Missing core skills: {', '.join(top_role['missing_core_skills'][:5])}.",
                "action": (
                    f"To raise your competitiveness for {top_role['title']}, build or document experience with "
                    f"{', '.join(top_role['missing_core_skills'][:3])}."
                ),
            }
        )

    if cliche_count > 0 or passive_count > 0:
        examples = ", ".join(f"'{f['phrase']}'" for f in tone_flags[:4])
        developing_areas.append(
            {
                "priority": "medium",
                "title": "Generic or AI-sounding phrasing detected",
                "evidence": f"Found {len(tone_flags)} phrase(s) that read like filler or passive templates ({examples}).",
                "action": "Replace inflated adjectives with plain verbs and specific artifacts (what you built, changed, or measured). See the Tone Audit below.",
            }
        )

    if parsed.word_count < 250:
        developing_areas.append(
            {
                "priority": "medium",
                "title": "Resume is unusually brief",
                "evidence": f"Extracted {parsed.word_count} words.",
                "action": "Expand your project or work descriptions with stack details, architecture choices, and outcomes (aim for 350–750 words for 1 page).",
            }
        )
    elif parsed.word_count > 1100:
        developing_areas.append(
            {
                "priority": "low",
                "title": "Resume may be over-long for a quick screen",
                "evidence": f"Extracted {parsed.word_count} words across {parsed.page_count} page(s).",
                "action": "Trim older coursework or repetitive bullets so your strongest, most recent work sits in the top half of page 1.",
            }
        )

    if not (parsed.linkedin or parsed.github or parsed.other_links):
        developing_areas.append(
            {
                "priority": "low",
                "title": "No portfolio, GitHub, or LinkedIn link found",
                "evidence": "Zero external profile URLs extracted.",
                "action": "Include a clean LinkedIn URL and (for technical/design roles) a GitHub or portfolio link.",
            }
        )

    score_breakdown = [
        {
            "key": "contact_and_parsing",
            "label": "Contact & Parsing Hygiene",
            "earned": contact_pts,
            "max": 20,
            "note": (
                "Clean extraction and contact details found."
                if contact_pts >= 16
                else "Missing contact fields, risky layout, or atypical word count."
            ),
        },
        {
            "key": "structure_and_sections",
            "label": "Section Structure",
            "earned": struct_pts,
            "max": 20,
            "note": f"Detected sections: {', '.join(s.title() for s in parsed.sections.keys() if s != 'header') or 'None'}.",
        },
        {
            "key": "impact_and_evidence",
            "label": "Measurable Impact",
            "earned": impact_pts,
            "max": 25,
            "note": (
                f"{len(quantified_bullets)}/{len(exp_bullets)} bullets show metrics; "
                f"{len(strong_verb_bullets)}/{len(exp_bullets)} open with direct action verbs."
                if exp_bullets
                else "No structured experience bullets found."
            ),
        },
        {
            "key": "keyword_coverage",
            "label": "Skill & Keyword Density",
            "earned": keyword_pts,
            "max": 25,
            "note": (
                f"Scored against pasted job description ({jd_comparison['match_score']}% match)."
                if jd_comparison
                else f"{len(skills)} recognized domain skills matched against role benchmarks."
            ),
        },
        {
            "key": "clarity_and_tone",
            "label": "Human Tone & Clarity",
            "earned": clarity_pts,
            "max": 10,
            "note": (
                "Direct, plain-spoken phrasing."
                if not tone_flags
                else f"Flagged {len(tone_flags)} cliché or passive phrasing item(s)."
            ),
        },
    ]

    return {
        "ats_score": ats_score,
        "score_label": score_label,
        "score_breakdown": score_breakdown,
        "parsed_summary": {
            "filename": parsed.filename,
            "file_type": parsed.file_type,
            "page_count": parsed.page_count,
            "word_count": parsed.word_count,
            "estimated_years_experience": parsed.estimated_years_experience,
            "contact": {
                "email": parsed.email,
                "phone": parsed.phone,
                "linkedin": parsed.linkedin,
                "github": parsed.github,
                "other_links": parsed.other_links,
            },
            "sections_detected": [s for s in parsed.sections.keys() if s != "header"],
            "bullet_count": len(exp_bullets),
            "quantified_bullet_count": len(quantified_bullets),
            "layout_warnings": parsed.layout_warnings,
        },
        "extracted_skills": skills,
        "tone_flags": tone_flags,
        "developing_areas": developing_areas,
        "recommended_roles": roles,
        "jd_comparison": jd_comparison,
    }
