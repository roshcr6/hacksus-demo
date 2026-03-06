"use client";

import { useEffect, useState } from "react";
import { doc, getDoc, collection, addDoc, Timestamp } from "firebase/firestore";
import { db } from "@/services/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { useParams, useRouter } from "next/navigation";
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

export default function ApplyPage() {
  const params = useParams();
  const contractId = params.id as string;
  const router = useRouter();
  const { user, profile } = useAuth();

  const [contract, setContract] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<"generate" | "upload">("generate");
  const [submitting, setSubmitting] = useState(false);

  // Generate mode fields
  const [genForm, setGenForm] = useState({
    company_name: "",
    solution_overview: "",
    timeline: "",
    cost_breakdown: "",
    team_details: "",
    experience: "",
    price: "",
  });

  // Upload mode fields
  const [uploadForm, setUploadForm] = useState({ price: "", timeline: "", experience: "" });
  const [proposalFile, setProposalFile] = useState<File | null>(null);
  const [proposalFileName, setProposalFileName] = useState("");

  useEffect(() => {
    const fetchContract = async () => {
      const snap = await getDoc(doc(db, "contracts", contractId));
      if (snap.exists()) setContract({ contract_id: snap.id, ...normalizeDoc(snap.data()) });
      setLoading(false);
    };
    fetchContract();
  }, [contractId]);

  const generateProposalDocument = () => {
    const lines = [
      "═══════════════════════════════════════════",
      "           VENDOR PROPOSAL DOCUMENT",
      "═══════════════════════════════════════════",
      "",
      `Contract: ${contract?.title || "N/A"}`,
      `Date: ${new Date().toLocaleDateString()}`,
      "",
      "───────────────────────────────────────────",
      "1. COMPANY INFORMATION",
      "───────────────────────────────────────────",
      `Company: ${genForm.company_name}`,
      "",
      "───────────────────────────────────────────",
      "2. SOLUTION OVERVIEW",
      "───────────────────────────────────────────",
      genForm.solution_overview,
      "",
      "───────────────────────────────────────────",
      "3. TIMELINE & MILESTONES",
      "───────────────────────────────────────────",
      genForm.timeline,
      "",
      "───────────────────────────────────────────",
      "4. COST BREAKDOWN",
      "───────────────────────────────────────────",
      `Total Price: $${genForm.price}`,
      "",
      genForm.cost_breakdown,
      "",
      "───────────────────────────────────────────",
      "5. TEAM & CAPABILITIES",
      "───────────────────────────────────────────",
      genForm.team_details,
      "",
      "───────────────────────────────────────────",
      "6. RELEVANT EXPERIENCE",
      "───────────────────────────────────────────",
      genForm.experience,
      "",
      "═══════════════════════════════════════════",
      `Submitted by: ${genForm.company_name || profile?.company_name || "Vendor"}`,
      "═══════════════════════════════════════════",
    ];
    return lines.join("\n");
  };

  const handleSubmitGenerated = async () => {
    if (!user || !genForm.price.trim()) return;
    setSubmitting(true);
    try {
      const proposalDoc = generateProposalDocument();
      await addDoc(collection(db, "proposals"), {
        contract_id: contractId,
        vendor_id: user.uid,
        vendor_name: genForm.company_name || profile?.company_name || "Unknown",
        price: genForm.price,
        timeline: genForm.timeline,
        experience: genForm.experience,
        proposal_file: proposalDoc,
        proposal_type: "generated",
        ai_score: null,
        risk_level: null,
        created_at: new Date().toISOString(),
      });
      if (contract?.posted_by) {
        await addDoc(collection(db, "notifications"), {
          user_id: contract.posted_by,
          type: "new_proposal",
          message: `${genForm.company_name || profile?.company_name} submitted a proposal for "${contract.title}"`,
          read: false,
          timestamp: new Date().toISOString(),
        });
      }
      router.push(`/contracts/${contractId}`);
    } catch {
      alert("Failed to submit proposal.");
      setSubmitting(false);
    }
  };

  const handleSubmitUpload = async () => {
    if (!user || !uploadForm.price.trim()) return;
    setSubmitting(true);
    try {
      let fileData = "";
      if (proposalFile) {
        if (proposalFile.size > 700_000) { alert("File must be under 700 KB."); setSubmitting(false); return; }
        if (proposalFile.type === "text/plain" || proposalFile.name.endsWith(".txt")) {
          fileData = await proposalFile.text();
        } else {
          fileData = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result as string);
            reader.onerror = reject;
            reader.readAsDataURL(proposalFile);
          });
        }
      }
      await addDoc(collection(db, "proposals"), {
        contract_id: contractId,
        vendor_id: user.uid,
        vendor_name: profile?.company_name || "Unknown",
        price: uploadForm.price,
        timeline: uploadForm.timeline,
        experience: uploadForm.experience,
        proposal_file: fileData,
        proposal_file_name: proposalFileName,
        proposal_type: "uploaded",
        ai_score: null,
        risk_level: null,
        created_at: new Date().toISOString(),
      });
      if (contract?.posted_by) {
        await addDoc(collection(db, "notifications"), {
          user_id: contract.posted_by,
          type: "new_proposal",
          message: `${profile?.company_name} submitted a proposal for "${contract.title}"`,
          read: false,
          timestamp: new Date().toISOString(),
        });
      }
      router.push(`/contracts/${contractId}`);
    } catch {
      alert("Failed to submit proposal.");
      setSubmitting(false);
    }
  };

  if (loading) return <div className="flex justify-center py-20 text-slate-400">Loading...</div>;
  if (!contract) return <div className="flex justify-center py-20 text-slate-400">Contract not found.</div>;
  if (!user) return <div className="flex justify-center py-20 text-slate-400">Please sign in to apply.</div>;

  return (
    <div className="max-w-3xl mx-auto px-4 py-8">
      {/* Back link */}
      <Link href={`/contracts/${contractId}`} className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-blue-700 mb-5 transition-colors">
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7"/></svg>
        Back to Contract
      </Link>

      {/* Contract context */}
      <div className="bg-blue-50 border border-blue-200/60 rounded-2xl p-5 mb-6">
        <p className="text-xs text-blue-500 font-medium mb-1">Applying to</p>
        <h1 className="text-lg font-bold text-slate-900">{contract.title}</h1>
        <p className="text-sm text-slate-500 mt-1">Budget: ${contract.budget} · Deadline: {contract.deadline}</p>
      </div>

      {/* Mode tabs */}
      <div className="flex border border-slate-200/60 rounded-xl overflow-hidden mb-6 bg-white">
        <button onClick={() => setMode("generate")} className={`flex-1 px-5 py-3 text-sm font-medium transition-all ${mode === "generate" ? "bg-violet-600 text-white" : "text-slate-500 hover:bg-slate-50"}`}>
          <span className="flex items-center justify-center gap-2">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z"/></svg>
            Generate Proposal
          </span>
        </button>
        <button onClick={() => setMode("upload")} className={`flex-1 px-5 py-3 text-sm font-medium transition-all ${mode === "upload" ? "bg-blue-700 text-white" : "text-slate-500 hover:bg-slate-50"}`}>
          <span className="flex items-center justify-center gap-2">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"/></svg>
            Upload Proposal
          </span>
        </button>
      </div>

      {/* Generate Proposal Form */}
      {mode === "generate" && (
        <div className="bg-white rounded-2xl border border-slate-200/60 p-6 sm:p-8 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900 mb-1">Generate Your Proposal</h2>
          <p className="text-xs text-slate-500 mb-5">Fill in the details below to create a structured proposal document.</p>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Company Name <span className="text-red-400">*</span></label>
              <input value={genForm.company_name} onChange={(e) => setGenForm({ ...genForm, company_name: e.target.value })} placeholder={profile?.company_name || "Your company"} className="w-full border border-slate-200 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Solution Overview <span className="text-red-400">*</span></label>
              <textarea value={genForm.solution_overview} onChange={(e) => setGenForm({ ...genForm, solution_overview: e.target.value })} rows={4} placeholder="Describe your proposed solution, approach, and methodology..." className="w-full border border-slate-200 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Proposed Price ($) <span className="text-red-400">*</span></label>
                <input value={genForm.price} onChange={(e) => setGenForm({ ...genForm, price: e.target.value })} placeholder="e.g., 45000" className="w-full border border-slate-200 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Timeline <span className="text-red-400">*</span></label>
                <input value={genForm.timeline} onChange={(e) => setGenForm({ ...genForm, timeline: e.target.value })} placeholder="e.g., 3 months" className="w-full border border-slate-200 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all" />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Cost Breakdown</label>
              <textarea value={genForm.cost_breakdown} onChange={(e) => setGenForm({ ...genForm, cost_breakdown: e.target.value })} rows={3} placeholder="Break down your costs: labor, materials, licensing, etc." className="w-full border border-slate-200 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Team Details</label>
              <textarea value={genForm.team_details} onChange={(e) => setGenForm({ ...genForm, team_details: e.target.value })} rows={3} placeholder="Key team members, their roles, and qualifications..." className="w-full border border-slate-200 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Relevant Experience</label>
              <textarea value={genForm.experience} onChange={(e) => setGenForm({ ...genForm, experience: e.target.value })} rows={3} placeholder="Past projects, certifications, relevant accomplishments..." className="w-full border border-slate-200 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all" />
            </div>
            <div className="pt-2">
              <button onClick={handleSubmitGenerated} disabled={submitting || !genForm.price.trim()} className="w-full bg-violet-600 text-white px-8 py-3 rounded-lg text-sm font-semibold hover:bg-violet-700 disabled:opacity-50 transition-all shadow-sm">
                {submitting ? "Submitting..." : "Generate & Submit Proposal"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Upload Proposal Form */}
      {mode === "upload" && (
        <div className="bg-white rounded-2xl border border-slate-200/60 p-6 sm:p-8 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900 mb-1">Upload Your Proposal</h2>
          <p className="text-xs text-slate-500 mb-5">Upload an existing proposal document with your pricing details.</p>
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Proposed Price ($) <span className="text-red-400">*</span></label>
                <input value={uploadForm.price} onChange={(e) => setUploadForm({ ...uploadForm, price: e.target.value })} placeholder="e.g., 45000" className="w-full border border-slate-200 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Timeline</label>
                <input value={uploadForm.timeline} onChange={(e) => setUploadForm({ ...uploadForm, timeline: e.target.value })} placeholder="e.g., 3 months" className="w-full border border-slate-200 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all" />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Brief Experience Description</label>
              <textarea value={uploadForm.experience} onChange={(e) => setUploadForm({ ...uploadForm, experience: e.target.value })} rows={3} placeholder="Brief description of your relevant experience..." className="w-full border border-slate-200 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-3">Proposal Document</label>
              <label className="group flex flex-col items-center justify-center w-full h-36 border-2 border-dashed border-slate-300 hover:border-blue-400 hover:bg-blue-50/30 rounded-xl cursor-pointer transition-all">
                <input type="file" accept=".pdf,.doc,.docx,.txt" onChange={(e) => { const f = e.target.files?.[0]; if (f) { setProposalFile(f); setProposalFileName(f.name); } }} className="hidden" />
                {proposalFileName ? (
                  <div className="text-center">
                    <div className="w-10 h-10 bg-emerald-100 rounded-xl flex items-center justify-center mx-auto mb-2">
                      <svg className="w-5 h-5 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7"/></svg>
                    </div>
                    <p className="text-sm font-medium text-slate-700">{proposalFileName}</p>
                    <p className="text-xs text-slate-400 mt-1">Click to replace</p>
                  </div>
                ) : (
                  <div className="text-center">
                    <svg className="w-8 h-8 text-slate-400 mx-auto mb-2 group-hover:text-blue-500 transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"/></svg>
                    <p className="text-sm font-medium text-slate-600">Click to upload proposal</p>
                    <p className="text-xs text-slate-400 mt-1">PDF, DOC, TXT up to 700 KB</p>
                  </div>
                )}
              </label>
            </div>
            <div className="pt-2">
              <button onClick={handleSubmitUpload} disabled={submitting || !uploadForm.price.trim()} className="w-full bg-blue-700 text-white px-8 py-3 rounded-lg text-sm font-semibold hover:bg-blue-800 disabled:opacity-50 transition-all shadow-sm">
                {submitting ? "Submitting..." : "Upload & Submit Proposal"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
