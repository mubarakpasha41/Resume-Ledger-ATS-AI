"""Curated skill normalization, cliché replacements, and job role taxonomy.

All scoring and role matching runs deterministically using these curated
definitions plus TF-IDF cosine similarity, with zero external LLM calls.
"""

from __future__ import annotations

from dataclasses import dataclass


# Maps common shorthand, variants, and casing to canonical skill identifiers.
SKILL_ALIASES: dict[str, str] = {
    "py": "python",
    "python3": "python",
    "js": "javascript",
    "ecmascript": "javascript",
    "es6": "javascript",
    "ts": "typescript",
    "reactjs": "react",
    "react.js": "react",
    "nextjs": "next.js",
    "next": "next.js",
    "vuejs": "vue.js",
    "vue": "vue.js",
    "angularjs": "angular",
    "nodejs": "node.js",
    "node": "node.js",
    "expressjs": "express",
    "express.js": "express",
    "fastapi": "fastapi",
    "django": "django",
    "flask": "flask",
    "postgres": "postgresql",
    "psql": "postgresql",
    "mysql": "mysql",
    "mssql": "sql server",
    "mongo": "mongodb",
    "k8s": "kubernetes",
    "aws": "aws",
    "amazon web services": "aws",
    "gcp": "google cloud",
    "google cloud platform": "google cloud",
    "azure": "microsoft azure",
    "tf": "terraform",
    "gh actions": "github actions",
    "ci/cd": "ci/cd",
    "cicd": "ci/cd",
    "sklearn": "scikit-learn",
    "scikit learn": "scikit-learn",
    "pytorch": "pytorch",
    "tensorflow": "tensorflow",
    "hf": "hugging face",
    "nlp": "natural language processing",
    "llm": "llm integration",
    "rag": "retrieval augmented generation",
    "powerbi": "power bi",
    "excel": "microsoft excel",
    "g sheets": "google sheets",
    "html5": "html",
    "css3": "css",
    "tailwind": "tailwind css",
    "tailwindcss": "tailwind css",
    "csharp": "c#",
    "c sharp": "c#",
    "cpp": "c++",
    "golang": "go",
    "rest": "rest apis",
    "restful": "rest apis",
    "rest api": "rest apis",
    "graphql": "graphql",
    "oop": "object-oriented programming",
    "tdd": "test-driven development",
    "qa": "quality assurance",
    "ui/ux": "ui/ux design",
    "ux": "ux research",
    "figma": "figma",
    "jira": "jira",
    "git": "git",
    "linux": "linux",
    "bash": "bash/shell",
    "shell scripting": "bash/shell",
    "powershell": "powershell",
    "docker": "docker",
    "redis": "redis",
    "kafka": "apache kafka",
    "spark": "apache spark",
    "airflow": "apache airflow",
    "dbt": "dbt",
    "snowflake": "snowflake",
    "bigquery": "bigquery",
    "tableau": "tableau",
    "pandas": "pandas",
    "numpy": "numpy",
    "matplotlib": "matplotlib",
    "sql": "sql",
    "nosql": "nosql",
    "selenium": "selenium",
    "playwright": "playwright",
    "cypress": "cypress",
    "jest": "jest",
    "pytest": "pytest",
    "junit": "junit",
    "owasp": "owasp",
    "siem": "siem",
    "soc": "soc operations",
    "iam": "identity & access management",
    "active directory": "active directory",
    "networking": "tcp/ip networking",
    "tcp/ip": "tcp/ip networking",
    "agile": "agile/scrum",
    "scrum": "agile/scrum",
    "product roadmap": "roadmapping",
    "a/b testing": "a/b testing",
    "ab testing": "a/b testing",
    "seo": "seo",
    "react native": "react native",
    "flutter": "flutter",
    "swift": "swift",
    "kotlin": "kotlin",
    "ios": "ios development",
    "android": "android development",
    "java": "java",
    "spring boot": "spring boot",
    "spring": "spring boot",
    ".net": ".net",
    "asp.net": ".net",
    "ruby on rails": "ruby on rails",
    "php": "php",
    "laravel": "laravel",
}


# Overused AI-sounding buzzwords and padded phrasing paired with plain-spoken alternatives.
CLICHE_REPLACEMENTS: dict[str, str] = {
    "spearheaded": "led, built, or ran (be specific about what you did)",
    "synergized": "worked across teams to align or combine",
    "synergy": "cross-team collaboration",
    "delved": "examined, audited, or analyzed",
    "delve": "review or investigate",
    "tapestry": "mix or range",
    "testament to": "evidence of, or simply state the result",
    "leveraged cutting-edge": "used (name the actual tool or method)",
    "cutting-edge": "modern or name the specific version/stack",
    "state-of-the-art": "name the benchmark or specific architecture instead",
    "results-driven": "cut this label and let a quantified bullet prove it",
    "detail-oriented": "show accuracy through testing, reviews, or error reduction",
    "dynamic self-starter": "drop this filler; cite a project you initiated",
    "proven track record": "state the actual years, projects, or metrics",
    "think outside the box": "describe the concrete workaround or solution",
    "best-in-class": "explain what made it faster, cheaper, or more reliable",
    "orchestrated": "coordinated or managed",
    "revolutionized": "redesigned, replaced, or improved by X%",
    "game-changer": "describe the measurable business or user impact",
    "thought leader": "speaker, author, or mentor (with examples)",
    "passionate about": "demonstrate interest via projects or contributions",
    "hardworking": "remove generic trait; show output or delivery speed",
    "team player": "collaborated with [team] to ship [outcome]",
    "hit the ground running": "ramped up in X weeks or delivered Y early",
    "seamless": "reliable, low-latency, or zero-downtime",
    "seamlessly": "without downtime, or directly state how two systems integrated",
    "utilize": "use",
    "utilized": "used",
    "fostered": "built, mentored, or encouraged",
    "holistic": "end-to-end or full-scope",
    "robust": "fault-tolerant, tested, or high-throughput (be concrete)",
    "paramount": "critical or primary",
    "myriad": "many or state the exact count",
    "elevate": "improve or raise by X%",
}


# Passive or weak bullet openings that hide the candidate's actual contribution.
WEAK_OPENERS: tuple[str, ...] = (
    "responsible for",
    "duties included",
    "tasked with",
    "helped with",
    "assisted in",
    "assisted with",
    "worked on",
    "involved in",
    "participated in",
    "handled",
    "dealt with",
)


# Grounded action verbs that signal ownership without sounding inflated.
STRONG_VERBS: set[str] = {
    "built", "designed", "implemented", "developed", "wrote", "shipped",
    "deployed", "automated", "reduced", "cut", "improved", "increased",
    "migrated", "refactored", "optimized", "tested", "debugged", "resolved",
    "analyzed", "modeled", "queried", "configured", "monitored", "maintained",
    "led", "mentored", "reviewed", "documented", "integrated", "launched",
    "audited", "secured", "streamlined", "prototyped", "validated", "created",
    "architected", "established", "trained", "evaluated", "cleaned", "parsed",
}


@dataclass(frozen=True)
class RoleProfile:
    id: str
    title: str
    category: str
    summary: str
    core_skills: tuple[str, ...]
    secondary_skills: tuple[str, ...]
    min_years: float
    max_years: float
    corpus_text: str


ROLE_PROFILES: tuple[RoleProfile, ...] = (
    RoleProfile(
        id="backend-engineer",
        title="Backend Software Engineer",
        category="Software Engineering",
        summary="Builds server-side APIs, data models, background jobs, and reliable services.",
        core_skills=("python", "java", "go", "node.js", "sql", "postgresql", "rest apis", "docker", "git"),
        secondary_skills=("fastapi", "django", "spring boot", "redis", "kubernetes", "aws", "ci/cd", "pytest", "linux"),
        min_years=0.0,
        max_years=8.0,
        corpus_text=(
            "backend software engineer server side rest apis microservices database schema "
            "sql postgresql mysql redis caching authentication authorization docker kubernetes "
            "python fastapi django java spring boot node.js express go unit testing ci cd "
            "performance latency scalability background workers message queues"
        ),
    ),
    RoleProfile(
        id="frontend-engineer",
        title="Frontend Software Engineer",
        category="Software Engineering",
        summary="Builds accessible, responsive web interfaces and client-side state flows.",
        core_skills=("javascript", "typescript", "react", "html", "css", "git", "rest apis"),
        secondary_skills=("next.js", "vue.js", "angular", "tailwind css", "jest", "playwright", "cypress", "figma", "accessibility"),
        min_years=0.0,
        max_years=8.0,
        corpus_text=(
            "frontend web developer user interface browser rendering responsive layout "
            "javascript typescript react next.js vue angular html css tailwind accessibility wcag "
            "state management component library form validation api integration testing jest playwright"
        ),
    ),
    RoleProfile(
        id="fullstack-engineer",
        title="Full-Stack Developer",
        category="Software Engineering",
        summary="Owns end-to-end web features across UI components, APIs, and relational databases.",
        core_skills=("javascript", "typescript", "react", "node.js", "python", "sql", "postgresql", "rest apis", "git"),
        secondary_skills=("next.js", "fastapi", "django", "docker", "tailwind css", "mongodb", "aws", "ci/cd", "redis"),
        min_years=0.0,
        max_years=8.0,
        corpus_text=(
            "full stack developer web application frontend backend database deployment "
            "react next.js typescript javascript node.js express python fastapi django "
            "postgresql mongodb sql rest apis graphql docker aws ci cd end to end feature delivery"
        ),
    ),
    RoleProfile(
        id="data-analyst",
        title="Data Analyst",
        category="Data & Analytics",
        summary="Turns operational data into clear dashboards, SQL queries, and business answers.",
        core_skills=("sql", "microsoft excel", "python", "tableau", "power bi", "data visualization"),
        secondary_skills=("pandas", "postgresql", "bigquery", "snowflake", "google sheets", "a/b testing", "statistics", "dbt"),
        min_years=0.0,
        max_years=6.0,
        corpus_text=(
            "data analyst reporting kpi dashboard business metrics sql queries joins aggregations "
            "excel pivot tables power bi tableau python pandas data cleaning exploratory analysis "
            "cohort retention funnel conversion a/b testing stakeholder reporting"
        ),
    ),
    RoleProfile(
        id="analytics-engineer",
        title="Analytics / Data Engineer",
        category="Data & Analytics",
        summary="Builds reliable ETL/ELT pipelines, warehouse models, and tested data tables.",
        core_skills=("sql", "python", "dbt", "snowflake", "postgresql", "git"),
        secondary_skills=("apache airflow", "apache spark", "bigquery", "aws", "docker", "pandas", "ci/cd", "linux"),
        min_years=1.0,
        max_years=8.0,
        corpus_text=(
            "data engineer analytics engineer etl elt data pipeline warehouse modeling "
            "sql python dbt snowflake bigquery redshift airflow spark kafka "
            "data quality schema validation batch streaming orchestration"
        ),
    ),
    RoleProfile(
        id="data-scientist",
        title="Data Scientist",
        category="Data & Analytics",
        summary="Applies statistical modeling, experimentation, and ML to forecast or classify outcomes.",
        core_skills=("python", "sql", "pandas", "numpy", "scikit-learn", "statistics"),
        secondary_skills=("pytorch", "tensorflow", "a/b testing", "matplotlib", "jupyter", "feature engineering", "natural language processing"),
        min_years=0.5,
        max_years=8.0,
        corpus_text=(
            "data scientist predictive modeling regression classification clustering hypothesis testing "
            "experimentation python pandas numpy scikit-learn statistics feature engineering "
            "cross validation roc auc churn forecasting recommendation"
        ),
    ),
    RoleProfile(
        id="ml-engineer",
        title="Machine Learning / AI Engineer",
        category="Data & Analytics",
        summary="Trains, evaluates, and serves ML or NLP/RAG systems reliably in production.",
        core_skills=("python", "pytorch", "scikit-learn", "docker", "git", "rest apis"),
        secondary_skills=("tensorflow", "natural language processing", "llm integration", "retrieval augmented generation", "hugging face", "fastapi", "aws", "kubernetes", "sql"),
        min_years=1.0,
        max_years=8.0,
        corpus_text=(
            "machine learning engineer deep learning model serving inference pipeline "
            "python pytorch tensorflow scikit-learn nlp embeddings vector database rag "
            "fastapi docker kubernetes evaluation latency quantization mlops"
        ),
    ),
    RoleProfile(
        id="devops-cloud-engineer",
        title="DevOps / Cloud Engineer",
        category="Infrastructure & Cloud",
        summary="Automates builds, infrastructure-as-code, cloud networking, and production monitoring.",
        core_skills=("linux", "docker", "kubernetes", "aws", "terraform", "ci/cd", "git", "bash/shell"),
        secondary_skills=("python", "github actions", "google cloud", "microsoft azure", "prometheus", "grafana", "networking", "python"),
        min_years=1.0,
        max_years=10.0,
        corpus_text=(
            "devops site reliability cloud engineer infrastructure as code terraform ansible "
            "aws gcp azure docker kubernetes helm ci cd github actions jenkins linux bash "
            "observability monitoring alerting prometheus grafana incident response uptime"
        ),
    ),
    RoleProfile(
        id="qa-sdet",
        title="QA / Test Automation Engineer",
        category="Quality & Reliability",
        summary="Catches regressions early via test plans, automated E2E suites, and API checks.",
        core_skills=("quality assurance", "test automation", "selenium", "playwright", "cypress", "git", "sql"),
        secondary_skills=("python", "javascript", "pytest", "jest", "rest apis", "ci/cd", "jira", "postman"),
        min_years=0.0,
        max_years=7.0,
        corpus_text=(
            "quality assurance qa engineer sdet test automation regression suite test cases "
            "bug triage jira selenium playwright cypress pytest jest postman api testing "
            "ci cd integration end to end verification release signoff"
        ),
    ),
    RoleProfile(
        id="security-analyst",
        title="Cybersecurity / SOC Analyst",
        category="Security",
        summary="Monitors threats, hardens systems, investigates alerts, and tracks vulnerabilities.",
        core_skills=("linux", "tcp/ip networking", "siem", "owasp", "identity & access management"),
        secondary_skills=("python", "bash/shell", "powershell", "aws", "soc operations", "vulnerability scanning", "wireshark"),
        min_years=0.0,
        max_years=7.0,
        corpus_text=(
            "cybersecurity analyst soc incident response threat detection siem splunk logs "
            "vulnerability assessment penetration testing owasp top 10 iam firewall tcp ip "
            "networking linux hardening phishing triage compliance"
        ),
    ),
    RoleProfile(
        id="mobile-developer",
        title="Mobile App Developer",
        category="Software Engineering",
        summary="Builds responsive iOS or Android applications with offline storage and native APIs.",
        core_skills=("react native", "flutter", "swift", "kotlin", "git", "rest apis"),
        secondary_skills=("typescript", "javascript", "ios development", "android development", "firebase", "ci/cd", "ui/ux design"),
        min_years=0.0,
        max_years=7.0,
        corpus_text=(
            "mobile application developer ios android cross platform react native flutter "
            "swift kotlin app store play store offline sync push notifications "
            "mobile ui performance profiling api integration"
        ),
    ),
    RoleProfile(
        id="product-manager",
        title="Product Manager",
        category="Product & Design",
        summary="Defines user problems, prioritizes roadmaps, and aligns engineering and design.",
        core_skills=("roadmapping", "agile/scrum", "user research", "sql", "a/b testing", "jira"),
        secondary_skills=("figma", "data visualization", "product analytics", "stakeholder management", "wireframing"),
        min_years=1.5,
        max_years=10.0,
        corpus_text=(
            "product manager product owner roadmap prioritization prd user stories backlog "
            "agile scrum sprint planning customer discovery interviews funnel metrics "
            "a/b experiments release strategy cross functional engineering design"
        ),
    ),
    RoleProfile(
        id="ui-ux-designer",
        title="UI / UX Product Designer",
        category="Product & Design",
        summary="Designs intuitive workflows, wireframes, design systems, and validated prototypes.",
        core_skills=("figma", "ui/ux design", "wireframing", "prototyping", "ux research"),
        secondary_skills=("design systems", "accessibility", "html", "css", "usability testing", "information architecture"),
        min_years=0.0,
        max_years=8.0,
        corpus_text=(
            "ui ux product designer user research usability testing interviews personas "
            "wireframes interactive prototypes figma design systems typography layout "
            "accessibility contrast responsive web mobile handoff"
        ),
    ),
    RoleProfile(
        id="business-analyst",
        title="Business / Systems Analyst",
        category="Business & Operations",
        summary="Maps business workflows, gathers requirements, and bridges stakeholders with tech teams.",
        core_skills=("sql", "microsoft excel", "requirements gathering", "jira", "agile/scrum"),
        secondary_skills=("power bi", "tableau", "process mapping", "stakeholder management", "documentation"),
        min_years=0.0,
        max_years=7.0,
        corpus_text=(
            "business analyst systems analyst requirements gathering brd user stories "
            "process mapping workflow gap analysis uat user acceptance testing "
            "sql excel reporting power bi tableau stakeholder alignment"
        ),
    ),
    RoleProfile(
        id="it-support-sysadmin",
        title="IT Support / Systems Administrator",
        category="Infrastructure & Cloud",
        summary="Manages endpoints, identity access, networking, and day-to-day technical troubleshooting.",
        core_skills=("linux", "active directory", "tcp/ip networking", "troubleshooting", "powershell"),
        secondary_skills=("windows server", "bash/shell", "identity & access management", "microsoft azure", "jira", "ticketing"),
        min_years=0.0,
        max_years=6.0,
        corpus_text=(
            "it support specialist helpdesk systems administrator troubleshooting hardware software "
            "active directory okta identity access onboarding ticketing sla "
            "windows linux networking dns dhcp vpn powershell scripting"
        ),
    ),
    RoleProfile(
        id="technical-writer",
        title="Technical Writer",
        category="Product & Design",
        summary="Writes clear API docs, developer guides, onboarding tutorials, and release notes.",
        core_skills=("documentation", "markdown", "rest apis", "git"),
        secondary_skills=("python", "javascript", "openapi", "diagramming", "ux writing", "ci/cd"),
        min_years=0.0,
        max_years=7.0,
        corpus_text=(
            "technical writer developer documentation api reference openapi swagger "
            "guides tutorials release notes docs as code markdown git style guide "
            "information architecture sdk examples editing"
        ),
    ),
)


# Flat canonical skill set derived from aliases and role profiles.
KNOWN_SKILLS: set[str] = set(SKILL_ALIASES.values())
for _role in ROLE_PROFILES:
    KNOWN_SKILLS.update(_role.core_skills)
    KNOWN_SKILLS.update(_role.secondary_skills)
