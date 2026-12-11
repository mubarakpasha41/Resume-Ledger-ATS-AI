"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Pause, Play, Square, Volume2 } from "lucide-react";
import type { AnalysisReport } from "@/types/report";

export type VoiceScope = "summary" | "developing" | "roles" | "tone";

interface VoiceBriefingBarProps {
  report: AnalysisReport;
  auditRunKey: number;
  autoSpeakEnabled: boolean;
  onToggleAutoSpeak: (enabled: boolean) => void;
}

export function buildSpokenScript(report: AnalysisReport, scope: VoiceScope): string {
  const topRole = report.recommended_roles[0];
  const secondRole = report.recommended_roles[1];

  if (scope === "developing") {
    if (report.developing_areas.length === 0) {
      return (
        "No major developing areas were flagged on your resume. " +
        "Your structure, metrics, and formatting look solid. Tailor your bullet order for each specific job post."
      );
    }
    const items = report.developing_areas.slice(0, 4).map((item, idx) => {
      const priorityWord =
        item.priority === "high"
          ? "High priority"
          : item.priority === "medium"
          ? "Next to strengthen"
          : "Polish";
      return `${idx + 1}. ${priorityWord}: ${item.title}. ${item.evidence} ${item.action}`;
    });
    return `Here are your top developing areas. ${items.join(" ")}`;
  }

  if (scope === "roles") {
    if (report.recommended_roles.length === 0) {
      return "No matching career tracks were ranked yet. Add a clear skills section and run the audit again.";
    }
    const topThree = report.recommended_roles.slice(0, 3).map((role, idx) => {
      const missingText =
        role.missing_core_skills.length > 0
          ? `Core skills to build: ${role.missing_core_skills.slice(0, 3).join(", ")}.`
          : "You already cover the core stack for this role.";
      return `Rank ${idx + 1}: ${role.title} at ${role.fit_score} percent fit, rated ${role.fit_band}. ${missingText}`;
    });
    return `Here are your top suitable job tracks. ${topThree.join(" ")}`;
  }

  if (scope === "tone") {
    if (report.tone_flags.length === 0) {
      return (
        "Good news on tone. No overused AI buzzwords or passive bullet openers were detected. " +
        `We recognized ${report.extracted_skills.length} normalized skills across your resume.`
      );
    }
    const sampleFlags = report.tone_flags
      .slice(0, 3)
      .map((f) => `Replace "${f.phrase}" with: ${f.plain_alternative}`)
      .join(" ");
    return (
      `We flagged ${report.tone_flags.length} phrasing item${
        report.tone_flags.length === 1 ? "" : "s"
      } that read like filler or passive templates. ${sampleFlags}`
    );
  }

  // Full Summary Briefing
  const parts: string[] = [
    `Resume audit complete for ${report.parsed_summary.filename}.`,
    `Your ATS readiness score is ${report.ats_score} out of 100, rated ${report.score_label}.`,
    `We recognized ${report.extracted_skills.length} domain skills and ${report.parsed_summary.quantified_bullet_count} quantified bullets out of ${report.parsed_summary.bullet_count}.`,
  ];

  if (report.developing_areas.length > 0) {
    const first = report.developing_areas[0];
    parts.push(`Top area to improve first: ${first.title}. ${first.action}`);
  }

  if (report.tone_flags.length > 0) {
    parts.push(
      `Tone audit flagged ${report.tone_flags.length} generic or passive phrase${
        report.tone_flags.length === 1 ? "" : "s"
      } you can rewrite in plain English.`
    );
  }

  if (topRole) {
    let roleLine = `Your strongest job fit is ${topRole.title} at ${topRole.fit_score} percent`;
    if (secondRole) {
      roleLine += `, followed by ${secondRole.title} at ${secondRole.fit_score} percent`;
    }
    roleLine += ".";
    if (topRole.missing_core_skills.length > 0) {
      roleLine += ` Adding ${topRole.missing_core_skills
        .slice(0, 2)
        .join(" and ")} would strengthen your fit for ${topRole.title}.`;
    }
    parts.push(roleLine);
  }

  return parts.join(" ");
}

export default function VoiceBriefingBar({
  report,
  auditRunKey,
  autoSpeakEnabled,
  onToggleAutoSpeak,
}: VoiceBriefingBarProps) {
  const [supported, setSupported] = useState(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceUri, setSelectedVoiceUri] = useState<string>("");
  const [rate, setRate] = useState<number>(1.0);
  const [scope, setScope] = useState<VoiceScope>("summary");
  const [status, setStatus] = useState<"idle" | "speaking" | "paused">("idle");

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setSupported(false);
      return;
    }
    setSupported(true);

    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices();
      if (!list.length) return;
      const sorted = [...list].sort((a, b) => {
        const aEn = a.lang.toLowerCase().startsWith("en") ? 0 : 1;
        const bEn = b.lang.toLowerCase().startsWith("en") ? 0 : 1;
        if (aEn !== bEn) return aEn - bEn;
        const aNat = /natural|google|samantha|daniel|aria|jenny/i.test(a.name) ? 0 : 1;
        const bNat = /natural|google|samantha|daniel|aria|jenny/i.test(b.name) ? 0 : 1;
        return aNat - bNat;
      });
      setVoices(sorted);
      setSelectedVoiceUri((prev) => prev || sorted[0]?.voiceURI || "");
    };

    loadVoices();
    window.speechSynthesis.addEventListener("voiceschanged", loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener("voiceschanged", loadVoices);
      window.speechSynthesis.cancel();
    };
  }, []);

  const spokenText = useMemo(() => buildSpokenScript(report, scope), [report, scope]);

  const stopSpeech = useCallback(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setStatus("idle");
  }, []);

  const speakNow = useCallback(
    (overrideScope?: VoiceScope) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
      const targetScope = overrideScope ?? scope;
      const textToRead = buildSpokenScript(report, targetScope);

      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(textToRead);
      utterance.rate = rate;
      const chosenVoice = voices.find((v) => v.voiceURI === selectedVoiceUri);
      if (chosenVoice) {
        utterance.voice = chosenVoice;
      }
      utterance.onstart = () => setStatus("speaking");
      utterance.onpause = () => setStatus("paused");
      utterance.onresume = () => setStatus("speaking");
      utterance.onend = () => setStatus("idle");
      utterance.onerror = () => setStatus("idle");

      setStatus("speaking");
      window.speechSynthesis.speak(utterance);
    },
    [report, scope, rate, voices, selectedVoiceUri]
  );

  // Stop previous speech when a fresh audit arrives; auto-speak if enabled.
  useEffect(() => {
    if (!supported) return;
    stopSpeech();
    if (autoSpeakEnabled && auditRunKey > 0) {
      const t = window.setTimeout(() => speakNow("summary"), 250);
      return () => window.clearTimeout(t);
    }
  }, [auditRunKey, autoSpeakEnabled, supported, stopSpeech, speakNow]);

  function handlePauseResume() {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    if (status === "speaking") {
      window.speechSynthesis.pause();
      setStatus("paused");
    } else if (status === "paused") {
      window.speechSynthesis.resume();
      setStatus("speaking");
    }
  }

  if (!supported) {
    return null;
  }

  return (
    <div className="border border-teal-200/90 bg-gradient-to-r from-teal-50/90 via-white/95 to-blue-50/80 p-4 shadow-sm backdrop-blur-sm animate-ledger-enter no-print">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center border border-teal-300 bg-teal-700 text-white">
            <Volume2 className="h-4 w-4" strokeWidth={1.75} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-serif text-base font-medium text-ink">
                Voice Sayer Briefing
              </h3>
              {status === "speaking" && (
                <span className="inline-flex h-4 items-end gap-0.5 px-1" aria-hidden="true">
                  <span className="animate-voice-bar h-3.5 w-1 bg-teal-600" />
                  <span
                    className="animate-voice-bar h-4 w-1 bg-blue-600"
                    style={{ animationDelay: "120ms" }}
                  />
                  <span
                    className="animate-voice-bar h-3 w-1 bg-emerald-600"
                    style={{ animationDelay: "240ms" }}
                  />
                  <span
                    className="animate-voice-bar h-3.5 w-1 bg-amber-600"
                    style={{ animationDelay: "360ms" }}
                  />
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-600">
              Listen to a plain-spoken audio summary of your ATS score, gaps, and role fit.
            </p>
          </div>
        </div>

        {/* Play / Pause / Stop Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {status === "idle" ? (
            <button
              type="button"
              onClick={() => speakNow()}
              className="inline-flex items-center gap-1.5 bg-teal-700 px-3.5 py-1.5 text-xs font-medium text-white transition-all duration-150 hover:-translate-y-0.5 hover:bg-teal-800 hover:shadow-sm"
            >
              <Play className="h-3.5 w-3.5 fill-current" strokeWidth={1.5} />
              Speak Briefing
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={handlePauseResume}
                className="inline-flex items-center gap-1.5 border border-teal-700 bg-white px-3 py-1.5 text-xs font-medium text-teal-900 transition-colors hover:bg-teal-50"
              >
                {status === "speaking" ? (
                  <>
                    <Pause className="h-3.5 w-3.5" strokeWidth={1.75} />
                    Pause
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5 fill-current" strokeWidth={1.5} />
                    Resume
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={stopSpeech}
                className="inline-flex items-center gap-1.5 border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-900 transition-colors hover:bg-rose-100"
              >
                <Square className="h-3 w-3 fill-current" strokeWidth={1.5} />
                Stop
              </button>
            </>
          )}
        </div>
      </div>

      {/* Scope Pills + Voice & Speed Controls */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-teal-200/70 pt-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: "summary" as VoiceScope, label: "Full Briefing" },
            { id: "developing" as VoiceScope, label: "Developing Areas" },
            { id: "roles" as VoiceScope, label: "Suitable Jobs" },
            { id: "tone" as VoiceScope, label: "Tone Audit" },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setScope(item.id);
                if (status !== "idle") {
                  speakNow(item.id);
                }
              }}
              className={`border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                scope === item.id
                  ? "border-teal-700 bg-teal-700 text-white"
                  : "border-hairline bg-white text-zinc-700 hover:border-teal-400"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {voices.length > 0 && (
            <select
              aria-label="Voice selection"
              value={selectedVoiceUri}
              onChange={(e) => setSelectedVoiceUri(e.target.value)}
              className="max-w-[180px] truncate border border-hairline bg-white px-2 py-1 font-mono text-[11px] text-zinc-700 focus:border-teal-600 focus:outline-none"
            >
              {voices.slice(0, 14).map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name} ({v.lang})
                </option>
              ))}
            </select>
          )}

          <select
            aria-label="Speaking speed"
            value={rate}
            onChange={(e) => setRate(Number(e.target.value))}
            className="border border-hairline bg-white px-2 py-1 font-mono text-[11px] text-zinc-700 focus:border-teal-600 focus:outline-none"
          >
            <option value={0.9}>0.9× pace</option>
            <option value={1}>1.0× pace</option>
            <option value={1.15}>1.15× pace</option>
          </select>

          <label className="inline-flex cursor-pointer items-center gap-1.5 border border-hairline bg-white px-2 py-1 font-mono text-[11px] text-zinc-700">
            <input
              type="checkbox"
              checked={autoSpeakEnabled}
              onChange={(e) => onToggleAutoSpeak(e.target.checked)}
              className="h-3 w-3 accent-teal-700"
            />
            Auto-say
          </label>
        </div>
      </div>

      {/* Live spoken script caption */}
      <p className="mt-2.5 border-l-2 border-teal-400 pl-2.5 text-xs leading-relaxed text-zinc-600">
        {spokenText}
      </p>
    </div>
  );
}
