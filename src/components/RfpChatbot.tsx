"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { RFP_QUESTIONS, type PipelineProgress, type PipelineResult, type RfpInput, type DecompositionData } from "@/lib/rfp/config";
import { collection, addDoc, serverTimestamp } from "firebase/firestore";
import { db } from "@/services/firebase";
import { useAuth } from "@/contexts/AuthContext";

type FlowState = "idle" | "generating" | "review";

interface ChatMessage {
  role: "bot" | "user";
  text: string;
}

interface RfpChatbotProps {
  onSaved?: () => void;
}

export default function RfpChatbot({ onSaved }: RfpChatbotProps = {}) {
  const { user, profile } = useAuth();
  const [flowState, setFlowState] = useState<FlowState>("idle");
  const [currentQ, setCurrentQ] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [inputValue, setInputValue] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([
    { role: "bot", text: "Welcome! I'll help you generate a professional RFP document. Let's start with some questions about your project." },
    { role: "bot", text: RFP_QUESTIONS[0].label },
  ]);
  const [progress, setProgress] = useState<PipelineProgress | null>(null);
  const [result, setResult] = useState<Omit<PipelineResult, "pdfBase64"> | null>(null);
  const [pdfBase64, setPdfBase64] = useState<string | null>(null);
  const [decomposition, setDecomposition] = useState<DecompositionData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const chatEndRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Auto-scroll chat
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, progress]);

  // Timer for elapsed time
  useEffect(() => {
    if (flowState === "generating") {
      setElapsed(0);
      timerRef.current = setInterval(() => setElapsed((p) => p + 1), 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [flowState]);

  const submitAnswer = useCallback(
    (value: string) => {
      const q = RFP_QUESTIONS[currentQ];
      const answerText = value.trim() || "auto";

      // Add user message
      setMessages((prev) => [...prev, { role: "user", text: answerText }]);
      setAnswers((prev) => ({ ...prev, [q.key]: answerText }));
      setInputValue("");

      const nextQ = currentQ + 1;
      if (nextQ < RFP_QUESTIONS.length) {
        setCurrentQ(nextQ);
        setMessages((prev) => [...prev, { role: "bot", text: RFP_QUESTIONS[nextQ].label }]);
      } else {
        setMessages((prev) => [
          ...prev,
          { role: "bot", text: "All questions answered! Click **Generate RFP** to start the pipeline." },
        ]);
        setCurrentQ(RFP_QUESTIONS.length);
      }
    },
    [currentQ],
  );

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey && currentQ < RFP_QUESTIONS.length) {
      e.preventDefault();
      submitAnswer(inputValue);
    }
  };

  /* ─── Start SSE pipeline ─── */
  const startGeneration = async () => {
    setFlowState("generating");
    setError(null);
    setResult(null);
    setPdfBase64(null);
    setDecomposition(null);
    setMessages((prev) => [...prev, { role: "bot", text: "Starting RFP generation pipeline..." }]);

    // Build input
    const finalAnswers = { ...answers };
    // Fill unfilled with auto
    for (const q of RFP_QUESTIONS) {
      if (!finalAnswers[q.key]) finalAnswers[q.key] = "auto";
    }

    const sections: Record<string, string> = {};
    for (const q of RFP_QUESTIONS) {
      if (!q.isMetadata && q.key !== "detailed_project_description") {
        sections[q.key] = finalAnswers[q.key];
      }
    }

    const input: RfpInput = {
      organization_name: finalAnswers.organization_name || "Organization",
      project_title: finalAnswers.project_title || "Project",
      category: finalAnswers.category || "software",
      sections,
      detailed_project_description: finalAnswers.detailed_project_description || "",
    };

    try {
      const res = await fetch("/api/rfp/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });

      if (!res.ok || !res.body) {
        const errText = await res.text().catch(() => "Unknown error");
        throw new Error(errText);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const events = buffer.split("\n\n");
        buffer = events.pop()!;

        for (const evt of events) {
          const lines = evt.split("\n");
          let eventType = "";
          let dataStr = "";
          for (const line of lines) {
            if (line.startsWith("event: ")) eventType = line.slice(7);
            if (line.startsWith("data: ")) dataStr = line.slice(6);
          }
          if (!eventType || !dataStr) continue;

          try {
            const data = JSON.parse(dataStr);
            if (eventType === "progress") {
              setProgress(data as PipelineProgress);
            } else if (eventType === "result") {
              setResult(data);
              // Initialize decomposition from result metadata
              if (data.decomposition?.needsDecomposition) {
                setDecomposition({
                  ...data.decomposition,
                  subsystemPdfs: [],
                });
              }
            } else if (eventType === "pdf") {
              setPdfBase64(data.pdfBase64);
            } else if (eventType === "subsystem_pdf") {
              // Append each subsystem PDF as it arrives
              setDecomposition((prev) => {
                if (!prev) return prev;
                return {
                  ...prev,
                  subsystemPdfs: [...prev.subsystemPdfs, { name: data.name, pdfBase64: data.pdfBase64 }],
                };
              });
            } else if (eventType === "error") {
              setError(data.message);
            }
          } catch {
            /* ignore malformed event */
          }
        }
      }

      setFlowState("review");
      setMessages((prev) => [...prev, { role: "bot", text: "RFP generation complete! You can download the PDF below." }]);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      setFlowState("review");
      setMessages((prev) => [...prev, { role: "bot", text: `Error: ${msg}` }]);
    }
  };

  /* ─── Download helpers ─── */
  const downloadPdf = () => {
    if (!pdfBase64) return;
    const bytes = Uint8Array.from(atob(pdfBase64), (c) => c.charCodeAt(0));
    const blob = new Blob([bytes], { type: "application/pdf" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${result?.metadata.project_title || "RFP"}-Full.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadSubsystemPdf = useCallback((subsystemName: string) => {
    if (!decomposition?.subsystemPdfs) return;
    const pdf = decomposition.subsystemPdfs.find(p => p.name === subsystemName);
    if (!pdf) return;
    const bytes = Uint8Array.from(atob(pdf.pdfBase64), (c) => c.charCodeAt(0));
    const blob = new Blob([bytes], { type: "application/pdf" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `RFP-${subsystemName.replace(/\s+/g, "-").toLowerCase()}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  }, [decomposition]);

  const downloadMarkdown = () => {
    if (!result) return;
    const md = Object.entries(result.sections)
      .map(([key, val]) => `## ${result.sectionLabels[key] || key}\n\n${val}`)
      .join("\n\n---\n\n");
    const blob = new Blob([md], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${result.metadata.project_title || "RFP"}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const saveToMyContracts = async () => {
    if (!result || !user || saving || saved) return;
    setSaving(true);
    try {
      const commonFields = {
        budget: answers.budget_framework || "TBD",
        deadline: answers.implementation_timeline || "TBD",
        status: "draft" as const,
        industry: result.metadata.category,
        posted_by: user.uid,
        posted_by_name: profile?.company_name || user.displayName || user.email || "Unknown",
        poster_verified: profile?.verified || false,
        rfp_metadata: result.metadata,
        rfp_qa: result.qa,
        rfp_template: result.template,
        created_at: serverTimestamp(),
      };

      const hasSubsystems = decomposition?.needsDecomposition;
      const subsystemPdfs = decomposition?.subsystemPdfs || [];

      // Always save the main/combined RFP
      const saves: Promise<unknown>[] = [
        addDoc(collection(db, "contracts"), {
          ...commonFields,
          title: subsystemPdfs.length > 0
            ? `${result.metadata.project_title} — Full Combined`
            : result.metadata.project_title,
          description: Object.values(result.sections).find(Boolean)?.slice(0, 300) || result.metadata.project_title,
          rfp_sections: result.sections,
          rfp_section_labels: result.sectionLabels,
          rfp_pdf_base64: pdfBase64 || "",
          rfp_decomposition: hasSubsystems ? {
            subsystems: decomposition!.subsystems,
            inferredRequirements: decomposition!.inferredRequirements,
            needsDecomposition: true,
          } : null,
        }),
      ];

      // Save each subsystem as a separate contract too
      if (hasSubsystems && subsystemPdfs.length > 0) {
        for (const sub of subsystemPdfs) {
          saves.push(
            addDoc(collection(db, "contracts"), {
              ...commonFields,
              title: `${result.metadata.project_title} — ${sub.name}`,
              description: `Subsystem RFP for "${sub.name}" decomposed from ${result.metadata.project_title}`.slice(0, 300),
              rfp_sections: result.sections,
              rfp_section_labels: result.sectionLabels,
              rfp_pdf_base64: sub.pdfBase64 || "",
              rfp_decomposition: {
                subsystems: decomposition!.subsystems,
                inferredRequirements: decomposition!.inferredRequirements,
                needsDecomposition: true,
                subsystemName: sub.name,
              },
            })
          );
        }
      }

      await Promise.all(saves);
      setSaved(true);

      if (subsystemPdfs.length > 0) {
        const total = subsystemPdfs.length + 1;
        setMessages((prev) => [...prev, { role: "bot", text: `All **${total} RFPs** saved to My Contracts (${subsystemPdfs.length} subsystem${subsystemPdfs.length > 1 ? "s" : ""} + 1 main)! Go to the **My Contracts** tab to manage them.` }]);
      } else {
        setMessages((prev) => [...prev, { role: "bot", text: "RFP saved to My Contracts! Go to the **My Contracts** tab to approve and publish it." }]);
      }
      onSaved?.();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setMessages((prev) => [...prev, { role: "bot", text: `Failed to save: ${msg}` }]);
    }
    setSaving(false);
  };

  const formatTime = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, "0")}`;

  const allQuestionsAnswered = currentQ >= RFP_QUESTIONS.length;
  const currentQuestion = currentQ < RFP_QUESTIONS.length ? RFP_QUESTIONS[currentQ] : null;

  return (
    <div className="card" style={{ maxWidth: 800, margin: "0 auto" }}>
      {/* Header */}
      <div style={{ padding: "16px 20px", borderBottom: "1px solid var(--card-border)", display: "flex", alignItems: "center", gap: 10 }}>
        <div style={{ width: 36, height: 36, borderRadius: "50%", background: "var(--primary)", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <svg width="18" height="18" fill="#EFECE3" viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6zm-1 1.5L18.5 9H13V3.5zM6 20V4h5v7h7v9H6z" /></svg>
        </div>
        <div>
          <div style={{ fontWeight: 600, fontSize: 15 }}>RFP Generator</div>
          <div style={{ fontSize: 12, color: "var(--muted)" }}>
            {flowState === "idle" && `Question ${Math.min(currentQ + 1, RFP_QUESTIONS.length)} of ${RFP_QUESTIONS.length}`}
            {flowState === "generating" && `Generating... ${formatTime(elapsed)}`}
            {flowState === "review" && "Complete"}
          </div>
        </div>
      </div>

      {/* Chat messages */}
      <div style={{ height: 400, overflowY: "auto", padding: "16px 20px" }}>
        {messages.map((msg, idx) => (
          <div key={idx} style={{ display: "flex", justifyContent: msg.role === "user" ? "flex-end" : "flex-start", marginBottom: 8 }}>
            <div
              style={{
                maxWidth: "80%",
                padding: "8px 14px",
                borderRadius: msg.role === "user" ? "16px 16px 4px 16px" : "16px 16px 16px 4px",
                background: msg.role === "user" ? "var(--primary)" : "var(--surface)",
                color: msg.role === "user" ? "#EFECE3" : "var(--foreground)",
                fontSize: 14,
                lineHeight: 1.5,
                whiteSpace: "pre-wrap",
              }}
              dangerouslySetInnerHTML={{
                __html: msg.text.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>"),
              }}
            />
          </div>
        ))}

        {/* Progress bar during generation */}
        {flowState === "generating" && progress && (
          <div style={{ background: "var(--surface)", borderRadius: 12, padding: "14px 16px", marginTop: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 6 }}>
              <span style={{ fontWeight: 600 }}>{progress.stage}</span>
              <span style={{ color: "var(--muted)" }}>{progress.percent}%</span>
            </div>
            <div style={{ height: 6, borderRadius: 3, background: "var(--surface-hover)", overflow: "hidden" }}>
              <div
                style={{
                  height: "100%",
                  width: `${progress.percent}%`,
                  background: "var(--primary)",
                  borderRadius: 3,
                  transition: "width 0.4s ease",
                }}
              />
            </div>
            <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 4 }}>{progress.message}</div>
          </div>
        )}

        {/* Error display */}
        {error && (
          <div style={{ background: "var(--danger-light)", border: "1px solid var(--danger)", borderRadius: 8, padding: 12, marginTop: 8, color: "var(--danger)", fontSize: 13 }}>
            {error}
          </div>
        )}

        {/* Results: QA + Download */}
        {flowState === "review" && result && (
          <div className="animate-fadeIn" style={{ marginTop: 12 }}>
            {/* QA Score */}
            <div style={{ background: "var(--surface)", borderRadius: 12, padding: 16, marginBottom: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 8 }}>
                <div
                  style={{
                    width: 48, height: 48, borderRadius: "50%",
                    background: result.qa.overallScore >= 70 ? "var(--success)" : result.qa.overallScore >= 40 ? "var(--warning)" : "var(--danger)",
                    display: "flex", alignItems: "center", justifyContent: "center",
                    color: "#EFECE3", fontWeight: 700, fontSize: 16,
                  }}
                >
                  {result.qa.overallScore}
                </div>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>QA Review Score</div>
                  <div style={{ fontSize: 12, color: "var(--muted)" }}>
                    {result.qa.readinessLevel === "ready" ? "Ready for distribution" : result.qa.readinessLevel === "needs_minor_edits" ? "Needs minor edits" : "Needs revisions"}
                  </div>
                </div>
              </div>
              {result.qa.strengths.length > 0 && (
                <div style={{ fontSize: 12 }}>
                  <strong>Strengths:</strong> {result.qa.strengths.slice(0, 3).join(", ")}
                </div>
              )}
              {result.qa.improvements.length > 0 && (
                <div style={{ fontSize: 12, marginTop: 4 }}>
                  <strong>Suggestions:</strong> {result.qa.improvements.slice(0, 3).join(", ")}
                </div>
              )}
            </div>

            {/* Decomposition info */}
            {decomposition?.needsDecomposition && (
              <div style={{ background: "var(--primary-light)", border: "1px solid var(--primary)", borderRadius: 10, padding: 14, marginBottom: 12, fontSize: 13 }}>
                <div style={{ fontWeight: 700, marginBottom: 6, color: "var(--primary)" }}>
                  📊 Project Decomposition Analysis
                </div>
                <div style={{ marginBottom: 6 }}>
                  This project is complex — separate RFPs for each subsystem have been generated.
                </div>
                <div style={{ fontWeight: 600, marginBottom: 4 }}>
                  Identified Subsystems ({Object.keys(decomposition.subsystems).length}):
                </div>
                {Object.entries(decomposition.subsystems).map(([name, desc]) => (
                  <div key={name} style={{ marginLeft: 8, marginBottom: 3 }}>
                    • <strong>{name}</strong>: {String(desc)}
                  </div>
                ))}
                {decomposition.inferredRequirements?.length > 0 && (
                  <details style={{ marginTop: 8 }}>
                    <summary style={{ cursor: "pointer", fontWeight: 600, fontSize: 12, color: "var(--primary)" }}>
                      Inferred Requirements ({decomposition.inferredRequirements.length})
                    </summary>
                    <div style={{ marginTop: 4 }}>
                      {decomposition.inferredRequirements.map((req, i) => (
                        <div key={i} style={{ marginLeft: 8, fontSize: 12, color: "var(--foreground-secondary)" }}>• {req}</div>
                      ))}
                    </div>
                  </details>
                )}
                {decomposition.subsystemPdfs?.length > 0 && (
                  <div style={{ marginTop: 8, fontSize: 12, color: "var(--success)", fontWeight: 600 }}>
                    ✓ {decomposition.subsystemPdfs.length} subsystem RFP PDFs ready for download
                  </div>
                )}
              </div>
            )}

            {/* Download buttons — 3 states */}
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              {/* STATE 1: Decomposed + subsystem PDFs exist → per-subsystem buttons + full RFP */}
              {decomposition?.needsDecomposition && decomposition.subsystemPdfs?.length > 0 ? (
                <>
                  {decomposition.subsystemPdfs.map((pdf) => (
                    <button key={pdf.name} className="btn-primary" onClick={() => downloadSubsystemPdf(pdf.name)} style={{ gap: 6, fontSize: 13 }}>
                      <svg width="14" height="14" fill="currentColor" viewBox="0 0 24 24"><path d="M19 9h-4V3H9v6H5l7 7 7-7zm-8 2V5h2v6h1.17L12 13.17 9.83 11H11zm-6 7h14v2H5v-2z"/></svg>
                      {pdf.name} RFP
                    </button>
                  ))}
                  {pdfBase64 && (
                    <button className="btn-outline" onClick={downloadPdf} style={{ gap: 6, fontSize: 13 }}>
                      <svg width="14" height="14" fill="currentColor" viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6zM6 20V4h7v5h5v11H6z"/></svg>
                      Full Combined RFP
                    </button>
                  )}
                </>
              ) : decomposition?.needsDecomposition ? (
                /* STATE 2: Decomposed but subsystem PDFs failed → fallback to full RFP */
                <>
                  <div style={{ width: "100%", fontSize: 12, color: "var(--warning)", marginBottom: 4 }}>
                    ⚠ Subsystem RFP generation failed. Downloading combined RFP instead:
                  </div>
                  {pdfBase64 && (
                    <button className="btn-primary" onClick={downloadPdf} style={{ gap: 6, width: "100%" }}>
                      <svg width="16" height="16" fill="currentColor" viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6zM6 20V4h7v5h5v11H6z"/></svg>
                      Download Full RFP PDF
                    </button>
                  )}
                </>
              ) : (
                /* STATE 3: No decomposition → single RFP (original behavior) */
                pdfBase64 ? (
                  <button className="btn-primary" onClick={downloadPdf} style={{ gap: 6 }}>
                    <svg width="16" height="16" fill="currentColor" viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6zM6 20V4h7v5h5v11H6z"/></svg>
                    Download PDF
                  </button>
                ) : null
              )}
              <button className="btn-outline" onClick={downloadMarkdown} style={{ gap: 6 }}>
                <svg width="16" height="16" fill="currentColor" viewBox="0 0 24 24"><path d="M19 9h-4V3H9v6H5l7 7 7-7zm-8 2V5h2v6h1.17L12 13.17 9.83 11H11zm-6 7h14v2H5v-2z"/></svg>
                Download Markdown
              </button>
              {user && (
                <button
                  className={saved ? "btn-outline" : "btn-primary"}
                  onClick={saveToMyContracts}
                  disabled={saving || saved}
                  style={{ gap: 6 }}
                >
                  {saving ? (
                    <><div style={{ width: 14, height: 14, border: "2px solid rgba(239,236,227,0.3)", borderTop: "2px solid #EFECE3", borderRadius: "50%", animation: "spin 1s linear infinite" }} />Saving...</>
                  ) : saved ? (
                    <><svg width="16" height="16" fill="currentColor" viewBox="0 0 24 24"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41L9 16.17z"/></svg>Saved to My Contracts</>
                  ) : (
                    <><svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4"/></svg>Save to My Contracts</>
                  )}
                </button>
              )}
              <button
                className="btn-ghost"
                onClick={() => {
                  setFlowState("idle");
                  setCurrentQ(0);
                  setAnswers({});
                  setMessages([
                    { role: "bot", text: "Let's generate a new RFP! Starting from the beginning." },
                    { role: "bot", text: RFP_QUESTIONS[0].label },
                  ]);
                  setResult(null);
                  setPdfBase64(null);
                  setDecomposition(null);
                  setProgress(null);
                  setError(null);
                  setSaved(false);
                }}
              >
                Start Over
              </button>
            </div>

            {/* Section preview */}
            <details style={{ marginTop: 16 }}>
              <summary style={{ cursor: "pointer", fontWeight: 600, fontSize: 14, color: "var(--primary)" }}>
                Preview Sections ({Object.keys(result.sections).length})
              </summary>
              <div style={{ marginTop: 8, maxHeight: 300, overflowY: "auto" }}>
                {Object.entries(result.sections).map(([key, val]) => (
                  <div key={key} style={{ marginBottom: 12, padding: "8px 12px", background: "var(--surface)", borderRadius: 8, fontSize: 13 }}>
                    <div style={{ fontWeight: 600, marginBottom: 4, color: "var(--primary)" }}>
                      {result.sectionLabels[key] || key}
                    </div>
                    <div style={{ whiteSpace: "pre-wrap", color: "var(--muted)", maxHeight: 100, overflow: "hidden" }}>
                      {val.slice(0, 300)}{val.length > 300 ? "..." : ""}
                    </div>
                  </div>
                ))}
              </div>
            </details>
          </div>
        )}

        <div ref={chatEndRef} />
      </div>

      {/* Input area */}
      <div style={{ padding: "12px 20px", borderTop: "1px solid var(--card-border)" }}>
        {flowState === "idle" && !allQuestionsAnswered && currentQuestion && (
          <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
            {currentQuestion.options ? (
              <div style={{ flex: 1, display: "flex", gap: 6, flexWrap: "wrap" }}>
                {currentQuestion.options.map((opt) => (
                  <button key={opt} className="btn-outline" style={{ fontSize: 13, padding: "6px 16px" }} onClick={() => submitAnswer(opt)}>
                    {opt}
                  </button>
                ))}
              </div>
            ) : currentQuestion.isTextarea ? (
              <textarea
                className="input-field"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={currentQuestion.placeholder}
                rows={2}
                style={{ flex: 1, resize: "none" }}
              />
            ) : (
              <input
                className="input-field"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={currentQuestion.placeholder}
                style={{ flex: 1 }}
              />
            )}
            <div style={{ display: "flex", gap: 6 }}>
              {!currentQuestion.options && (
                <button className="btn-primary" style={{ fontSize: 13, padding: "6px 16px" }} onClick={() => submitAnswer(inputValue)}>
                  Send
                </button>
              )}
              {!currentQuestion.isMetadata && !currentQuestion.options && (
                <button className="btn-ghost" style={{ fontSize: 13, padding: "6px 12px" }} onClick={() => submitAnswer("auto")}>
                  Auto
                </button>
              )}
            </div>
          </div>
        )}

        {flowState === "idle" && allQuestionsAnswered && (
          <button className="btn-primary" style={{ width: "100%", padding: "12px 20px", fontSize: 15 }} onClick={startGeneration}>
            <svg width="18" height="18" fill="currentColor" viewBox="0 0 24 24"><path d="M9.4 16.6L4.8 12l4.6-4.6L8 6l-6 6 6 6 1.4-1.4zm5.2 0L19.2 12l-4.6-4.6L16 6l6 6-6 6-1.4-1.4z"/></svg>
            Generate RFP
          </button>
        )}

        {flowState === "generating" && (
          <div style={{ textAlign: "center", color: "var(--muted)", fontSize: 13, padding: 8 }}>
            Pipeline running... {formatTime(elapsed)} elapsed
          </div>
        )}
      </div>
    </div>
  );
}
