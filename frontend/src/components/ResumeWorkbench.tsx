"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Briefcase,
  CheckCircle2,
  ExternalLink,
  FileText,
  Printer,
  RotateCcw,
  Upload,
  Volume2,
  XCircle,
} from "lucide-react";
import VoiceBriefingBar from "@/components/VoiceBriefingBar";
import type { AnalysisReport, DevelopingArea, RoleRecommendation } from "@/types/report";

type InputMode = "file" | "text";
type ReportTab = "developing" | "roles" | "tone";

const PRIORITY_STYLES: Record<
  DevelopingArea["priority"],
  { label: string; badge: string; border: string }
> = {
  high: {
    label: "Fix first",
    badge: "bg-rose-50 text-rose-900 border-rose-200",
    border: "border-l-rose-600",
  },
  medium: {
    label: "Strengthen next",
    badge: "bg-amber-50 text-amber-900 border-amber-200",
    border: "border-l-amber-500",
  },
  low: {
    label: "Polish",
    badge: "bg-sky-50 text-sky-900 border-sky-200",
    border: "border-l-sky-600",
  },
};

const FIT_BAND_STYLES: Record<RoleRecommendation["fit_band"], string> = {
  "Strong Fit": "bg-emerald-50 text-emerald-900 border-emerald-200",
  "Good Fit": "bg-amber-50 text-amber-900 border-amber-200",
  "Developing Fit": "bg-slate-100 text-slate-700 border-slate-300",
};

const DIMENSION_COLORS: Record<string, string> = {
  contact_and_parsing: "bg-blue-600",
  structure_and_sections: "bg-teal-600",
  impact_and_evidence: "bg-emerald-600",
  keyword_coverage: "bg-amber-600",
  clarity_and_tone: "bg-rose-600",
};

const CATEGORY_BADGE_COLORS: Record<string, string> = {
  "Software Engineering": "border-blue-200 bg-blue-50 text-blue-900",
  "Data & Analytics": "border-teal-200 bg-teal-50 text-teal-900",
  "Infrastructure & Cloud": "border-amber-200 bg-amber-50 text-amber-900",
  "Product & Design": "border-rose-200 bg-rose-50 text-rose-900",
  Security: "border-emerald-200 bg-emerald-50 text-emerald-900",
  "Quality & Reliability": "border-indigo-200 bg-indigo-50 text-indigo-900",
  "Business & Operations": "border-stone-300 bg-stone-100 text-stone-800",
};

function scoreColorClass(score: number): string {
  if (score >= 82) return "text-emerald-700";
  if (score >= 65) return "text-amber-700";
  return "text-rose-700";
}

function useAnimatedNumber(target: number | null, durationMs = 580): number {
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    if (target === null) {
      setDisplay(0);
      return;
    }
    let rafId = 0;
    const start = performance.now();

    const tick = (now: number) => {
      const elapsed = now - start;
      const progress = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(target * eased));
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [target, durationMs]);

  return display;
}

export default function ResumeWorkbench() {
  const [inputMode, setInputMode] = useState<InputMode>("file");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [resumeText, setResumeText] = useState<string>("");
  const [jobDescription, setJobDescription] = useState<string>("");
  const [isDragging, setIsDragging] = useState(false);

  const [loading, setLoading] = useState(false);
  const [loadingPhase, setLoadingPhase] = useState<string>("Analyzing resume...");
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<AnalysisReport | null>(null);
  const [activeTab, setActiveTab] = useState<ReportTab>("developing");
  const [roleCategoryFilter, setRoleCategoryFilter] = useState<string>("All");
  const [auditRunKey, setAuditRunKey] = useState(0);
  const [autoSpeak, setAutoSpeak] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const workbenchRef = useRef<HTMLElement | null>(null);
  const animatedScore = useAnimatedNumber(report ? report.ats_score : null);

  const hasInputReady =
    (inputMode === "file" && selectedFile !== null) ||
    (inputMode === "text" && resumeText.trim().length > 0);

  const currentStep = useMemo(() => {
    if (!report) return hasInputReady ? 2 : 1;
    if (activeTab === "roles") return 4;
    return 3;
  }, [report, hasInputReady, activeTab]);

  const roleCategories = useMemo(() => {
    if (!report) return ["All"];
    const unique = Array.from(new Set(report.recommended_roles.map((r) => r.category)));
    return ["All", ...unique];
  }, [report]);

  const filteredRoles = useMemo(() => {
    if (!report) return [];
    if (roleCategoryFilter === "All") return report.recommended_roles;
    return report.recommended_roles.filter((r) => r.category === roleCategoryFilter);
  }, [report, roleCategoryFilter]);

  async function runAudit(overrideText?: string, forceTextMode = false) {
    setError(null);
    const useTextMode = forceTextMode || inputMode === "text";
    const textPayload = overrideText ?? resumeText;

    if (!useTextMode && !selectedFile) {
      setError("Choose a .pdf, .docx, or .txt resume file first.");
      return;
    }
    if (useTextMode && !textPayload.trim()) {
      setError("Paste your resume text before running the audit.");
      return;
    }

    const formData = new FormData();
    if (!useTextMode && selectedFile) {
      formData.append("file", selectedFile);
    } else {
      formData.append("resume_text", textPayload);
    }
    if (jobDescription.trim()) {
      formData.append("job_description", jobDescription.trim());
    }

    setLoading(true);
    setLoadingPhase("Extracting structure & parsing sections...");
    const phaseTimer = window.setTimeout(() => {
      setLoadingPhase("Scoring ATS signals & matching live job roles...");
    }, 320);

    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.detail || "Could not analyze resume.");
      }
      setReport(data as AnalysisReport);
      setRoleCategoryFilter("All");
      setActiveTab("developing");
      setAuditRunKey((k) => k + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to reach analysis service.");
    } finally {
      window.clearTimeout(phaseTimer);
      setLoading(false);
    }
  }

  async function handleLoadSample() {
    setError(null);
    setLoading(true);
    setLoadingPhase("Loading sample resume...");
    try {
      const res = await fetch("/api/sample-resume");
      const data = await res.json();
      if (!res.ok || !data?.resume_text) {
        throw new Error("Could not load sample resume.");
      }
      setInputMode("text");
      setSelectedFile(null);
      setResumeText(data.resume_text);
      await runAudit(data.resume_text, true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load sample resume.");
      setLoading(false);
    }
  }

  function handleReset() {
    setReport(null);
    setSelectedFile(null);
    setResumeText("");
    setJobDescription("");
    setError(null);
    setRoleCategoryFilter("All");
    setActiveTab("developing");
  }

  function handleFilePick(file: File | undefined) {
    if (!file) return;
    setSelectedFile(file);
    setError(null);
  }

  const ringRadius = 38;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset =
    ringCircumference - ((report ? animatedScore : 0) / 100) * ringCircumference;

  const scoreGradientId =
    report && report.ats_score >= 82
      ? "scoreGradStrong"
      : report && report.ats_score >= 65
      ? "scoreGradMid"
      : "scoreGradWarn";

  return (
    <div className="relative min-h-screen text-ink">
      {/* Fixed Real-World Photographic Background + Warm Paper Veil */}
      <div className="pointer-events-none fixed inset-0 z-0 no-print">
        <img
          src="/images/page-bg.jpg"
          alt=""
          className="h-full w-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-[#f6f4ef]/78 backdrop-blur-[1px]" />
      </div>

      <div className="relative z-10">
      {/* Colorful Top Accent Ribbon */}
      <div className="h-1.5 w-full animate-gradient-ribbon no-print" />

      {/* Masthead */}
      <header className="border-b border-hairline bg-white/92 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-8">
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-7 w-7 items-center justify-center bg-ink font-serif text-sm font-semibold text-stone-50">
                RL
              </span>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-ink">
                Resume Ledger
              </h1>
            </div>
            <p className="text-sm text-zinc-600">
              ATS audit, developing areas &amp; live role openings
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 no-print">
            <button
              type="button"
              onClick={() => setAutoSpeak((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 border px-2.5 py-1 font-mono text-xs transition-colors ${
                autoSpeak
                  ? "border-teal-700 bg-teal-700 text-white"
                  : "border-hairline bg-white text-zinc-700 hover:border-teal-500 hover:text-teal-900"
              }`}
              title="Automatically read audit summary aloud when analysis finishes"
            >
              <Volume2 className="h-3.5 w-3.5" strokeWidth={1.75} />
              {autoSpeak ? "Voice Sayer: Auto On" : "Voice Sayer: Ready"}
            </button>
            <span className="inline-flex items-center gap-1.5 border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-mono text-xs text-emerald-900">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 animate-pulse" />
              Offline NLP · Zero LLM Filler
            </span>
            {report && (
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 border border-hairline bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-400 hover:text-ink"
              >
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
                New audit
              </button>
            )}
          </div>
        </div>

        {/* Interactive Motion Flow Stepper */}
        <div className="border-t border-hairline bg-paper/70 no-print">
          <div className="mx-auto grid max-w-6xl grid-cols-2 gap-px bg-hairline sm:grid-cols-4">
            {[
              { step: 1, label: "Upload or Paste", accent: "bg-blue-600", targetTab: null },
              { step: 2, label: "ATS Extraction", accent: "bg-teal-600", targetTab: null },
              {
                step: 3,
                label: "Developing Areas",
                accent: "bg-amber-600",
                targetTab: "developing" as ReportTab,
              },
              {
                step: 4,
                label: "Suitable Jobs & Links",
                accent: "bg-emerald-600",
                targetTab: "roles" as ReportTab,
              },
            ].map((item) => {
              const isCurrent = currentStep === item.step;
              const isCompleted = currentStep > item.step || Boolean(report);
              const clickable = Boolean(report && item.targetTab);

              return (
                <button
                  key={item.step}
                  type="button"
                  disabled={!clickable}
                  onClick={() => {
                    if (clickable && item.targetTab) setActiveTab(item.targetTab);
                  }}
                  className={`relative flex items-center justify-between px-4 py-2.5 text-left text-xs transition-all duration-200 ${
                    isCurrent
                      ? "bg-white font-semibold text-ink"
                      : isCompleted
                      ? "bg-paper text-zinc-800 hover:bg-white"
                      : "bg-paper text-zinc-500"
                  } ${clickable ? "cursor-pointer" : "cursor-default"}`}
                >
                  {isCurrent && (
                    <span className={`absolute bottom-0 left-0 right-0 h-0.5 ${item.accent}`} />
                  )}
                  <span className="flex items-center gap-2">
                    <span
                      className={`inline-flex h-5 w-5 items-center justify-center border font-mono text-[11px] transition-colors ${
                        isCurrent
                          ? `border-transparent ${item.accent} text-white`
                          : isCompleted
                          ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                          : "border-zinc-300 bg-white text-zinc-500"
                      }`}
                    >
                      0{item.step}
                    </span>
                    <span>{item.label}</span>
                  </span>
                  {clickable && (
                    <ArrowRight className="h-3.5 w-3.5 text-zinc-400" strokeWidth={1.5} />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Real-World Establishing Hero Showcase (shown before first audit) */}
      {!report && (
        <section className="relative overflow-hidden border-b border-hairline bg-white/88 backdrop-blur-sm animate-ledger-enter no-print">
          {/* Soft Daylight Ambient Color Wash */}
          <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-teal-100/60 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 left-1/3 h-72 w-72 rounded-full bg-amber-100/60 blur-3xl" />

          <div className="relative mx-auto max-w-6xl px-5 py-8 sm:px-8">
            <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
              <div className="space-y-4 lg:col-span-6">
                <div className="flex flex-wrap gap-2">
                  <span className="border border-blue-200 bg-blue-50 px-2.5 py-0.5 font-mono text-[11px] font-medium text-blue-900">
                    ATS Parsing
                  </span>
                  <span className="border border-amber-200 bg-amber-50 px-2.5 py-0.5 font-mono text-[11px] font-medium text-amber-900">
                    Skill Gap Audit
                  </span>
                  <span className="border border-rose-200 bg-rose-50 px-2.5 py-0.5 font-mono text-[11px] font-medium text-rose-900">
                    Human Tone Filter
                  </span>
                  <span className="border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-mono text-[11px] font-medium text-emerald-900">
                    Live Job Openings
                  </span>
                </div>

                <h2 className="font-serif text-3xl font-medium leading-tight text-ink sm:text-4xl">
                  Built for real hiring desks,{" "}
                  <span className="underline decoration-amber-500/70 decoration-2 underline-offset-4">
                    not robotic templates.
                  </span>
                </h2>

                <p className="text-sm leading-relaxed text-zinc-600 sm:text-base">
                  Upload your resume to inspect how applicant tracking systems parse your
                  layout, uncover concrete developing areas, remove AI-sounding buzzwords,
                  and jump straight into live openings matched to your actual skills.
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      workbenchRef.current?.scrollIntoView({ behavior: "smooth" })
                    }
                    className="inline-flex items-center gap-2 bg-ink px-4 py-2.5 text-sm font-medium text-stone-50 transition-all duration-200 hover:-translate-y-0.5 hover:bg-zinc-800 hover:shadow-md"
                  >
                    Upload Resume
                    <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
                  </button>
                  <button
                    type="button"
                    onClick={handleLoadSample}
                    disabled={loading}
                    className="inline-flex items-center gap-2 border border-hairline bg-paper px-4 py-2.5 text-sm font-medium text-ink transition-all duration-200 hover:-translate-y-0.5 hover:border-zinc-400 hover:bg-white disabled:opacity-50"
                  >
                    Try Sample Audit
                  </button>
                </div>
              </div>

              {/* Establishing Office Photograph with Floating Real-World Callouts */}
              <div className="relative lg:col-span-6">
                <div className="overflow-hidden border border-hairline bg-paper p-2 shadow-sm">
                  <div className="overflow-hidden">
                    <img
                      src="/images/office-establishing.jpg"
                      alt="Collaborative modern engineering and design office workspace in natural daylight"
                      className="h-64 w-full object-cover object-center transition-transform duration-700 hover:scale-105 sm:h-72"
                    />
                  </div>
                </div>

                {/* Floating Highlight Card 1 */}
                <div className="animate-float-gentle absolute -bottom-3 left-4 hidden border border-teal-200 bg-white/95 px-3.5 py-2 shadow-md backdrop-blur-sm sm:block">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-teal-600" />
                    <span className="font-mono text-xs font-semibold text-ink">
                      16 Career Tracks
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-zinc-500">
                    Weighted skills + TF-IDF role matching
                  </p>
                </div>

                {/* Floating Highlight Card 2 */}
                <div className="animate-float-delayed absolute -top-3 right-4 hidden border border-amber-200 bg-white/95 px-3.5 py-2 shadow-md backdrop-blur-sm sm:block">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                    <span className="font-mono text-xs font-semibold text-ink">
                      Live Job Boards
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-zinc-500">
                    LinkedIn · Indeed · Glassdoor · Wellfound
                  </p>
                </div>
              </div>
            </div>

            {/* 3-Photo Real-World Workflow Strip */}
            <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
              {[
                {
                  step: "01 · Parse & Hygiene",
                  title: "Clean single-column extraction",
                  desc: "Detects multi-column PDF traps, DOCX layout tables, contact gaps, and section headers.",
                  img: "/images/desk-hero.jpg",
                  alt: "Printed single-column resume on wooden desk",
                  topBorder: "border-t-blue-600",
                  tagColor: "text-blue-800",
                },
                {
                  step: "02 · Margin Review",
                  title: "Measurable impact & tone check",
                  desc: "Counts quantified outcomes and flags generic AI filler like 'spearheaded' or 'synergy'.",
                  img: "/images/audit-detail.jpg",
                  alt: "Close-up of printed resume with handwritten review marks",
                  topBorder: "border-t-amber-600",
                  tagColor: "text-amber-800",
                },
                {
                  step: "03 · Target & Apply",
                  title: "Direct openings for your stack",
                  desc: "Shows exact skill gaps per role and links directly to matching job board searches.",
                  img: "/images/career-workspace.jpg",
                  alt: "Candidate reviewing career notes and laptop by sunlit window",
                  topBorder: "border-t-emerald-600",
                  tagColor: "text-emerald-800",
                },
              ].map((card, idx) => (
                <div
                  key={card.step}
                  style={{ animationDelay: `${idx * 90}ms` }}
                  className={`group overflow-hidden border border-hairline border-t-4 ${card.topBorder} bg-paper transition-all duration-300 hover:-translate-y-1 hover:bg-white hover:shadow-md animate-ledger-enter`}
                >
                  <div className="overflow-hidden">
                    <img
                      src={card.img}
                      alt={card.alt}
                      className="h-32 w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  </div>
                  <div className="p-3.5">
                    <p className={`font-mono text-[11px] font-semibold ${card.tagColor}`}>
                      {card.step}
                    </p>
                    <h3 className="mt-1 font-serif text-base font-medium text-ink">
                      {card.title}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-zinc-600">
                      {card.desc}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Main Two-Column Workbench */}
      <main
        ref={workbenchRef}
        className="mx-auto grid max-w-6xl grid-cols-1 gap-6 px-5 py-7 sm:px-8 lg:grid-cols-12"
      >
        {/* Left Column: Input + ATS Extraction View */}
        <section className="space-y-5 lg:col-span-5 no-print">
          <div className="border border-hairline border-t-4 border-t-blue-600 bg-white p-5 shadow-sm">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h2 className="font-serif text-lg font-medium text-ink">
                1. Resume Input
              </h2>
              <button
                type="button"
                onClick={handleLoadSample}
                disabled={loading}
                className="font-mono text-xs text-blue-700 underline decoration-blue-300 underline-offset-4 transition-colors hover:text-blue-900 disabled:opacity-50"
              >
                Load sample resume
              </button>
            </div>

            {/* Mode Switch */}
            <div className="mb-4 grid grid-cols-2 border border-hairline bg-paper p-1 text-xs font-medium">
              <button
                type="button"
                onClick={() => setInputMode("file")}
                className={`py-1.5 transition-all duration-200 ${
                  inputMode === "file"
                    ? "bg-white text-ink shadow-sm"
                    : "text-zinc-600 hover:text-ink"
                }`}
              >
                Upload File
              </button>
              <button
                type="button"
                onClick={() => setInputMode("text")}
                className={`py-1.5 transition-all duration-200 ${
                  inputMode === "text"
                    ? "bg-white text-ink shadow-sm"
                    : "text-zinc-600 hover:text-ink"
                }`}
              >
                Paste Text
              </button>
            </div>

            {inputMode === "file" ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  handleFilePick(e.dataTransfer.files?.[0]);
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`cursor-pointer border border-dashed px-4 py-7 text-center transition-all duration-200 ${
                  isDragging
                    ? "scale-[0.99] border-blue-600 bg-blue-50/50"
                    : "border-zinc-300 bg-paper hover:border-blue-500 hover:bg-white"
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.docx,.txt,.md"
                  className="hidden"
                  onChange={(e) => handleFilePick(e.target.files?.[0])}
                />
                <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-blue-50 text-blue-700">
                  <Upload className="h-5 w-5" strokeWidth={1.75} />
                </div>
                {selectedFile ? (
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-ink">{selectedFile.name}</p>
                    <p className="font-mono text-xs text-emerald-700">
                      {(selectedFile.size / 1024).toFixed(1)} KB · Ready to audit
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-ink">
                      Drop your resume here, or click to browse
                    </p>
                    <p className="font-mono text-xs text-zinc-500">
                      PDF, DOCX, or TXT up to 6 MB
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <div>
                <textarea
                  value={resumeText}
                  onChange={(e) => setResumeText(e.target.value)}
                  rows={9}
                  placeholder="Paste plain text from your resume here..."
                  className="w-full border border-hairline bg-paper p-3 font-mono text-xs leading-relaxed text-ink placeholder:text-zinc-400 transition-colors focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>
            )}

            {/* Optional Job Description */}
            <div className="mt-4">
              <label
                htmlFor="jd-input"
                className="mb-1.5 block text-xs font-medium text-zinc-700"
              >
                Target job description{" "}
                <span className="font-normal text-zinc-500">(optional)</span>
              </label>
              <textarea
                id="jd-input"
                value={jobDescription}
                onChange={(e) => setJobDescription(e.target.value)}
                rows={4}
                placeholder="Paste a job posting to check direct keyword coverage alongside general role matches."
                className="w-full border border-hairline bg-paper p-3 text-xs leading-relaxed text-ink placeholder:text-zinc-400 transition-colors focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>

            {error && (
              <div className="mt-3 border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900 animate-ledger-enter">
                {error}
              </div>
            )}

            {loading && (
              <div className="mt-3 space-y-1.5">
                <div className="h-1.5 w-full overflow-hidden bg-stone-200">
                  <div className="animate-scan-sweep h-full w-1/2 animate-gradient-ribbon" />
                </div>
                <p className="font-mono text-[11px] text-zinc-600">{loadingPhase}</p>
              </div>
            )}

            <button
              type="button"
              onClick={() => runAudit()}
              disabled={loading}
              className="mt-4 w-full bg-ink px-4 py-2.5 text-sm font-medium text-stone-50 transition-all duration-200 hover:-translate-y-0.5 hover:bg-zinc-800 hover:shadow-md active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? loadingPhase : "Run Resume Audit"}
            </button>
          </div>

          {/* What the ATS Read */}
          {report && (
            <div
              key={`extracted-${auditRunKey}`}
              className="border border-hairline border-t-4 border-t-teal-600 bg-white p-5 shadow-sm animate-ledger-enter"
            >
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-serif text-lg font-medium text-ink">
                  2. What the ATS Extracted
                </h2>
                <FileText className="h-4 w-4 text-teal-700" strokeWidth={1.75} />
              </div>

              <dl className="grid grid-cols-2 gap-3 border-b border-hairline pb-4 text-xs">
                <div>
                  <dt className="text-zinc-500">Document</dt>
                  <dd className="mt-0.5 truncate font-mono font-medium text-ink">
                    {report.parsed_summary.filename}
                  </dd>
                </div>
                <div>
                  <dt className="text-zinc-500">Length</dt>
                  <dd className="mt-0.5 font-mono font-medium text-ink">
                    {report.parsed_summary.word_count} words ·{" "}
                    {report.parsed_summary.page_count}p
                  </dd>
                </div>
                <div>
                  <dt className="text-zinc-500">Quantified bullets</dt>
                  <dd className="mt-0.5 font-mono font-medium text-ink">
                    {report.parsed_summary.quantified_bullet_count} /{" "}
                    {report.parsed_summary.bullet_count}
                  </dd>
                </div>
                <div>
                  <dt className="text-zinc-500">Timeline detected</dt>
                  <dd className="mt-0.5 font-mono font-medium text-ink">
                    {report.parsed_summary.estimated_years_experience > 0
                      ? `~${report.parsed_summary.estimated_years_experience} yrs`
                      : "Not dated"}
                  </dd>
                </div>
              </dl>

              {/* Contact signals */}
              <div className="mt-4 space-y-2">
                <p className="text-xs font-medium text-zinc-700">Contact fields</p>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  {[
                    ["Email", report.parsed_summary.contact.email],
                    ["Phone", report.parsed_summary.contact.phone],
                    ["LinkedIn", report.parsed_summary.contact.linkedin],
                    ["GitHub", report.parsed_summary.contact.github],
                  ].map(([label, val]) => (
                    <div
                      key={label}
                      className={`flex items-center gap-1.5 border px-2.5 py-1.5 ${
                        val
                          ? "border-emerald-200 bg-emerald-50/50"
                          : "border-hairline bg-paper"
                      }`}
                    >
                      {val ? (
                        <CheckCircle2
                          className="h-3.5 w-3.5 shrink-0 text-emerald-700"
                          strokeWidth={1.75}
                        />
                      ) : (
                        <XCircle
                          className="h-3.5 w-3.5 shrink-0 text-zinc-400"
                          strokeWidth={1.75}
                        />
                      )}
                      <span className={val ? "font-medium text-ink" : "text-zinc-500"}>
                        {label}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Sections */}
              <div className="mt-4">
                <p className="mb-1.5 text-xs font-medium text-zinc-700">
                  Sections recognized
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {report.parsed_summary.sections_detected.length > 0 ? (
                    report.parsed_summary.sections_detected.map((sec) => (
                      <span
                        key={sec}
                        className="border border-teal-200 bg-teal-50 px-2 py-0.5 font-mono text-xs capitalize text-teal-900"
                      >
                        {sec}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-rose-800">
                      No standard section headings found
                    </span>
                  )}
                </div>
              </div>

              {/* Layout Warnings */}
              {report.parsed_summary.layout_warnings.length > 0 && (
                <div className="mt-4 space-y-2 border-t border-hairline pt-3">
                  {report.parsed_summary.layout_warnings.map((w, idx) => (
                    <div
                      key={idx}
                      className="flex gap-2 border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-950"
                    >
                      <AlertTriangle
                        className="mt-0.5 h-4 w-4 shrink-0 text-amber-700"
                        strokeWidth={1.5}
                      />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Right Column: Diagnostic Dossier */}
        <section className="lg:col-span-7">
          {!report ? (
            <div className="border border-hairline border-t-4 border-t-amber-500 bg-white p-6 shadow-sm sm:p-8 animate-ledger-enter">
              <p className="font-mono text-xs uppercase tracking-wider text-amber-800">
                Transparent Scoring Rubric
              </p>
              <h2 className="mt-1 font-serif text-2xl font-medium text-ink">
                Every point accounted for across five dimensions
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-zinc-600">
                No black-box score. Every check inspects deterministic formatting, bullet
                evidence, skill coverage, and plain-English tone.
              </p>

              <div className="mt-5 divide-y divide-hairline border-t border-b border-hairline">
                {[
                  [
                    "20 pts",
                    "bg-blue-600",
                    "Contact & Parsing Hygiene",
                    "Checks email, phone, profile links, readable word count, and PDF/DOCX layout traps.",
                  ],
                  [
                    "20 pts",
                    "bg-teal-600",
                    "Section Structure",
                    "Verifies standard ATS headings: Experience, Projects, Skills, Education, Summary.",
                  ],
                  [
                    "25 pts",
                    "bg-emerald-600",
                    "Measurable Impact",
                    "Counts concrete numbers, percentages, and direct action verbs vs vague duty lines.",
                  ],
                  [
                    "25 pts",
                    "bg-amber-600",
                    "Skill & Keyword Density",
                    "Measures overlap with your pasted job description or top matched target roles.",
                  ],
                  [
                    "10 pts",
                    "bg-rose-600",
                    "Human Tone & Clarity",
                    "Flags overused AI clichés ('spearheaded', 'synergy', 'delve') and passive openers.",
                  ],
                ].map(([pts, dotColor, title, desc]) => (
                  <div
                    key={title}
                    className="grid grid-cols-1 gap-1.5 py-3.5 sm:grid-cols-12 sm:items-baseline sm:gap-4"
                  >
                    <span className="flex items-center gap-2 font-mono text-xs font-semibold text-zinc-700 sm:col-span-2">
                      <span className={`h-2 w-2 rounded-full ${dotColor}`} />
                      {pts}
                    </span>
                    <span className="text-sm font-medium text-ink sm:col-span-4">
                      {title}
                    </span>
                    <span className="text-xs leading-relaxed text-zinc-600 sm:col-span-6">
                      {desc}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div key={`report-${auditRunKey}`} className="space-y-5">
              {/* Voice Sayer Briefing Bar */}
              <VoiceBriefingBar
                report={report}
                auditRunKey={auditRunKey}
                autoSpeakEnabled={autoSpeak}
                onToggleAutoSpeak={setAutoSpeak}
              />

              {/* Persistent Score Summary Card */}
              <div className="border border-hairline border-t-4 border-t-emerald-600 bg-white/95 p-6 shadow-sm backdrop-blur-sm animate-ledger-enter">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-hairline pb-5">
                  <div className="flex items-center gap-5">
                    {/* Colorful Calibrated Score Dial */}
                    <div className="relative h-24 w-24 shrink-0">
                      <svg className="h-24 w-24 -rotate-90" viewBox="0 0 92 92">
                        <defs>
                          <linearGradient id="scoreGradStrong" x1="0%" y1="0%" x2="100%" y2="100%">
                            <stop offset="0%" stopColor="#059669" />
                            <stop offset="100%" stopColor="#0D9488" />
                          </linearGradient>
                          <linearGradient id="scoreGradMid" x1="0%" y1="0%" x2="100%" y2="100%">
                            <stop offset="0%" stopColor="#D97706" />
                            <stop offset="100%" stopColor="#2563EB" />
                          </linearGradient>
                          <linearGradient id="scoreGradWarn" x1="0%" y1="0%" x2="100%" y2="100%">
                            <stop offset="0%" stopColor="#E11D48" />
                            <stop offset="100%" stopColor="#D97706" />
                          </linearGradient>
                        </defs>
                        <circle
                          cx="46"
                          cy="46"
                          r={ringRadius}
                          fill="none"
                          stroke="#E7E5E0"
                          strokeWidth="7"
                        />
                        <circle
                          cx="46"
                          cy="46"
                          r={ringRadius}
                          fill="none"
                          stroke={`url(#${scoreGradientId})`}
                          strokeWidth="7"
                          strokeLinecap="round"
                          strokeDasharray={ringCircumference}
                          strokeDashoffset={ringOffset}
                          style={{
                            transition: "stroke-dashoffset 0.7s cubic-bezier(0.22, 1, 0.36, 1)",
                          }}
                        />
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center">
                        <span
                          className={`font-serif text-3xl font-semibold leading-none tabular-nums ${scoreColorClass(
                            report.ats_score
                          )}`}
                        >
                          {animatedScore}
                        </span>
                        <span className="mt-0.5 font-mono text-[10px] text-zinc-500">
                          / 100
                        </span>
                      </div>
                    </div>

                    <div>
                      <p className="font-mono text-xs uppercase tracking-wider text-zinc-500">
                        ATS Readiness Score
                      </p>
                      <p className="mt-1 text-base font-semibold text-ink">
                        {report.score_label}
                      </p>
                      <p className="mt-0.5 text-xs text-zinc-500">
                        {report.extracted_skills.length} domain skills recognized ·{" "}
                        {report.developing_areas.length} developing note(s)
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 no-print">
                    <button
                      type="button"
                      onClick={() => setActiveTab("roles")}
                      className="inline-flex items-center gap-1.5 bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white transition-all duration-150 hover:-translate-y-0.5 hover:bg-emerald-800 hover:shadow-sm"
                    >
                      View Job Links
                      <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-1.5 border border-hairline bg-paper px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-400 hover:bg-white hover:text-ink"
                    >
                      <Printer className="h-3.5 w-3.5" strokeWidth={1.5} />
                      Print / PDF
                    </button>
                  </div>
                </div>

                {/* Colorful 5-Dimension Breakdown */}
                <div className="mt-4 space-y-3">
                  {report.score_breakdown.map((item, idx) => {
                    const ratio = item.max > 0 ? item.earned / item.max : 0;
                    const barColor = DIMENSION_COLORS[item.key] || "bg-blue-600";
                    return (
                      <div key={item.key} className="space-y-1">
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <span className="font-medium text-ink">{item.label}</span>
                          <span className="font-mono font-semibold tabular-nums text-zinc-700">
                            {item.earned} / {item.max}
                          </span>
                        </div>
                        <div className="relative h-2 w-full overflow-hidden bg-stone-200">
                          <div
                            className={`relative h-full overflow-hidden animate-bar-grow ${barColor}`}
                            style={{
                              width: `${Math.round(ratio * 100)}%`,
                              animationDelay: `${idx * 75}ms`,
                            }}
                          >
                            <span className="animate-bar-shimmer absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/35 to-transparent" />
                          </div>
                        </div>
                        <p className="text-xs text-zinc-500">{item.note}</p>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Navigation Tabs */}
              <div className="border border-hairline bg-white shadow-sm">
                <div className="flex border-b border-hairline bg-paper text-xs font-medium sm:text-sm no-print">
                  <button
                    type="button"
                    onClick={() => setActiveTab("developing")}
                    className={`flex-1 border-b-2 px-3 py-3 text-center transition-colors ${
                      activeTab === "developing"
                        ? "border-amber-600 bg-white text-ink"
                        : "border-transparent text-zinc-600 hover:text-ink"
                    }`}
                  >
                    Developing Areas ({report.developing_areas.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("roles")}
                    className={`flex-1 border-b-2 px-3 py-3 text-center transition-colors ${
                      activeTab === "roles"
                        ? "border-emerald-600 bg-white text-ink"
                        : "border-transparent text-zinc-600 hover:text-ink"
                    }`}
                  >
                    Suitable Jobs ({report.recommended_roles.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("tone")}
                    className={`flex-1 border-b-2 px-3 py-3 text-center transition-colors ${
                      activeTab === "tone"
                        ? "border-rose-600 bg-white text-ink"
                        : "border-transparent text-zinc-600 hover:text-ink"
                    }`}
                  >
                    Tone &amp; Skills ({report.tone_flags.length})
                  </button>
                </div>

                {/* Tab 1: Developing Areas */}
                {activeTab === "developing" && (
                  <div className="space-y-4 p-5 sm:p-6">
                    {report.jd_comparison && (
                      <div className="border border-blue-200 bg-blue-50/40 p-4 animate-ledger-enter">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <h3 className="font-serif text-base font-medium text-ink">
                            Target Job Description Match
                          </h3>
                          <span className="font-mono text-sm font-semibold tabular-nums text-blue-900">
                            {report.jd_comparison.match_score}% match
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-zinc-600">
                          {report.jd_comparison.summary}
                        </p>
                        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <div>
                            <p className="mb-1.5 font-mono text-[11px] uppercase text-zinc-500">
                              Matched
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {report.jd_comparison.matched_keywords.length > 0 ? (
                                report.jd_comparison.matched_keywords.map((kw) => (
                                  <span
                                    key={kw}
                                    className="border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-xs text-emerald-900"
                                  >
                                    {kw}
                                  </span>
                                ))
                              ) : (
                                <span className="text-xs text-zinc-500">None</span>
                              )}
                            </div>
                          </div>
                          <div>
                            <p className="mb-1.5 font-mono text-[11px] uppercase text-zinc-500">
                              Missing from resume
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {report.jd_comparison.missing_keywords.length > 0 ? (
                                report.jd_comparison.missing_keywords.map((kw) => (
                                  <span
                                    key={kw}
                                    className="border border-amber-200 bg-amber-50 px-2 py-0.5 font-mono text-xs text-amber-900"
                                  >
                                    {kw}
                                  </span>
                                ))
                              ) : (
                                <span className="text-xs text-emerald-800">
                                  All recognized JD skills covered
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {report.developing_areas.length === 0 ? (
                      <div className="border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
                        No major structural, metric, or formatting issues flagged. Focus on
                        tailoring bullet order to each specific job posting.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {report.developing_areas.map((item, idx) => {
                          const style = PRIORITY_STYLES[item.priority];
                          return (
                            <div
                              key={`${item.title}-${idx}`}
                              style={{ animationDelay: `${idx * 60}ms` }}
                              className={`border border-hairline border-l-4 ${style.border} bg-white p-4 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-sm animate-ledger-enter`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <h3 className="text-sm font-semibold text-ink">
                                  {item.title}
                                </h3>
                                <span
                                  className={`border px-2 py-0.5 font-mono text-[11px] ${style.badge}`}
                                >
                                  {style.label}
                                </span>
                              </div>
                              <p className="mt-1.5 font-mono text-xs text-zinc-500">
                                Evidence: {item.evidence}
                              </p>
                              <p className="mt-2 text-sm leading-relaxed text-zinc-700">
                                {item.action}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Tab 2: Suitable Jobs + Establishing Photo + Direct Job Board Links */}
                {activeTab === "roles" && (
                  <div className="space-y-4 p-5 sm:p-6">
                    {/* Establishing Hiring Context Banner */}
                    <div className="relative overflow-hidden border border-hairline animate-ledger-enter">
                      <img
                        src="/images/office-establishing.jpg"
                        alt="Teams collaborating in a sunlit office"
                        className="h-28 w-full object-cover object-center"
                      />
                      <div className="absolute inset-0 bg-gradient-to-r from-zinc-900/85 via-zinc-900/65 to-zinc-900/20" />
                      <div className="absolute inset-0 flex flex-col justify-center px-4 text-white">
                        <p className="font-mono text-[10px] uppercase tracking-wider text-emerald-300">
                          Real-World Role Matching
                        </p>
                        <p className="mt-0.5 font-serif text-lg font-medium">
                          Where your verified skills fit right now
                        </p>
                        <p className="text-xs text-zinc-200">
                          Click any board below each role to search live openings pre-filtered to your stack.
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <p className="text-xs text-zinc-600">
                        Filter by track:
                      </p>
                      <div className="flex flex-wrap gap-1.5 no-print">
                        {roleCategories.map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => setRoleCategoryFilter(cat)}
                            className={`border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                              roleCategoryFilter === cat
                                ? "border-emerald-700 bg-emerald-700 text-white"
                                : "border-hairline bg-paper text-zinc-700 hover:border-zinc-400"
                            }`}
                          >
                            {cat}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-4">
                      {filteredRoles.map((role, index) => {
                        const catBadge =
                          CATEGORY_BADGE_COLORS[role.category] ||
                          "border-stone-300 bg-stone-100 text-stone-800";
                        return (
                          <article
                            key={role.id}
                            style={{ animationDelay: `${index * 65}ms` }}
                            className="border border-hairline bg-paper p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-emerald-400 hover:bg-white hover:shadow-md animate-ledger-enter"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-mono text-xs text-zinc-500">
                                    0{index + 1}
                                  </span>
                                  <h3 className="font-serif text-lg font-medium text-ink">
                                    {role.title}
                                  </h3>
                                  {index === 0 && roleCategoryFilter === "All" && (
                                    <span className="border border-emerald-300 bg-emerald-100 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-emerald-900">
                                      Best match
                                    </span>
                                  )}
                                </div>
                                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                                  <span
                                    className={`inline-flex items-center gap-1 border px-2 py-0.5 font-mono text-[11px] ${catBadge}`}
                                  >
                                    <Briefcase className="h-3 w-3" strokeWidth={1.5} />
                                    {role.category}
                                  </span>
                                  <span>{role.seniority_alignment}</span>
                                </div>
                              </div>

                              <div className="flex items-center gap-2">
                                <span
                                  className={`border px-2 py-0.5 font-mono text-xs ${
                                    FIT_BAND_STYLES[role.fit_band]
                                  }`}
                                >
                                  {role.fit_band}
                                </span>
                                <span className="border border-hairline bg-white px-2.5 py-0.5 font-mono text-sm font-semibold tabular-nums text-ink">
                                  {role.fit_score}%
                                </span>
                              </div>
                            </div>

                            <p className="mt-2.5 text-sm leading-relaxed text-zinc-700">
                              {role.rationale}
                            </p>

                            <div className="mt-3 grid grid-cols-1 gap-3 border-t border-hairline pt-3 sm:grid-cols-2">
                              <div>
                                <p className="mb-1.5 font-mono text-[11px] uppercase text-zinc-500">
                                  Matched on resume
                                </p>
                                <div className="flex flex-wrap gap-1.5">
                                  {role.matched_skills.length > 0 ? (
                                    role.matched_skills.map((s) => (
                                      <span
                                        key={s}
                                        className="border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-xs text-emerald-900"
                                      >
                                        {s}
                                      </span>
                                    ))
                                  ) : (
                                    <span className="text-xs text-zinc-500">
                                      No direct matches yet
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div>
                                <p className="mb-1.5 font-mono text-[11px] uppercase text-zinc-500">
                                  Core skills to build
                                </p>
                                <div className="flex flex-wrap gap-1.5">
                                  {role.missing_core_skills.length > 0 ? (
                                    role.missing_core_skills.map((s) => (
                                      <span
                                        key={s}
                                        className="border border-amber-200 bg-amber-50 px-2 py-0.5 font-mono text-xs text-amber-900"
                                      >
                                        {s}
                                      </span>
                                    ))
                                  ) : (
                                    <span className="text-xs text-emerald-800">
                                      Core stack covered
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            {/* Live Job Search Links */}
                            {role.job_links && role.job_links.length > 0 && (
                              <div className="mt-3.5 border-t border-hairline pt-3">
                                <p className="mb-2 font-mono text-[11px] uppercase text-zinc-500">
                                  Browse live openings for {role.title}
                                </p>
                                <div className="flex flex-wrap gap-2">
                                  {role.job_links.map((link) => (
                                    <a
                                      key={link.platform}
                                      href={link.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="group inline-flex items-center gap-1.5 border border-hairline bg-white px-2.5 py-1 text-xs font-medium text-ink transition-all duration-150 hover:border-blue-700 hover:bg-blue-700 hover:text-white"
                                    >
                                      <span>{link.label}</span>
                                      <ExternalLink
                                        className="h-3 w-3 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                                        strokeWidth={1.5}
                                      />
                                    </a>
                                  ))}
                                </div>
                              </div>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Tab 3: Tone & Skills */}
                {activeTab === "tone" && (
                  <div className="space-y-6 p-5 sm:p-6">
                    <div>
                      <h3 className="font-serif text-base font-medium text-ink">
                        Human Tone &amp; Cliché Check
                      </h3>
                      <p className="mt-1 text-xs text-zinc-600">
                        Flags generic AI-sounding filler words and passive openers so your
                        resume reads like an operator wrote it, not a template.
                      </p>

                      {report.tone_flags.length === 0 ? (
                        <div className="mt-3 border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-900 animate-ledger-enter">
                          No overused AI clichés or passive bullet openers detected.
                        </div>
                      ) : (
                        <div className="mt-3 space-y-3">
                          {report.tone_flags.map((flag, idx) => (
                            <div
                              key={`${flag.phrase}-${idx}`}
                              style={{ animationDelay: `${idx * 45}ms` }}
                              className="border border-hairline border-l-4 border-l-rose-500 bg-paper p-3.5 animate-ledger-enter"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-mono text-xs font-semibold text-rose-900">
                                  &ldquo;{flag.phrase}&rdquo;
                                </span>
                                <span className="border border-rose-200 bg-rose-50 px-2 py-0.5 font-mono text-[11px] text-rose-800">
                                  {flag.category === "ai_cliche"
                                    ? "Generic / AI cliché"
                                    : "Passive opener"}
                                </span>
                              </div>
                              <p className="mt-1.5 border-l-2 border-zinc-300 pl-2.5 text-xs italic text-zinc-600">
                                {flag.excerpt}
                              </p>
                              <p className="mt-2 text-xs text-zinc-800">
                                <span className="font-medium">Plain alternative:</span>{" "}
                                {flag.plain_alternative}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="border-t border-hairline pt-5">
                      <h3 className="font-serif text-base font-medium text-ink">
                        Normalized Skills Recognized ({report.extracted_skills.length})
                      </h3>
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {report.extracted_skills.length > 0 ? (
                          report.extracted_skills.map((skill) => (
                            <span
                              key={skill}
                              className="border border-teal-200 bg-teal-50/70 px-2.5 py-1 font-mono text-xs text-teal-950 transition-transform duration-150 hover:-translate-y-0.5"
                            >
                              {skill}
                            </span>
                          ))
                        ) : (
                          <p className="text-xs text-zinc-500">
                            No taxonomy skills recognized yet. Add a dedicated Skills section
                            with specific tools, languages, or methods.
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </main>
      </div>
    </div>
  );
}
