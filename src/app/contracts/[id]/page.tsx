"use client";

import { useEffect, useState } from "react";
import { doc, getDoc, collection, query, where, onSnapshot, updateDoc, Timestamp } from "firebase/firestore";
import { db } from "@/services/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { useParams } from "next/navigation";
import Link from "next/link";
import { analyzeProposal, ProposalAnalysis } from "@/services/aiService";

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

export default function ContractDetailPage() {
  const params = useParams();
  const contractId = params.id as string;
  const { user } = useAuth();
  const [contract, setContract] = useState<any>(null);
  const [proposals, setProposals] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Owner tabs
  const [ownerTab, setOwnerTab] = useState<"details" | "responses">("details");

  // AI analysis
  const [analyses, setAnalyses] = useState<Record<string, ProposalAnalysis>>({});
  const [analyzing, setAnalyzing] = useState(false);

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
    const newAnalyses: Record<string, ProposalAnalysis> = {};
    for (const p of proposals) {
      try {
        const analysis = await analyzeProposal({
          contract_title: contract.title,
          contract_description: contract.description,
          contract_budget: contract.budget,
          vendor_price: p.price,
          vendor_timeline: p.timeline,
          vendor_experience: p.experience,
        });
        newAnalyses[p.proposal_id] = analysis;
        await updateDoc(doc(db, "proposals", p.proposal_id), {
          ai_score: analysis.vendor_score,
          risk_level: analysis.risk_flags.length > 0 ? "High" : "Low",
        });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error("Failed to analyze proposal", p.proposal_id, msg);
      }
    }
    setAnalyses(newAnalyses);
    setAnalyzing(false);
  };

  if (loading) return <div className="flex justify-center py-20 text-slate-400">Loading...</div>;
  if (!contract) return <div className="flex justify-center py-20 text-slate-400">Contract not found.</div>;

  const isOwner = user?.uid === contract.posted_by;
  const sortedProposals = [...proposals].sort((a, b) => {
    const sA = analyses[a.proposal_id]?.vendor_score ?? a.ai_score ?? 0;
    const sB = analyses[b.proposal_id]?.vendor_score ?? b.ai_score ?? 0;
    return sB - sA;
  });

  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      {/* Back link */}
      <Link href="/contracts" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-blue-700 mb-5 transition-colors">
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7"/></svg>
        Back to Contracts
      </Link>

      {/* Contract Header */}
      <div className="bg-white rounded-2xl border border-slate-200/60 p-6 sm:p-8 mb-6 shadow-sm">
        <div className="flex justify-between items-start mb-4">
          <div className="flex-1 min-w-0">
            <h1 className="text-2xl font-bold text-slate-900">{contract.title}</h1>
            <p className="text-sm text-slate-400 mt-1 flex items-center gap-1.5">
              Posted by {contract.posted_by_name}
              {contract.poster_verified && (
                <svg className="w-4 h-4 text-emerald-500" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd"/></svg>
              )}
              <span className="mx-1">·</span>
              {contract.created_at}
            </p>
          </div>
          <span className={`text-xs px-3 py-1 rounded-full font-medium shrink-0 ml-3 ${contract.status === "open" ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-600"}`}>
            {contract.status}
          </span>
        </div>

        <p className="text-slate-600 mb-5 leading-relaxed">{contract.description}</p>

        {/* Key details */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm mb-5">
          <div className="bg-slate-50 rounded-xl p-3.5"><p className="text-slate-400 text-xs">Budget</p><p className="font-semibold text-slate-900">${contract.budget}</p></div>
          <div className="bg-slate-50 rounded-xl p-3.5"><p className="text-slate-400 text-xs">Deadline</p><p className="font-semibold text-slate-900">{contract.deadline}</p></div>
          <div className="bg-slate-50 rounded-xl p-3.5"><p className="text-slate-400 text-xs">Industry</p><p className="font-semibold text-slate-900">{contract.industry || "N/A"}</p></div>
          <div className="bg-slate-50 rounded-xl p-3.5"><p className="text-slate-400 text-xs">Proposals</p><p className="font-semibold text-slate-900">{proposals.length}</p></div>
        </div>

        {contract.required_certifications && (
          <p className="text-xs text-slate-500 mb-4">Required Certifications: <span className="font-medium text-slate-700">{contract.required_certifications}</span></p>
        )}
        {contract.mission_objective && (
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-slate-700 mb-1">Mission Objective</h3>
            <p className="text-sm text-slate-600 leading-relaxed">{contract.mission_objective}</p>
          </div>
        )}
      </div>

      {/* RFP Document Section */}
      {contract.rfp_document && (
        <div className="bg-white rounded-2xl border border-slate-200/60 p-6 sm:p-8 mb-6 shadow-sm">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 bg-blue-50 rounded-xl flex items-center justify-center">
              <svg className="w-5 h-5 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
            </div>
            <div>
              <h2 className="text-lg font-semibold text-slate-900">{contract.rfp_file_name ? `RFP: ${contract.rfp_file_name}` : "RFP Document"}</h2>
              <p className="text-xs text-slate-400">Uploaded by {contract.posted_by_name}</p>
            </div>
          </div>
          <div className="bg-slate-50 rounded-xl p-5 text-sm text-slate-600 whitespace-pre-wrap font-mono max-h-[500px] overflow-y-auto border border-slate-200/60 leading-relaxed">
            {contract.rfp_document.startsWith("data:") ? (
              <div className="text-center py-8">
                <svg className="w-12 h-12 text-slate-300 mx-auto mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
                <p className="text-slate-500 font-medium mb-2">Binary document attached</p>
                <a href={contract.rfp_document} download={contract.rfp_file_name || "rfp-document"} className="inline-flex items-center gap-2 bg-blue-700 text-white px-5 py-2 rounded-lg text-sm font-semibold hover:bg-blue-800 transition-all">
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

      {/* Apply Button for vendors */}
      {user && !isOwner && contract.status === "open" && (
        <div className="bg-gradient-to-r from-blue-50 to-violet-50 rounded-2xl border border-blue-200/60 p-6 mb-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Interested in this contract?</h2>
              <p className="text-sm text-slate-500 mt-0.5">Submit your vendor proposal to compete for this project.</p>
            </div>
            <Link href={`/contracts/${contractId}/apply`} className="inline-flex items-center gap-2 bg-blue-700 text-white px-7 py-3 rounded-lg text-sm font-semibold hover:bg-blue-800 transition-all shadow-sm shrink-0">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
              Apply Now
            </Link>
          </div>
        </div>
      )}

      {/* Not signed in prompt */}
      {!user && contract.status === "open" && (
        <div className="bg-slate-50 rounded-2xl border border-slate-200/60 p-6 mb-6 text-center">
          <p className="text-sm text-slate-500 mb-3">Sign in to submit a proposal for this contract.</p>
          <Link href="/login" className="inline-flex items-center gap-2 bg-blue-700 text-white px-6 py-2.5 rounded-lg text-sm font-semibold hover:bg-blue-800 transition-all shadow-sm">
            Sign In
          </Link>
        </div>
      )}

      {/* Non-owner proposal count */}
      {!isOwner && proposals.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200/60 p-5 mb-6 shadow-sm">
          <p className="text-sm text-slate-500"><span className="font-semibold text-slate-700">{proposals.length}</span> proposal{proposals.length !== 1 ? "s" : ""} have been submitted for this contract.</p>
        </div>
      )}

      {/* Owner Section: Vendor Responses */}
      {isOwner && (
        <div className="bg-white rounded-2xl border border-slate-200/60 shadow-sm overflow-hidden">
          <div className="flex border-b border-slate-200/60">
            <button onClick={() => setOwnerTab("details")} className={`flex-1 px-6 py-3 text-sm font-medium text-center transition-all ${ownerTab === "details" ? "text-blue-700 border-b-2 border-blue-700 bg-blue-50/40" : "text-slate-500 hover:text-slate-700"}`}>
              Contract Info
            </button>
            <button onClick={() => setOwnerTab("responses")} className={`flex-1 px-6 py-3 text-sm font-medium text-center transition-all ${ownerTab === "responses" ? "text-blue-700 border-b-2 border-blue-700 bg-blue-50/40" : "text-slate-500 hover:text-slate-700"}`}>
              Vendor Responses ({proposals.length})
            </button>
          </div>

          {ownerTab === "details" && (
            <div className="p-6">
              <p className="text-sm text-slate-400">This is your contract. Vendors can browse and apply from the marketplace. You can view all vendor responses in the &quot;Vendor Responses&quot; tab.</p>
            </div>
          )}

          {ownerTab === "responses" && (
            <div className="p-6">
              {proposals.length === 0 ? (
                <p className="text-sm text-slate-400 text-center py-8">No proposals received yet.</p>
              ) : (
                <div className="space-y-5">
                  <div className="flex items-center justify-between">
                    <p className="text-sm text-slate-500">{proposals.length} proposal{proposals.length !== 1 ? "s" : ""} received</p>
                    <button onClick={runAIAnalysis} disabled={analyzing} className="inline-flex items-center gap-2 bg-violet-600 text-white px-5 py-2 rounded-lg text-sm font-medium hover:bg-violet-700 disabled:opacity-50 transition-all shadow-sm">
                      {analyzing ? <><div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />Analyzing...</> : <><svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z"/></svg>Run AI Analysis</>}
                    </button>
                  </div>

                  {/* Best Vendor */}
                  {sortedProposals.length > 0 && (analyses[sortedProposals[0].proposal_id] || sortedProposals[0].ai_score) && (
                    <div className="bg-emerald-50 border border-emerald-200/60 rounded-xl p-5">
                      <p className="text-sm font-semibold text-emerald-800 mb-1">Recommended Vendor</p>
                      <p className="text-emerald-700 font-medium">{sortedProposals[0].vendor_name}</p>
                      <p className="text-sm text-emerald-600">
                        Score: {analyses[sortedProposals[0].proposal_id]?.vendor_score ?? sortedProposals[0].ai_score}/100 · Price: ${sortedProposals[0].price} · Timeline: {sortedProposals[0].timeline}
                      </p>
                      {analyses[sortedProposals[0].proposal_id]?.recommendation && (
                        <p className="text-sm text-emerald-600 mt-1">{analyses[sortedProposals[0].proposal_id].recommendation}</p>
                      )}
                    </div>
                  )}

                  {/* Proposals */}
                  {sortedProposals.map((p, idx) => {
                    const analysis = analyses[p.proposal_id];
                    const score = analysis?.vendor_score ?? p.ai_score;
                    const risk = analysis?.risk_flags?.length ? "High" : p.risk_level || "Pending";
                    return (
                      <div key={p.proposal_id} className={`border border-slate-200/60 rounded-xl p-5 ${idx === 0 && score ? "ring-2 ring-emerald-200" : ""}`}>
                        <div className="flex justify-between items-start mb-2">
                          <div>
                            <p className="font-semibold text-slate-900">{p.vendor_name}</p>
                            <p className="text-xs text-slate-400">{p.proposal_type === "generated" ? "Generated proposal" : "Uploaded proposal"} · {p.created_at}</p>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${risk === "Low" ? "bg-emerald-50 text-emerald-700" : risk === "High" ? "bg-red-50 text-red-600" : "bg-slate-100 text-slate-400"}`}>{risk}</span>
                            {score != null && (
                              <span className={`text-sm font-bold ${score >= 70 ? "text-emerald-600" : score >= 50 ? "text-amber-600" : "text-red-600"}`}>{score}/100</span>
                            )}
                          </div>
                        </div>
                        <div className="flex gap-4 text-sm text-slate-500 mb-2">
                          <span>Price: <span className="font-medium text-slate-700">${p.price}</span></span>
                          <span>Timeline: <span className="font-medium text-slate-700">{p.timeline}</span></span>
                        </div>
                        {p.experience && <p className="text-sm text-slate-500 leading-relaxed mb-3">{p.experience}</p>}

                        {p.proposal_file && (
                          <details className="group">
                            <summary className="text-sm text-blue-600 hover:text-blue-700 cursor-pointer font-medium">View Proposal Document</summary>
                            <div className="mt-2 bg-slate-50 rounded-lg p-4 text-sm text-slate-600 whitespace-pre-wrap font-mono max-h-60 overflow-y-auto border border-slate-200/60">
                              {p.proposal_file.startsWith("data:") ? (
                                <a href={p.proposal_file} download={p.proposal_file_name || "proposal"} className="text-blue-600 hover:underline">Download Document</a>
                              ) : (
                                p.proposal_file
                              )}
                            </div>
                          </details>
                        )}

                        {analysis && (
                          <div className="mt-3 pt-3 border-t border-slate-100">
                            <p className="text-sm text-slate-500 mb-2">{analysis.analysis_summary}</p>
                            <div className="grid grid-cols-5 gap-2 text-xs">
                              <div className="bg-blue-50 rounded-lg p-2 text-center"><p className="text-slate-400">Technical</p><p className="font-bold text-blue-600">{analysis.breakdown.technical_fit}%</p></div>
                              <div className="bg-green-50 rounded-lg p-2 text-center"><p className="text-slate-400">Cost</p><p className="font-bold text-green-600">{analysis.breakdown.cost_efficiency}%</p></div>
                              <div className="bg-purple-50 rounded-lg p-2 text-center"><p className="text-slate-400">Experience</p><p className="font-bold text-purple-600">{analysis.breakdown.experience}%</p></div>
                              <div className="bg-yellow-50 rounded-lg p-2 text-center"><p className="text-slate-400">Timeline</p><p className="font-bold text-yellow-600">{analysis.breakdown.timeline}%</p></div>
                              <div className="bg-red-50 rounded-lg p-2 text-center"><p className="text-slate-400">Compliance</p><p className="font-bold text-red-600">{analysis.breakdown.compliance}%</p></div>
                            </div>
                            {analysis.risk_flags.length > 0 && (
                              <div className="mt-2">
                                <p className="text-xs font-medium text-red-600">Risk Flags:</p>
                                <ul className="text-xs text-red-500 list-disc list-inside">{analysis.risk_flags.map((f, i) => <li key={i}>{f}</li>)}</ul>
                              </div>
                            )}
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
