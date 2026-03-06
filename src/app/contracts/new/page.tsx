"use client";

import { useState } from "react";
import { addDoc, collection, serverTimestamp } from "firebase/firestore";
import { db } from "@/services/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { useRouter } from "next/navigation";
import { generateRFP } from "@/services/aiService";

export default function NewContractPage() {
  const { user, profile } = useAuth();
  const router = useRouter();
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
  const [generating, setGenerating] = useState(false);
  const [publishing, setPublishing] = useState(false);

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

  const handlePublish = async () => {
    if (!user) return;
    setPublishing(true);
    try {
      await addDoc(collection(db, "contracts"), {
        title: form.project_title,
        description: form.description,
        budget: form.budget,
        deadline: form.deadline,
        industry: form.industry,
        required_certifications: form.required_certifications,
        mission_objective: form.mission_objective,
        rfp_document: rfpDocument,
        posted_by: user.uid,
        posted_by_name: profile?.company_name || "Unknown",
        created_at: serverTimestamp(),
        status: "open",
      });
      router.push("/contracts");
    } catch {
      alert("Failed to publish contract.");
    } finally {
      setPublishing(false);
    }
  };

  if (!user) {
    return (
      <div className="text-center py-20 text-slate-400">
        Please sign in to post a contract.
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-8">
      <h1 className="text-2xl font-bold text-slate-900 mb-6">Post New Contract</h1>
      <div className="bg-white rounded-xl border border-slate-200/60 p-6 space-y-4 shadow-sm">
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1.5">Project Title *</label>
          <input name="project_title" value={form.project_title} onChange={handleChange} required className="w-full border border-slate-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-400 transition-all duration-200" />
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1.5">Description *</label>
          <textarea name="description" value={form.description} onChange={handleChange} rows={3} className="w-full border border-slate-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-400 transition-all duration-200" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Budget ($)</label>
            <input name="budget" value={form.budget} onChange={handleChange} className="w-full border border-slate-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-400 transition-all duration-200" />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Deadline</label>
            <input name="deadline" type="date" value={form.deadline} onChange={handleChange} className="w-full border border-slate-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-400 transition-all duration-200" />
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1.5">Industry</label>
          <input name="industry" value={form.industry} onChange={handleChange} className="w-full border border-slate-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-400 transition-all duration-200" />
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1.5">Required Certifications</label>
          <input name="required_certifications" value={form.required_certifications} onChange={handleChange} className="w-full border border-slate-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-400 transition-all duration-200" />
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1.5">Mission Objective *</label>
          <textarea name="mission_objective" value={form.mission_objective} onChange={handleChange} rows={3} placeholder="Describe what you need accomplished..." className="w-full border border-slate-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-400 transition-all duration-200" />
        </div>

        <div className="pt-4 border-t border-slate-100">
          <button
            onClick={handleGenerateRFP}
            disabled={generating || !form.mission_objective}
            className="bg-violet-600 text-white px-6 py-2.5 rounded-lg text-sm font-medium hover:bg-violet-700 disabled:opacity-50 transition-all duration-200 hover:scale-[1.02] shadow-sm"
          >
            {generating ? "Generating RFP..." : "🤖 Generate RFP with AI"}
          </button>
        </div>

        {rfpDocument && (
          <div className="mt-4">
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Generated RFP Document</label>
            <textarea
              value={rfpDocument}
              onChange={(e) => setRfpDocument(e.target.value)}
              rows={20}
              className="w-full border border-slate-200 rounded-lg px-3 py-2.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-400 transition-all duration-200"
            />
          </div>
        )}

        <div className="flex justify-end pt-4">
          <button
            onClick={handlePublish}
            disabled={publishing || !form.project_title}
            className="bg-blue-700 text-white px-8 py-2.5 rounded-lg text-sm font-medium hover:bg-blue-800 disabled:opacity-50 transition-all duration-200 hover:scale-[1.02] shadow-sm"
          >
            {publishing ? "Publishing..." : "Publish Contract"}
          </button>
        </div>
      </div>
    </div>
  );
}
