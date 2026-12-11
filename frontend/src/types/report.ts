export interface ScoreBreakdownItem {
  key: string;
  label: string;
  earned: number;
  max: number;
  note: string;
}

export interface ParsedSummary {
  filename: string;
  file_type: string;
  page_count: number;
  word_count: number;
  estimated_years_experience: number;
  contact: {
    email: string | null;
    phone: string | null;
    linkedin: string | null;
    github: string | null;
    other_links: string[];
  };
  sections_detected: string[];
  bullet_count: number;
  quantified_bullet_count: number;
  layout_warnings: string[];
}

export interface ToneFlag {
  phrase: string;
  category: "ai_cliche" | "passive_opener";
  excerpt: string;
  plain_alternative: string;
}

export interface DevelopingArea {
  priority: "high" | "medium" | "low";
  title: string;
  evidence: string;
  action: string;
}

export interface JobLink {
  platform: string;
  label: string;
  url: string;
}

export interface RoleRecommendation {
  id: string;
  title: string;
  category: string;
  summary: string;
  fit_score: number;
  fit_band: "Strong Fit" | "Good Fit" | "Developing Fit";
  seniority_alignment: string;
  matched_skills: string[];
  missing_core_skills: string[];
  missing_nice_to_have: string[];
  rationale: string;
  job_links: JobLink[];
}

export interface JdComparison {
  match_score: number;
  matched_keywords: string[];
  missing_keywords: string[];
  summary: string;
}

export interface AnalysisReport {
  ats_score: number;
  score_label: string;
  score_breakdown: ScoreBreakdownItem[];
  parsed_summary: ParsedSummary;
  extracted_skills: string[];
  tone_flags: ToneFlag[];
  developing_areas: DevelopingArea[];
  recommended_roles: RoleRecommendation[];
  jd_comparison: JdComparison | null;
}
