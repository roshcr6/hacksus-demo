"use client";

import { useEffect, useState } from "react";
import { addDoc, collection, serverTimestamp, query, where, onSnapshot, updateDoc, doc, Timestamp } from "firebase/firestore";
import { db } from "@/services/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { useRouter } from "next/navigation";
import { generateRFP, analyzeProposal, ProposalAnalysis } from "@/services/aiService";
import Link from "next/link";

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

export default function PostContractPage() {
  const { user, profile } = useAuth();
  const router = useRouter();
  const [mainTab, setMainTab] = useState<"generate" | "blank" | "responses">("generate");
  const [rfpMode, setRfpMode] = useState<"form" | "upload">("form");
  const [form, setForm] = useState({
    project_title: "",
    description: "",
    budget: "",
    deadline: "",
    industry: "",
    required_certifications: "",
    mission_objective: "",
  });
  const [rfpDocument, setRfpDocument] = useState("");
  const [rfpFileName, setRfpFileName] = useState("");
  const [generating, setGenerating] = useState(false);
  const [publishing, setPublishing] = useState(false);

  // Vendor Responses state
  const [myContracts, setMyContracts] = useState<any[]>([]);
  const [allProposals, setAllProposals] = useState<any[]>([]);
  const [selectedContract, setSelectedContract] = useState<string | null>(null);
  const [analyses, setAnalyses] = useState<Record<string, ProposalAnalysis>>({});
  const [analyzing, setAnalyzing] = useState(false);
  const [loadingResponses, setLoadingResponses] = useState(true);

  // Fetch user's contracts
  useEffect(() => {
    if (!user) return;
    const q = query(collection(db, "contracts"), where("posted_by", "==", user.uid));
    const unsub = onSnapshot(q, (snap) => {
      const contracts = snap.docs.map((d) => ({ contract_id: d.id, ...normalizeDoc(d.data()) }));
      setMyContracts(contracts);
      setLoadingResponses(false);
    });
    return () => unsub();
  }, [user]);

  // Auto-select first contract if none selected
  useEffect(() => {
    if (myContracts.length > 0 && !selectedContract) {
      setSelectedContract(myContracts[0].contract_id);
    }
  }, [myContracts, selectedContract]);

  // Fetch proposals for selected contract
  useEffect(() => {
    if (!selectedContract) { setAllProposals([]); return; }
    const q = query(collection(db, "proposals"), where("contract_id", "==", selectedContract));
    const unsub = onSnapshot(q, (snap) => {
      setAllProposals(snap.docs.map((d) => ({ proposal_id: d.id, ...normalizeDoc(d.data()) })));
    });
    return () => unsub();
  }, [selectedContract]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleGenerateRFP = async () => {
    setGenerating(true);
    try {
      const rfp = await generateRFP(form);
      setRfpDocument(rfp);
    } catch {
      alert("Failed to generate RFP. Make sure your API key is configured.");
    } finally {
      setGenerating(false);
    }
  };

  const handleRfpFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 500_000) { alert("RFP file must be under 500 KB."); return; }
    setRfpFileName(file.name);
    if (file.type === "text/plain" || file.name.endsWith(".txt")) {
      const text = await file.text();
      setRfpDocument(text);
    } else {
      const reader = new FileReader();
      reader.onload = () => setRfpDocument(reader.result as string);
      reader.readAsDataURL(file);
    }
  };

  const handlePublish = async () => {
    if (!user || !form.project_title.trim()) return;
    setPublishing(true);
    try {
      const docRef = await addDoc(collection(db, "contracts"), {
        title: form.project_title,
        description: form.description,
        budget: form.budget,
        deadline: form.deadline,
        industry: form.industry,
        required_certifications: form.required_certifications,
        mission_objective: form.mission_objective,
        rfp_document: rfpDocument,
        rfp_file_name: rfpFileName,
        posted_by: user.uid,
        posted_by_name: profile?.company_name || "Unknown",
        poster_verified: profile?.verified || false,
        created_at: serverTimestamp(),
        status: "open",
      });
      router.push(`/contracts/${docRef.id}`);
    } catch {
      alert("Failed to publish contract.");
    } finally {
      setPublishing(false);
    }
  };

  const runAIAnalysis = async () => {
    const contract = myContracts.find((c) => c.contract_id === selectedContract);
    if (!contract || allProposals.length === 0) return;
    setAnalyzing(true);
    const newAnalyses: Record<string, ProposalAnalysis> = {};
    for (const p of allProposals) {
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
      } catch (err: any) {
        console.error("Failed to analyze proposal", p.proposal_id, err?.message || err);
      }
    }
    setAnalyses(newAnalyses);
    setAnalyzing(false);
  };

  if (!user) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="text-center">
          <div className="w-16 h-16 bg-slate-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <svg className="w-8 h-8 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/></svg>
          </div>
          <p className="text-slate-500 font-medium">Please sign in to post a contract</p>
        </div>
      </div>
    );
  }

  const sortedProposals = [...allProposals].sort((a, b) => {
    const sA = analyses[a.proposal_id]?.vendor_score ?? a.ai_score ?? 0;
    const sB = analyses[b.proposal_id]?.vendor_score ?? b.ai_score ?? 0;
    return sB - sA;
  });

  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-900">Post a Contract / RFP</h1>
        <p className="text-sm text-slate-500 mt-1">Create contracts, manage RFPs, and review vendor proposals.</p>
      </div>

      {/* Main 3 Tabs */}
      <div className="flex border-b border-slate-200/60 mb-6">
        <button onClick={() => setMainTab("generate")} className={`px-6 py-3 text-sm font-medium transition-all ${mainTab === "generate" ? "text-blue-700 border-b-2 border-blue-700" : "text-slate-500 hover:text-slate-700"}`}>
          <span className="flex items-center gap-2">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
            Generate RFP
          </span>
        </button>
        <button onClick={() => setMainTab("blank")} className={`px-6 py-3 text-sm font-medium transition-all ${mainTab === "blank" ? "text-blue-700 border-b-2 border-blue-700" : "text-slate-500 hover:text-slate-700"}`}>
          <span className="flex items-center gap-2">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"/></svg>
            My Contracts
          </span>
        </button>
        <button onClick={() => setMainTab("responses")} className={`px-6 py-3 text-sm font-medium transition-all ${mainTab === "responses" ? "text-blue-700 border-b-2 border-blue-700" : "text-slate-500 hover:text-slate-700"}`}>
          <span className="flex items-center gap-2">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
            Vendor Responses
          </span>
        </button>
      </div>

      {/* ─── TAB 1: Generate RFP ─── */}
      {mainTab === "generate" && (
        <div className="bg-white rounded-2xl border border-slate-200/60 shadow-sm overflow-hidden">
          {/* Sub-tabs: Form / Upload */}
          <div className="flex border-b border-slate-200/60">
            <button onClick={() => setRfpMode("form")} className={`flex-1 px-6 py-3.5 text-sm font-medium text-center transition-all ${rfpMode === "form" ? "text-blue-700 border-b-2 border-blue-700 bg-blue-50/40" : "text-slate-500 hover:text-slate-700"}`}>
              <span className="mr-2">📝</span>Create with Form
            </button>
            <button onClick={() => setRfpMode("upload")} className={`flex-1 px-6 py-3.5 text-sm font-medium text-center transition-all ${rfpMode === "upload" ? "text-blue-700 border-b-2 border-blue-700 bg-blue-50/40" : "text-slate-500 hover:text-slate-700"}`}>
              <span className="mr-2">📤</span>Upload RFP Document
            </button>
          </div>

          <div className="p-6 sm:p-8 space-y-5">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Project Title <span className="text-red-400">*</span></label>
              <input name="project_title" value={form.project_title} onChange={handleChange} placeholder="e.g., Enterprise Cloud Migration" className="w-full border border-slate-200 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Description <span className="text-red-400">*</span></label>
              <textarea name="description" value={form.description} onChange={handleChange} rows={3} placeholder="Brief overview of what you need..." className="w-full border border-slate-200 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Budget ($)</label>
                <input name="budget" value={form.budget} onChange={handleChange} placeholder="e.g., 50000" className="w-full border border-slate-200 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Deadline</label>
                <input name="deadline" type="date" value={form.deadline} onChange={handleChange} className="w-full border border-slate-200 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all" />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Industry</label>
                <input name="industry" value={form.industry} onChange={handleChange} placeholder="e.g., Technology" className="w-full border border-slate-200 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Required Certifications</label>
                <input name="required_certifications" value={form.required_certifications} onChange={handleChange} placeholder="e.g., ISO 27001, SOC2" className="w-full border border-slate-200 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all" />
              </div>
            </div>

            {rfpMode === "form" && (
              <div className="space-y-5 pt-2">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">Mission Objective <span className="text-red-400">*</span></label>
                  <textarea name="mission_objective" value={form.mission_objective} onChange={handleChange} rows={4} placeholder="Describe in detail what you need accomplished, key requirements, success criteria..." className="w-full border border-slate-200 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all" />
                </div>
                <button onClick={handleGenerateRFP} disabled={generating || !form.mission_objective.trim()} className="inline-flex items-center gap-2 bg-violet-600 text-white px-6 py-2.5 rounded-lg text-sm font-semibold hover:bg-violet-700 disabled:opacity-50 transition-all shadow-sm">
                  {generating ? <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />Generating...</> : <><svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z"/></svg>Generate RFP with AI</>}
                </button>
                {rfpDocument && (
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1.5">Generated RFP Document</label>
                    <textarea value={rfpDocument} onChange={(e) => setRfpDocument(e.target.value)} rows={16} className="w-full border border-slate-200 rounded-lg px-4 py-3 text-sm font-mono bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all" />
                    <p className="text-xs text-slate-400 mt-1.5">You can edit the generated RFP above before publishing.</p>
                  </div>
                )}
              </div>
            )}

            {rfpMode === "upload" && (
              <div className="space-y-5 pt-2">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-3">Upload your RFP document</label>
                  <label className="group flex flex-col items-center justify-center w-full h-44 border-2 border-dashed border-slate-300 hover:border-blue-400 hover:bg-blue-50/30 rounded-xl cursor-pointer transition-all">
                    <input type="file" accept=".pdf,.doc,.docx,.txt" onChange={handleRfpFileUpload} className="hidden" />
                    {rfpFileName ? (
                      <div className="text-center">
                        <div className="w-12 h-12 bg-emerald-100 rounded-xl flex items-center justify-center mx-auto mb-2">
                          <svg className="w-6 h-6 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7"/></svg>
                        </div>
                        <p className="text-sm font-medium text-slate-700">{rfpFileName}</p>
                        <p className="text-xs text-slate-400 mt-1">Click to replace</p>
                      </div>
                    ) : (
                      <div className="text-center">
                        <svg className="w-10 h-10 text-slate-400 mx-auto mb-2 group-hover:text-blue-500 transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"/></svg>
                        <p className="text-sm font-medium text-slate-600">Click to upload RFP document</p>
                        <p className="text-xs text-slate-400 mt-1">PDF, DOC, TXT up to 500 KB</p>
                      </div>
                    )}
                  </label>
                </div>
                {rfpDocument && (
                  <div className="bg-slate-50 rounded-lg border border-slate-200 p-4">
                    <p className="text-xs font-medium text-slate-500 mb-2">RFP Preview</p>
                    <div className="text-sm text-slate-600 whitespace-pre-wrap max-h-60 overflow-y-auto font-mono">
                      {rfpDocument.startsWith("data:") ? "(Binary document attached)" : rfpDocument.slice(0, 2000)}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="pt-6 border-t border-slate-200/60 flex flex-col sm:flex-row items-center justify-between gap-4">
              <p className="text-xs text-slate-400">Once published, vendors can view and submit their proposals.</p>
              <button onClick={handlePublish} disabled={publishing || !form.project_title.trim()} className="w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-blue-700 text-white px-8 py-3 rounded-lg text-sm font-semibold hover:bg-blue-800 disabled:opacity-50 transition-all shadow-sm">
                {publishing ? <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />Publishing...</> : "Publish Contract"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── TAB 2: My Contracts (blank/overview) ─── */}
      {mainTab === "blank" && (
        <div className="bg-white rounded-2xl border border-slate-200/60 shadow-sm overflow-hidden">
          <div className="p-6 sm:p-8">
            <h2 className="text-lg font-semibold text-slate-900 mb-4">My Contracts</h2>
            {loadingResponses ? (
              <p className="text-sm text-slate-400 text-center py-10">Loading...</p>
            ) : myContracts.length === 0 ? (
              <div className="text-center py-12">
                <div className="w-14 h-14 bg-slate-100 rounded-2xl flex items-center justify-center mx-auto mb-3">
                  <svg className="w-7 h-7 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
                </div>
                <p className="text-sm text-slate-500 mb-1">You haven&apos;t posted any contracts yet.</p>
                <p className="text-xs text-slate-400">Go to the &quot;Generate RFP&quot; tab to create your first contract.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {myContracts.map((c) => (
                  <Link key={c.contract_id} href={`/contracts/${c.contract_id}`} className="flex items-center justify-between p-4 border border-slate-200/60 rounded-xl hover:bg-slate-50 transition-all group">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-slate-900 group-hover:text-blue-700 transition-colors truncate">{c.title}</p>
                      <p className="text-xs text-slate-400 mt-0.5">{c.industry || "General"} · Budget: ${c.budget || "N/A"} · {c.created_at}</p>
                    </div>
                    <span className={`text-xs px-2.5 py-1 rounded-full font-medium ml-3 shrink-0 ${c.status === "open" ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-600"}`}>
                      {c.status}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ─── TAB 3: Vendor Responses ─── */}
      {mainTab === "responses" && (
        <div className="space-y-6">
          {/* Contract selector */}
          {myContracts.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200/60 shadow-sm p-5">
              <label className="block text-sm font-medium text-slate-700 mb-2">Select Contract</label>
              <select value={selectedContract || ""} onChange={(e) => { setSelectedContract(e.target.value); setAnalyses({}); }} className="w-full border border-slate-200 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all">
                {myContracts.map((c) => (
                  <option key={c.contract_id} value={c.contract_id}>{c.title} ({c.status})</option>
                ))}
              </select>
            </div>
          )}

          <div className="bg-white rounded-2xl border border-slate-200/60 shadow-sm overflow-hidden">
            <div className="p-6 sm:p-8">
              {loadingResponses ? (
                <p className="text-sm text-slate-400 text-center py-10">Loading...</p>
              ) : myContracts.length === 0 ? (
                <div className="text-center py-12">
                  <div className="w-14 h-14 bg-slate-100 rounded-2xl flex items-center justify-center mx-auto mb-3">
                    <svg className="w-7 h-7 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
                  </div>
                  <p className="text-sm text-slate-500">No contracts yet. Post a contract first to receive vendor proposals.</p>
                </div>
              ) : allProposals.length === 0 ? (
                <div className="text-center py-12">
                  <div className="w-14 h-14 bg-slate-100 rounded-2xl flex items-center justify-center mx-auto mb-3">
                    <svg className="w-7 h-7 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4"/></svg>
                  </div>
                  <p className="text-sm text-slate-500">No proposals received for this contract yet.</p>
                </div>
              ) : (
                <div className="space-y-5">
                  <div className="flex items-center justify-between">
                    <p className="text-sm text-slate-500">{allProposals.length} proposal{allProposals.length !== 1 ? "s" : ""} received</p>
                    <button onClick={runAIAnalysis} disabled={analyzing} className="inline-flex items-center gap-2 bg-violet-600 text-white px-5 py-2 rounded-lg text-sm font-medium hover:bg-violet-700 disabled:opacity-50 transition-all shadow-sm">
                      {analyzing ? <><div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />Analyzing...</> : <><svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z"/></svg>Run AI Analysis</>}
                    </button>
                  </div>

                  {/* Best Vendor Highlight */}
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

                  {/* Proposals List */}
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
          </div>
        </div>
      )}
    </div>
  );
}
