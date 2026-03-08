"use client";

import { useEffect, useState } from "react";
import { doc, getDoc, collection, query, where, onSnapshot, updateDoc, addDoc, getDocs, Timestamp } from "firebase/firestore";
import { db } from "@/services/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { useParams } from "next/navigation";
import Link from "next/link";
import { runFullPipeline, ProposalAnalysis, JudgeResult, FullPipelineResult } from "@/services/aiService";
import { generateProposalPDF } from "@/services/pdfGenerator";

function normalizeDoc(data: any): any {
  const result: any = {};
  for (const key of Object.keys(data)) {
    const val = data[key];
    if (val instanceof Timestamp) {
      result[key] = val.toDate().toLocaleDateString();
    } else {
      result[key] = val;
    }
  }
  return result;
}

/** Short display value for budget/deadline cards */
function shortValue(raw: string | undefined, fallback: string): string {
  if (!raw) return fallback;
  const s = raw.trim();
  if (s.length <= 22) return s;
  const dot = s.indexOf(".");
  if (dot > 0 && dot <= 30) return s.slice(0, dot + 1);
  return s.slice(0, 20) + "…";
}

function downloadPdfFromBase64(base64: string, filename: string) {
  const byteChars = atob(base64);
  const bytes = new Uint8Array(byteChars.length);
  for (let i = 0; i < byteChars.length; i++) bytes[i] = byteChars.charCodeAt(i);
  const blob = new Blob([bytes], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export default function ContractDetailPage() {
  const params = useParams();
  const contractId = params.id as string;
  const { user, profile } = useAuth();
  const [contract, setContract] = useState<any>(null);
  const [proposals, setProposals] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Owner tabs
  const [ownerTab, setOwnerTab] = useState<"details" | "responses">("details");

  // AI analysis — 3-agent pipeline
  const [analyses, setAnalyses] = useState<Record<string, ProposalAnalysis>>({});
  const [judgeResult, setJudgeResult] = useState<JudgeResult | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisProgress, setAnalysisProgress] = useState<string>("");
  const [acceptingId, setAcceptingId] = useState<string | null>(null);

  useEffect(() => {
    const fetchContract = async () => {
      try {
        const snap = await getDoc(doc(db, "contracts", contractId));
        if (snap.exists()) setContract({ contract_id: snap.id, ...normalizeDoc(snap.data()) });
      } catch (err) {
        console.error("Failed to fetch contract:", err);
      } finally {
        setLoading(false);
      }
    };
    fetchContract();
  }, [contractId]);

  useEffect(() => {
    const q = query(collection(db, "proposals"), where("contract_id", "==", contractId));
    const unsub = onSnapshot(q, (snap) => {
      setProposals(snap.docs.map((d) => ({ proposal_id: d.id, ...normalizeDoc(d.data()) })));
    });
    return () => unsub();
  }, [contractId]);

  const runAIAnalysis = async () => {
    if (!contract || proposals.length === 0) return;
    setAnalyzing(true);
    setAnalysisProgress("Starting 3-agent pipeline...");
    try {
      setAnalysisProgress(`Agent 1 (Extractor) + Agent 2 (Scorer): Processing ${proposals.length} vendor(s)...`);

      const vendors = proposals.map((p: any) => ({
        vendor_name: p.vendor_name,
        price: p.price,
        timeline: p.timeline,
        experience: p.experience,
        proposal_data: p.proposal_data,
      }));

      const result: FullPipelineResult = await runFullPipeline(
        {
          title: contract.title,
          description: contract.description,
          budget: contract.budget,
          deadline: contract.deadline,
          certifications: contract.required_certifications,
        },
        vendors
      );

      // Map scores to proposal IDs
      const newAnalyses: Record<string, ProposalAnalysis> = {};
      for (let i = 0; i < proposals.length; i++) {
        const p = proposals[i];
        const score = result.vendor_scores[i];
        if (score) {
          newAnalyses[p.proposal_id] = score;
          await updateDoc(doc(db, "proposals", p.proposal_id), {
            ai_score: score.overall_score,
            risk_level: score.risk_flags.length > 0 ? "High" : "Low",
          });
        }
      }
      setAnalyses(newAnalyses);

      // Agent 3 Judge result
      if (result.judge) {
        setJudgeResult(result.judge);
        setAnalysisProgress("Agent 3 (Judge): Comparative analysis complete!");
      } else {
        setAnalysisProgress("Scoring complete (Judge skipped — only 1 vendor)");
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error("Pipeline error:", msg);
      setAnalysisProgress(`Error: ${msg}`);
    }
    setAnalyzing(false);
  };

  const acceptProposal = async (proposalId: string) => {
    if (!contract || !user || acceptingId) return;
    const confirmed = window.confirm("Accept this proposal? All other proposals will be rejected.");
    if (!confirmed) return;
    setAcceptingId(proposalId);
    try {
      const acceptedProposal = proposals.find((p: any) => p.proposal_id === proposalId);
      if (!acceptedProposal) throw new Error("Proposal not found");
      const ownerName = profile?.company_name || user.displayName || user.email || "Contract Owner";

      // 1. Mark accepted proposal
      await updateDoc(doc(db, "proposals", proposalId), { status: "accepted", accepted_at: Timestamp.now() });

      // 2. Reject all other proposals + send rejection messages/notifications
      const otherProposals = proposals.filter((p: any) => p.proposal_id !== proposalId);
      for (const p of otherProposals) {
        await updateDoc(doc(db, "proposals", p.proposal_id), { status: "rejected", rejected_at: Timestamp.now() });
        await addDoc(collection(db, "messages"), {
          sender_id: user.uid, receiver_id: p.vendor_id,
          text: `Thank you for your proposal for "${contract.title}". After careful review, we have decided to go with another vendor. We appreciate your effort and hope to collaborate in the future.`,
          timestamp: Timestamp.now(),
        });
        await addDoc(collection(db, "notifications"), {
          user_id: p.vendor_id, type: "proposal_rejected",
          message: `Your proposal for "${contract.title}" was not selected.`,
          read: false, timestamp: Timestamp.now(),
        });
      }

      // 3. Close the contract
      await updateDoc(doc(db, "contracts", contractId), { status: "closed" });

      // 4. Send acceptance message + notification to winner
      await addDoc(collection(db, "messages"), {
        sender_id: user.uid, receiver_id: acceptedProposal.vendor_id,
        text: `Congratulations! Your proposal for "${contract.title}" has been accepted by ${ownerName}. We look forward to working with you. Please reach out to discuss next steps.`,
        timestamp: Timestamp.now(),
      });
      await addDoc(collection(db, "notifications"), {
        user_id: acceptedProposal.vendor_id, type: "proposal_accepted",
        message: `Your proposal for "${contract.title}" has been accepted!`,
        read: false, timestamp: Timestamp.now(),
      });

      // 5. Send email via API
      const vendorSnap = await getDoc(doc(db, "users", acceptedProposal.vendor_id));
      const vendorEmail = vendorSnap.data()?.email;
      let emailSent = false;
      if (vendorEmail) {
        try {
          const res = await fetch("/api/proposals/accept", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              vendorEmail, vendorName: acceptedProposal.vendor_name,
              contractTitle: contract.title, acceptedByName: ownerName,
              price: acceptedProposal.price, timeline: acceptedProposal.timeline,
            }),
          });
          const data = await res.json();
          emailSent = data.emailSent;
        } catch { /* email is best-effort */ }
      }

      alert(`Proposal by ${acceptedProposal.vendor_name} accepted! ${otherProposals.length} other proposal(s) rejected.${emailSent ? " Email sent." : ""}`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      alert(`Error: ${msg}`);
    }
    setAcceptingId(null);
  };

  if (loading) return <div className="flex justify-center py-20 text-[var(--muted)]"><div className="w-8 h-8 border-3 border-[var(--primary)] border-t-transparent rounded-full animate-spin" /></div>;
  if (!contract) return <div className="flex justify-center py-20 text-[var(--muted)]">Contract not found.</div>;

  const isOwner = user?.uid === contract.posted_by;
  const sortedProposals = [...proposals].sort((a, b) => {
    const sA = analyses[a.proposal_id]?.overall_score ?? a.ai_score ?? 0;
    const sB = analyses[b.proposal_id]?.overall_score ?? b.ai_score ?? 0;
    return sB - sA;
  });

  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      {/* Back link */}
      <Link href="/contracts" className="inline-flex items-center gap-1 text-sm text-[var(--muted)] hover:text-[var(--primary)] mb-5 transition-colors">
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7"/></svg>
        Back to Contracts
      </Link>

      {/* Contract Header */}
      <div className="card mb-4">
        <div className="flex justify-between items-start mb-4">
          <div className="flex-1 min-w-0">
            <h1 className="text-2xl font-semibold text-[var(--foreground)]">{contract.title}</h1>
            <p className="text-sm text-[var(--muted)] mt-1 flex items-center gap-1.5">
              Posted by {contract.posted_by_name}
              {contract.poster_verified && (
                <svg className="w-4 h-4 text-[var(--accent)]" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd"/></svg>
              )}
              <span className="mx-1">·</span>
              {contract.created_at}
            </p>
          </div>
          <span className={`shrink-0 ml-3 ${contract.status === "open" ? "badge-open" : "badge-closed"}`}>
            {contract.status}
          </span>
        </div>

        <p className="text-[var(--muted)] mb-5 leading-relaxed">{contract.description}</p>

        {/* Key details */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-5">
          {[
            { label: "Budget", value: shortValue(contract.budget, "TBD"), title: contract.budget },
            { label: "Deadline", value: shortValue(contract.deadline, "TBD"), title: contract.deadline },
            { label: "Industry", value: contract.industry || "N/A" },
            { label: "Proposals", value: String(proposals.length) },
          ].map((item) => (
            <div key={item.label} className="bg-[var(--surface)] border border-[var(--divider)] rounded-xl p-4 min-h-[80px] flex flex-col">
              <p className="text-[10px] uppercase tracking-wider font-semibold text-[var(--muted)] mb-2">{item.label}</p>
              <p className="text-sm font-semibold text-[var(--foreground)] leading-snug break-words" title={item.title || item.value}>{item.value}</p>
            </div>
          ))}
        </div>

        {/* Full budget & deadline text (expandable if truncated) */}
        {(contract.budget?.length > 60 || contract.deadline?.length > 60) && (
          <details className="mb-4 group">
            <summary className="text-xs text-[var(--primary)] cursor-pointer font-medium">View full budget &amp; timeline details</summary>
            <div className="mt-2 space-y-2 text-sm text-[var(--muted)] bg-[var(--surface)] rounded-lg p-4 border border-[var(--divider)]">
              {contract.budget?.length > 60 && (
                <div><p className="text-xs font-semibold text-[var(--foreground)] mb-0.5">Budget</p><p className="leading-relaxed">{contract.budget}</p></div>
              )}
              {contract.deadline?.length > 60 && (
                <div><p className="text-xs font-semibold text-[var(--foreground)] mb-0.5">Timeline</p><p className="leading-relaxed">{contract.deadline}</p></div>
              )}
            </div>
          </details>
        )}

        {/* Download RFP PDF */}
        {contract.rfp_pdf_base64 && (
          <button
            onClick={() => downloadPdfFromBase64(contract.rfp_pdf_base64, `${contract.title || "RFP"}.pdf`)}
            className="inline-flex items-center gap-2 bg-[var(--primary)] text-[#EFECE3] px-5 py-2.5 rounded-lg text-sm font-semibold hover:bg-[var(--primary-hover)] transition-all shadow-sm mb-4"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
            Download RFP PDF
          </button>
        )}

        {contract.required_certifications && (
          <p className="text-xs text-[var(--muted)] mb-4">Required Certifications: <span className="font-medium text-[var(--foreground)]">{contract.required_certifications}</span></p>
        )}
        {contract.mission_objective && (
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-[var(--foreground)] mb-1">Mission Objective</h3>
            <p className="text-sm text-[var(--muted)] leading-relaxed">{contract.mission_objective}</p>
          </div>
        )}
      </div>

      {/* RFP Document Section */}
      {contract.rfp_document && (
        <div className="card mb-4">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 bg-[var(--primary-light)] rounded-xl flex items-center justify-center">
              <svg className="w-5 h-5 text-[var(--primary)]" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
            </div>
            <div>
              <h2 className="text-lg font-semibold text-[var(--foreground)]">{contract.rfp_file_name ? `RFP: ${contract.rfp_file_name}` : "RFP Document"}</h2>
              <p className="text-xs text-[var(--muted)]">Uploaded by {contract.posted_by_name}</p>
            </div>
          </div>
          <div className="bg-[var(--surface)] rounded-xl p-5 text-sm text-[var(--muted)] whitespace-pre-wrap font-mono max-h-[500px] overflow-y-auto border border-[var(--divider)] leading-relaxed">
            {contract.rfp_document.startsWith("data:") ? (
              <div className="text-center py-8">
                <svg className="w-12 h-12 text-[var(--muted)] mx-auto mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
                <p className="text-[var(--muted)] font-medium mb-2">Binary document attached</p>
                <a href={contract.rfp_document} download={contract.rfp_file_name || "rfp-document"} className="inline-flex items-center gap-2 bg-[var(--primary)] text-[#EFECE3] px-5 py-2 rounded-lg text-sm font-semibold hover:bg-[var(--primary-hover)] transition-all">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/></svg>
                  Download Document
                </a>
              </div>
            ) : (
              contract.rfp_document
            )}
          </div>
        </div>
      )}

      {/* RFP Sections (generated via pipeline) */}
      {contract.rfp_sections && Object.keys(contract.rfp_sections).length > 0 && (
        <div className="card mb-4">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 bg-[var(--primary-light)] rounded-xl flex items-center justify-center">
              <svg className="w-5 h-5 text-[var(--primary)]" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
            </div>
            <div>
              <h2 className="text-lg font-semibold text-[var(--foreground)]">RFP Sections</h2>
              <p className="text-xs text-[var(--muted)]">{Object.keys(contract.rfp_sections).length} sections generated</p>
            </div>
          </div>
          <div className="space-y-2">
            {Object.entries(contract.rfp_sections).map(([key, content]: [string, any]) => {
              const label = contract.rfp_section_labels?.[key] || key.replace(/_/g, " ").replace(/\b\w/g, (c: string) => c.toUpperCase());
              return (
                <details key={key} className="group border border-[var(--divider)] rounded-lg overflow-hidden">
                  <summary className="px-4 py-3 cursor-pointer text-sm font-medium text-[var(--foreground)] hover:bg-[var(--surface)] transition-colors flex items-center justify-between">
                    {label}
                    <svg className="w-4 h-4 text-[var(--muted)] group-open:rotate-180 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7"/></svg>
                  </summary>
                  <div className="px-4 pb-4 text-sm text-[var(--muted)] leading-relaxed whitespace-pre-wrap">{String(content)}</div>
                </details>
              );
            })}
          </div>
        </div>
      )}

      {/* Apply Button for vendors */}
      {user && !isOwner && contract.status === "open" && (
        <div className="bg-[var(--surface)] rounded-xl border border-[var(--divider)] p-6 mb-4">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-[var(--foreground)]">Interested in this contract?</h2>
              <p className="text-sm text-[var(--muted)] mt-0.5">Submit your vendor proposal to compete for this project.</p>
            </div>
            <Link href={`/contracts/${contractId}/apply`} className="btn-primary shrink-0">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
              Apply Now
            </Link>
          </div>
        </div>
      )}

      {/* Not signed in prompt */}
      {!user && contract.status === "open" && (
        <div className="card mb-4 text-center">
          <p className="text-sm text-[var(--muted)] mb-3">Sign in to submit a proposal for this contract.</p>
          <Link href="/login" className="btn-primary inline-flex">Sign In</Link>
        </div>
      )}

      {/* Non-owner proposal count */}
      {!isOwner && proposals.length > 0 && (
        <div className="card mb-4">
          <p className="text-sm text-[var(--muted)]"><span className="font-semibold text-[var(--foreground)]">{proposals.length}</span> proposal{proposals.length !== 1 ? "s" : ""} have been submitted for this contract.</p>
        </div>
      )}

      {/* Owner Section: Vendor Responses */}
      {isOwner && (
        <div className="card !p-0 overflow-hidden">
          <div className="flex border-b border-[var(--divider)]">
            <button onClick={() => setOwnerTab("details")} className={`tab-btn flex-1 justify-center ${ownerTab === "details" ? "active" : ""}`}>
              Contract Info
            </button>
            <button onClick={() => setOwnerTab("responses")} className={`tab-btn flex-1 justify-center ${ownerTab === "responses" ? "active" : ""}`}>
              Vendor Responses ({proposals.length})
            </button>
          </div>

          {ownerTab === "details" && (
            <div className="p-6">
              <p className="text-sm text-[var(--muted)]">This is your contract. Vendors can browse and apply from the marketplace. You can view all vendor responses in the &quot;Vendor Responses&quot; tab.</p>
            </div>
          )}

          {ownerTab === "responses" && (
            <div className="p-6">
              {proposals.length === 0 ? (
                <p className="text-sm text-[var(--muted)] text-center py-8">No proposals received yet.</p>
              ) : (
                <div className="space-y-5">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm text-[var(--muted)]">{proposals.length} proposal{proposals.length !== 1 ? "s" : ""} received</p>
                      {analysisProgress && <p className="text-xs text-[var(--primary)] mt-1">{analysisProgress}</p>}
                    </div>
                    <button onClick={runAIAnalysis} disabled={analyzing} className="inline-flex items-center gap-2 bg-[var(--primary)] text-[#EFECE3] px-5 py-2 rounded-lg text-sm font-medium hover:bg-[var(--primary-hover)] disabled:opacity-50 transition-all shadow-sm">
                      {analyzing ? <><div className="w-3.5 h-3.5 border-2 border-[#EFECE3]/30 border-t-[#EFECE3] rounded-full animate-spin" />Analyzing...</> : <><svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z"/></svg>Run AI Analysis</>}
                    </button>
                  </div>

                  {/* ═══ Agent 3 — Judge Recommendation View ═══ */}
                  {judgeResult?.final_recommendation_view && (
                    <div className="bg-[var(--success-light)] border border-[var(--success)]/30 rounded-xl p-5 space-y-3">
                      <div className="flex items-center gap-2 mb-1">
                        <svg className="w-5 h-5 text-[var(--success)]" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
                        <p className="text-sm font-bold text-[var(--success)]">AI Judge Recommendation</p>
                      </div>
                      <p className="text-lg font-semibold text-[var(--success)]">{judgeResult.final_recommendation_view.recommended_vendor}</p>
                      <p className="text-sm font-medium text-[var(--success)]">{judgeResult.final_recommendation_view.headline}</p>
                      <p className="text-sm text-[var(--success)]">{judgeResult.final_recommendation_view.summary}</p>

                      {judgeResult.final_recommendation_view.why_this_vendor_won?.length > 0 && (
                        <div>
                          <p className="text-xs font-semibold text-[var(--success)] mb-1">Why this vendor won:</p>
                          <ul className="text-xs text-[var(--success)] list-disc list-inside space-y-0.5">
                            {judgeResult.final_recommendation_view.why_this_vendor_won.map((r: string, i: number) => <li key={i}>{r}</li>)}
                          </ul>
                        </div>
                      )}

                      {judgeResult.final_recommendation_view.key_tradeoffs?.length > 0 && (
                        <div>
                          <p className="text-xs font-semibold text-[var(--warning)] mb-1">Key tradeoffs:</p>
                          <ul className="text-xs text-[var(--warning)] list-disc list-inside space-y-0.5">
                            {judgeResult.final_recommendation_view.key_tradeoffs.map((t: string, i: number) => <li key={i}>{t}</li>)}
                          </ul>
                        </div>
                      )}

                      {judgeResult.final_recommendation_view.other_vendors_snapshot?.length > 0 && (
                        <div className="mt-2 pt-2 border-t border-[var(--success)]/30">
                          <p className="text-xs font-semibold text-[var(--muted)] mb-2">Other Vendors</p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {judgeResult.final_recommendation_view.other_vendors_snapshot.map((v: any, i: number) => (
                              <div key={i} className="bg-[var(--surface)] rounded-lg p-2.5 border border-[var(--divider)]">
                                <div className="flex justify-between items-center mb-0.5">
                                  <p className="text-xs font-medium text-[var(--foreground)]">{v.vendor_name}</p>
                                  <span className={`text-xs font-bold ${v.score >= 70 ? "text-[var(--success)]" : v.score >= 50 ? "text-[var(--warning)]" : "text-[var(--danger)]"}`}>{v.score}</span>
                                </div>
                                <p className={`text-xs font-medium ${v.label === "Strong Candidate" ? "text-[var(--primary)]" : v.label === "Qualified but Weaker Fit" ? "text-[var(--warning)]" : v.label === "High Risk" || v.label === "Not Recommended" ? "text-[var(--danger)]" : "text-[var(--muted)]"}`}>{v.label}</p>
                                <p className="text-xs text-[var(--muted)] mt-0.5">{v.note}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* ═══ Agent 3 — Comparative Ranking (collapsible) ═══ */}
                  {judgeResult?.comparative_analysis && (
                    <details className="group">
                      <summary className="text-sm text-[var(--primary)] hover:text-[var(--primary-hover)] cursor-pointer font-medium flex items-center gap-1.5">
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"/></svg>
                        View Comparative Ranking
                      </summary>
                      <div className="mt-3 space-y-2">
                        <p className="text-sm text-[var(--muted)]">{judgeResult.comparative_analysis.selection_summary}</p>
                        {judgeResult.comparative_analysis.ranking?.map((r: any, i: number) => (
                          <div key={i} className={`border rounded-lg p-3 ${i === 0 ? "border-[var(--success)] bg-[var(--success-light)]" : "border-[var(--divider)]"}`}>
                            <div className="flex justify-between items-center mb-1">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-bold text-[var(--muted)]">#{i + 1}</span>
                                <p className="text-sm font-semibold text-[var(--foreground)]">{r.vendor_name}</p>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                                  r.comparative_recommendation === "Best Fit" ? "bg-[var(--success-light)] text-[var(--success)]" :
                                  r.comparative_recommendation === "Strong Candidate" ? "bg-[var(--primary-light)] text-[var(--primary)]" :
                                  r.comparative_recommendation === "Qualified but Weaker Fit" ? "bg-[var(--warning-light)] text-[var(--warning)]" :
                                  r.comparative_recommendation === "High Risk" ? "bg-[var(--danger-light)] text-[var(--danger)]" :
                                  "bg-[var(--surface)] text-[var(--muted)]"
                                }`}>{r.comparative_recommendation}</span>
                                <span className={`text-sm font-bold ${r.final_score >= 70 ? "text-[var(--success)]" : r.final_score >= 50 ? "text-[var(--warning)]" : "text-[var(--danger)]"}`}>{r.final_score}</span>
                              </div>
                            </div>
                            <p className="text-xs text-[var(--muted)]">{r.why}</p>
                          </div>
                        ))}
                      </div>
                    </details>
                  )}

                  {/* ═══ Fallback: Simple best vendor when no Judge yet ═══ */}
                  {!judgeResult && sortedProposals.length > 0 && (analyses[sortedProposals[0].proposal_id]) && (
                    <div className="bg-[var(--success-light)] border border-[var(--success)]/30 rounded-xl p-5">
                      <p className="text-sm font-semibold text-[var(--success)] mb-1">Top Scored Vendor</p>
                      <p className="text-[var(--success)] font-medium">{sortedProposals[0].vendor_name}</p>
                      <p className="text-sm text-[var(--success)]">
                        Score: {analyses[sortedProposals[0].proposal_id]?.overall_score}/100 · {analyses[sortedProposals[0].proposal_id]?.independent_recommendation}
                      </p>
                    </div>
                  )}

                  {/* ═══ Individual Proposal Cards with Agent 2 Scores ═══ */}
                  {sortedProposals.map((p, idx) => {
                    const analysis = analyses[p.proposal_id];
                    const score = analysis?.overall_score ?? p.ai_score;
                    const risk = analysis?.risk_flags?.length ? "High" : p.risk_level || "Pending";
                    const isAccepted = p.status === "accepted";
                    const isRejected = p.status === "rejected";
                    const hasDecision = proposals.some((pr: any) => pr.status === "accepted" || pr.status === "rejected");
                    return (
                      <div key={p.proposal_id} className={`border rounded-xl p-5 ${
                        isAccepted ? "border-[var(--success)] bg-[var(--success-light)] ring-2 ring-[var(--success)]/30" :
                        isRejected ? "border-[var(--danger)]/40 bg-[var(--danger-light)] opacity-70" :
                        idx === 0 && score ? "border-[var(--divider)] ring-2 ring-[var(--success)]/30" :
                        "border-[var(--divider)]"
                      }`}>
                        {/* Status banner */}
                        {isAccepted && (
                          <div className="flex items-center gap-2 mb-3 pb-3 border-b border-[var(--success)]/30">
                            <svg className="w-5 h-5 text-[var(--success)]" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd"/></svg>
                            <span className="text-sm font-semibold text-[var(--success)]">Accepted</span>
                          </div>
                        )}
                        {isRejected && (
                          <div className="flex items-center gap-2 mb-3 pb-3 border-b border-[var(--danger)]/30">
                            <svg className="w-5 h-5 text-[var(--danger)]" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd"/></svg>
                            <span className="text-sm font-semibold text-[var(--danger)]">Rejected</span>
                          </div>
                        )}
                        <div className="flex justify-between items-start mb-2">
                          <div>
                            <p className="font-semibold text-[var(--foreground)]">{p.vendor_name}</p>
                            <p className="text-xs text-[var(--muted)]">{p.proposal_type === "generated" ? "Generated proposal" : "Uploaded proposal"} · {p.created_at}</p>
                          </div>
                          <div className="flex items-center gap-2">
                            {analysis?.independent_recommendation && (
                              <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                                analysis.independent_recommendation === "Strongly Recommended" ? "bg-[var(--success-light)] text-[var(--success)]" :
                                analysis.independent_recommendation === "Recommended" ? "bg-[var(--primary-light)] text-[var(--primary)]" :
                                analysis.independent_recommendation === "Consider" ? "bg-[var(--warning-light)] text-[var(--warning)]" :
                                analysis.independent_recommendation === "Risky" ? "bg-[var(--danger-light)] text-[var(--danger)]" :
                                "bg-[var(--surface)] text-[var(--muted)]"
                              }`}>{analysis.independent_recommendation}</span>
                            )}
                            <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${risk === "Low" ? "bg-[var(--success-light)] text-[var(--success)]" : risk === "High" ? "bg-[var(--danger-light)] text-[var(--danger)]" : "bg-[var(--surface)] text-[var(--muted)]"}`}>{risk}</span>
                            {score != null && (
                              <span className={`text-sm font-bold ${score >= 70 ? "text-[var(--success)]" : score >= 50 ? "text-[var(--warning)]" : "text-[var(--danger)]"}`}>{score}/100</span>
                            )}
                          </div>
                        </div>
                        <div className="flex gap-4 text-sm text-[var(--muted)] mb-2">
                          <span>Price: <span className="font-medium text-[var(--foreground)]">${p.price}</span></span>
                          <span>Timeline: <span className="font-medium text-[var(--foreground)]">{p.timeline}</span></span>
                        </div>
                        {p.experience && <p className="text-sm text-[var(--muted)] leading-relaxed mb-3">{p.experience}</p>}

                        {p.proposal_data && (
                          <div className="space-y-2">
                            <button
                              onClick={() => {
                                try {
                                  const data = JSON.parse(p.proposal_data);
                                  const pdfDoc = generateProposalPDF(data);
                                  const blob = pdfDoc.output("blob");
                                  const url = URL.createObjectURL(blob);
                                  window.open(url, "_blank");
                                  setTimeout(() => URL.revokeObjectURL(url), 30000);
                                } catch (e) { console.error("PDF generation failed:", e); alert("Failed to generate PDF."); }
                              }}
                              className="inline-flex items-center gap-1.5 text-sm text-[var(--primary)] hover:text-[var(--primary-hover)] font-medium"
                            >
                              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>
                              View PDF
                            </button>
                            <button
                              onClick={() => {
                                try {
                                  const data = JSON.parse(p.proposal_data);
                                  const pdfDoc = generateProposalPDF(data);
                                  pdfDoc.save(p.proposal_file_name || "proposal.pdf");
                                } catch (e) { console.error("PDF download failed:", e); alert("Failed to download PDF."); }
                              }}
                              className="inline-flex items-center gap-1.5 text-sm text-[var(--primary)] hover:text-[var(--primary-hover)] font-medium ml-4"
                            >
                              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                              Download PDF
                            </button>
                          </div>
                        )}

                        {!p.proposal_data && p.proposal_file && (
                          <details className="group">
                            <summary className="text-sm text-[var(--primary)] hover:text-[var(--primary-hover)] cursor-pointer font-medium">View Proposal Document</summary>
                            <div className="mt-2 bg-[var(--surface)] rounded-lg p-4 text-sm text-[var(--muted)] whitespace-pre-wrap font-mono max-h-60 overflow-y-auto border border-[var(--divider)]">
                              {p.proposal_file}
                            </div>
                          </details>
                        )}

                        {/* ═══ Agent 2 — Detailed Scorer Breakdown ═══ */}
                        {analysis && (
                          <div className="mt-3 pt-3 border-t border-[var(--divider)]">
                            <p className="text-sm text-[var(--muted)] mb-2">{analysis.analysis_summary}</p>
                            <div className="grid grid-cols-5 gap-2 text-xs">
                              <div className="bg-[var(--primary-light)] rounded-lg p-2 text-center"><p className="text-[var(--muted)]">Technical</p><p className="font-bold text-[var(--primary)]">{analysis.criterion_scores?.technical_fit?.score ?? "–"}%</p></div>
                              <div className="bg-[var(--success-light)] rounded-lg p-2 text-center"><p className="text-[var(--muted)]">Cost</p><p className="font-bold text-[var(--success)]">{analysis.criterion_scores?.cost_efficiency?.score ?? "–"}%</p></div>
                              <div className="bg-[var(--surface)] rounded-lg p-2 text-center"><p className="text-[var(--muted)]">Experience</p><p className="font-bold text-[var(--primary)]">{analysis.criterion_scores?.relevant_experience?.score ?? "–"}%</p></div>
                              <div className="bg-[var(--warning-light)] rounded-lg p-2 text-center"><p className="text-[var(--muted)]">Timeline</p><p className="font-bold text-[var(--warning)]">{analysis.criterion_scores?.timeline_fit?.score ?? "–"}%</p></div>
                              <div className="bg-[var(--danger-light)] rounded-lg p-2 text-center"><p className="text-[var(--muted)]">Compliance</p><p className="font-bold text-[var(--danger)]">{analysis.criterion_scores?.compliance_completeness?.score ?? "–"}%</p></div>
                            </div>

                            {/* Criterion Reasons (collapsible) */}
                            <details className="mt-2 group">
                              <summary className="text-xs text-[var(--primary)] cursor-pointer font-medium">View detailed reasons</summary>
                              <div className="mt-2 space-y-1.5 text-xs text-[var(--muted)]">
                                {analysis.criterion_scores && Object.entries(analysis.criterion_scores).map(([key, val]: [string, any]) => (
                                  <div key={key} className="bg-[var(--surface)] rounded-lg p-2">
                                    <p className="font-medium text-[var(--foreground)] capitalize">{key.replace(/_/g, " ")}: {val?.score ?? "–"}/100</p>
                                    <p className="text-[var(--muted)]">{val?.reason}</p>
                                  </div>
                                ))}
                              </div>
                            </details>

                            {/* Strengths & Weaknesses */}
                            {(analysis.strengths?.length > 0 || analysis.weaknesses?.length > 0) && (
                              <div className="grid grid-cols-2 gap-2 mt-2">
                                {analysis.strengths?.length > 0 && (
                                  <div>
                                    <p className="text-xs font-medium text-[var(--success)] mb-1">Strengths</p>
                                    <ul className="text-xs text-[var(--success)] list-disc list-inside space-y-0.5">{analysis.strengths.map((s: string, i: number) => <li key={i}>{s}</li>)}</ul>
                                  </div>
                                )}
                                {analysis.weaknesses?.length > 0 && (
                                  <div>
                                    <p className="text-xs font-medium text-[var(--warning)] mb-1">Weaknesses</p>
                                    <ul className="text-xs text-[var(--warning)] list-disc list-inside space-y-0.5">{analysis.weaknesses.map((w: string, i: number) => <li key={i}>{w}</li>)}</ul>
                                  </div>
                                )}
                              </div>
                            )}

                            {analysis.risk_flags?.length > 0 && (
                              <div className="mt-2">
                                <p className="text-xs font-medium text-[var(--danger)]">Risk Flags:</p>
                                <ul className="text-xs text-[var(--danger)] list-disc list-inside">{analysis.risk_flags.map((f: string, i: number) => <li key={i}>{f}</li>)}</ul>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Accept button */}
                        {isOwner && !isAccepted && !isRejected && !hasDecision && (
                          <div className="mt-4 pt-3 border-t border-[var(--divider)] flex justify-end">
                            <button
                              onClick={() => acceptProposal(p.proposal_id)}
                              disabled={!!acceptingId}
                              className="inline-flex items-center gap-2 bg-[var(--success)] text-[#EFECE3] px-5 py-2 rounded-lg text-sm font-medium hover:opacity-90 disabled:opacity-50 transition-all shadow-sm"
                            >
                              {acceptingId === p.proposal_id ? (
                                <><div className="w-3.5 h-3.5 border-2 border-[#EFECE3]/30 border-t-[#EFECE3] rounded-full animate-spin" />Accepting...</>
                              ) : (
                                <><svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7"/></svg>Accept Proposal</>
                              )}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
