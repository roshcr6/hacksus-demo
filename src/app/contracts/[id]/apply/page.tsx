"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import { doc, getDoc, collection, addDoc, Timestamp } from "firebase/firestore";
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { db, storage } from "@/services/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  parseRFP,
  proposalChat,
  generateFullProposal,
  parseUploadedProposal,
  editProposalSection,
  extractChartData,
  critiqueProposal,
  refineProposal,
  expandAllSections,
  type RFPAnalysis,
  type ChatMessage,
  type ProposalSections,
  type ChartData,
  type ProposalCritique,
  type ExpandProgress,
} from "@/services/aiService";
import { downloadProposalPDF, generateProposalPDFBlob, TEMPLATE_OPTIONS, type TemplateName } from "@/services/pdfGenerator";

/* ─── helpers ─────────────────────────────────────────────── */
function normalizeDoc(data: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const key of Object.keys(data)) {
    const val = data[key];
    result[key] = val instanceof Timestamp ? val.toDate().toLocaleDateString() : val;
  }
  return result;
}

/** Ensure every section value is a plain string (LLMs sometimes return objects). */
function normalizeSections(raw: Partial<ProposalSections> | Record<string, unknown>): ProposalSections {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === "string") out[k] = v;
    else if (v && typeof v === "object") {
      out[k] = Object.entries(v as Record<string, unknown>)
        .map(([field, val]) => `${field}: ${String(val ?? "")}`)
        .join("\n");
    } else out[k] = v != null ? String(v) : "";
  }
  return out as unknown as ProposalSections;
}

const SECTION_LABELS: Record<keyof ProposalSections, string> = {
  vendor_information: "Vendor Basic Information",
  company_profile: "Company Profile",
  project_understanding: "Project Understanding",
  proposed_solution: "Proposed Solution",
  deliverables: "Deliverables",
  project_timeline: "Project Timeline",
  cost_proposal: "Cost Proposal",
  team_details: "Team Details",
  past_experience: "Past Experience",
  risk_management: "Risk Management",
  support_maintenance: "Support & Maintenance",
  graphs_visualizations: "Graphs / Visualizations",
  terms_conditions: "Terms & Conditions",
  document_uploads: "Document Uploads",
  final_declaration: "Final Declaration",
};

const SECTION_ICONS: Record<keyof ProposalSections, string> = {
  vendor_information: "M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z",
  company_profile: "M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4",
  project_understanding: "M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4",
  proposed_solution: "M13 10V3L4 14h7v7l9-11h-7z",
  deliverables: "M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4",
  project_timeline: "M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z",
  cost_proposal: "M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
  team_details: "M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z",
  past_experience: "M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10",
  risk_management: "M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z",
  support_maintenance: "M18.364 5.636l-3.536 3.536m0 5.656l3.536 3.536M9.172 9.172L5.636 5.636m3.536 9.192l-3.536 3.536M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-5 0a4 4 0 11-8 0 4 4 0 018 0z",
  graphs_visualizations: "M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z",
  terms_conditions: "M3 6l3 1m0 0l-3 9a5.002 5.002 0 006.001 0M6 7l3 9M6 7l6-2m6 2l3-1m-3 1l-3 9a5.002 5.002 0 006.001 0M18 7l3 9m-3-9l-6-2m0-2v2m0 16V5m0 16H9m3 0h3",
  document_uploads: "M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12",
  final_declaration: "M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z",
};

type Step = "rfp_analysis" | "choice" | "chat_build" | "upload_edit" | "editor" | "preview";

/* ═══════════════════════════════════════════════════════════ */
export default function ApplyPage() {
  const params = useParams();
  const contractId = params.id as string;
  const router = useRouter();
  const { user, profile } = useAuth();

  /* ─── core state ─── */
  const [contract, setContract] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [step, setStep] = useState<Step>("rfp_analysis");
  const [submitting, setSubmitting] = useState(false);

  /* ─── RFP analysis ─── */
  const [rfpAnalysis, setRfpAnalysis] = useState<RFPAnalysis | null>(null);
  const [analyzingRfp, setAnalyzingRfp] = useState(false);

  /* ─── Chat builder ─── */
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [proposalReady, setProposalReady] = useState(false);
  const [sectionIndex, setSectionIndex] = useState(0);
  const [showPdfOptions, setShowPdfOptions] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  /* ─── Proposal sections ─── */
  const [sections, setSections] = useState<ProposalSections>({
    vendor_information: "",
    company_profile: "",
    project_understanding: "",
    proposed_solution: "",
    deliverables: "",
    project_timeline: "",
    cost_proposal: "",
    team_details: "",
    past_experience: "",
    risk_management: "",
    support_maintenance: "",
    graphs_visualizations: "",
    terms_conditions: "",
    document_uploads: "",
    final_declaration: "",
  });
  const [proposalTitle, setProposalTitle] = useState("");
  const [totalPrice, setTotalPrice] = useState("");
  const [timelineSummary, setTimelineSummary] = useState("");

  /* ─── Editor state ─── */
  const [editingSection, setEditingSection] = useState<keyof ProposalSections | null>(null);
  const [editInstructions, setEditInstructions] = useState("");
  const [editLoading, setEditLoading] = useState(false);
  const [activeEditorSection, setActiveEditorSection] = useState<keyof ProposalSections>("vendor_information");

  /* ─── Upload state ─── */
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadFileName, setUploadFileName] = useState("");
  const [parsingUpload, setParsingUpload] = useState(false);

  /* ─── Generating full proposal ─── */
  const [generatingProposal, setGeneratingProposal] = useState(false);

  /* ─── Template & Charts ─── */
  const [selectedTemplate, setSelectedTemplate] = useState<TemplateName>("executive");
  const [chartData, setChartData] = useState<ChartData | null>(null);
  const [extractingCharts, setExtractingCharts] = useState(false);

  /* ─── AI Critique ─── */
  const [critique, setCritique] = useState<ProposalCritique | null>(null);
  const [critiquing, setCritiquing] = useState(false);
  const [refining, setRefining] = useState(false);

  /* ─── Expand to Full Proposal ─── */
  const [expanding, setExpanding] = useState(false);
  const [expandProgress, setExpandProgress] = useState<ExpandProgress | null>(null);
  const [executiveSummary, setExecutiveSummary] = useState("");

  /* ─── Fetch contract ─── */
  useEffect(() => {
    const fetchContract = async () => {
      const snap = await getDoc(doc(db, "contracts", contractId));
      if (snap.exists()) setContract({ contract_id: snap.id, ...normalizeDoc(snap.data() as Record<string, unknown>) });
      setLoading(false);
    };
    fetchContract();
  }, [contractId]);

  /* ─── Auto-scroll chat ─── */
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages]);

  /* ─── Auto-start interview: ask about section 0 when entering chat_build ─── */
  useEffect(() => {
    if (step !== "chat_build" || chatMessages.length > 0) return;
    setChatLoading(true);
    proposalChat([], getRfpContext(), 0)
      .then((resp) => {
        setChatMessages([{ role: "assistant", content: resp.reply }]);
        setSectionIndex(resp.section_index);
      })
      .catch(() => {
        setChatMessages([{ role: "assistant", content: "Welcome! Let\u2019s build your proposal. To start, please share your company name, primary contact person, email, phone, address, and years of experience." }]);
      })
      .finally(() => setChatLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  /* ─── Build RFP context string ─── */
  const getRfpContext = useCallback(() => {
    if (!contract) return "";
    const parts = [
      `Title: ${contract.title}`,
      `Description: ${contract.description}`,
      `Budget: $${contract.budget}`,
      `Deadline: ${contract.deadline}`,
      `Industry: ${contract.industry || "N/A"}`,
    ];
    if (contract.rfp_document && typeof contract.rfp_document === "string" && !(contract.rfp_document as string).startsWith("data:")) {
      parts.push(`\nRFP Document:\n${contract.rfp_document}`);
    }
    if (rfpAnalysis) {
      parts.push(`\nKey Requirements: ${(rfpAnalysis.key_requirements ?? []).join(", ")}`);
      parts.push(`Evaluation Criteria: ${(rfpAnalysis.evaluation_criteria ?? []).join(", ")}`);
    }
    return parts.join("\n");
  }, [contract, rfpAnalysis]);

  /* ═══ STEP 1: Analyze RFP ═══ */
  const handleAnalyzeRfp = async () => {
    if (!contract) return;
    setAnalyzingRfp(true);
    try {
      const rfpText = typeof contract.rfp_document === "string" && !(contract.rfp_document as string).startsWith("data:")
        ? contract.rfp_document as string
        : undefined;
      const analysis = await parseRFP({
        rfp_text: rfpText,
        contract_title: contract.title as string,
        contract_description: contract.description as string,
        contract_budget: contract.budget as string,
        contract_deadline: contract.deadline as string,
        contract_industry: contract.industry as string,
      });
      setRfpAnalysis(analysis);
    } catch {
      alert("Failed to analyze RFP. You can still proceed manually.");
    }
    setAnalyzingRfp(false);
  };

  /* ═══ STEP 3a: Chat ═══ */
  const sectionKeys = Object.keys(SECTION_LABELS) as (keyof ProposalSections)[];

  const handleSendChat = async () => {
    if (!chatInput.trim() || chatLoading) return;
    const userMsg: ChatMessage = { role: "user", content: chatInput.trim() };
    const updated = [...chatMessages, userMsg];
    setChatMessages(updated);
    setChatInput("");
    setChatLoading(true);
    try {
      // Tell the API which section to ask about next
      const nextIndex = Math.min(sectionIndex + 1, 15);
      // Only send last 4 messages to avoid LLM context overflow; full history kept for final generation
      const recentMessages = updated.slice(-4);
      const resp = await proposalChat(recentMessages, getRfpContext(), nextIndex);
      setChatMessages([...updated, { role: "assistant", content: resp.reply }]);
      setSectionIndex(resp.section_index);
      if (resp.proposal_ready || resp.section_index >= 15) {
        setProposalReady(true);
      }
    } catch {
      setChatMessages([...updated, { role: "assistant", content: "Sorry, I encountered an error. Please try again." }]);
    }
    setChatLoading(false);
  };

  const handleGenerateFromChat = async () => {
    if (!contract) return;
    setGeneratingProposal(true);
    try {
      const proposal = await generateFullProposal(
        chatMessages,
        getRfpContext(),
        profile?.company_name || "Vendor",
        contract.title as string
      );
      setSections(normalizeSections(proposal.sections));
      setProposalTitle(proposal.proposal_title);
      setTotalPrice(proposal.total_price);
      setTimelineSummary(proposal.timeline_summary);
      setShowPdfOptions(true);
    } catch {
      alert("Failed to generate proposal. Please try again.");
    }
    setGeneratingProposal(false);
  };

  /* ═══ STEP 3b: Upload & Parse ═══ */
  const handleParseUpload = async () => {
    if (!uploadFile) return;
    setParsingUpload(true);
    try {
      const text = await uploadFile.text();
      const parsed = await parseUploadedProposal(text);
      setSections(normalizeSections(parsed.sections));
      setTotalPrice(parsed.extracted_price);
      setTimelineSummary(parsed.extracted_timeline);
      setProposalTitle(`Proposal for ${(contract?.title as string) || "Contract"}`);
      setStep("editor");
    } catch {
      alert("Failed to parse proposal. Make sure it's a text-readable file.");
    }
    setParsingUpload(false);
  };

  /* ═══ STEP 4: Edit section ═══ */
  const handleEditSection = async (sectionKey: keyof ProposalSections) => {
    if (!editInstructions.trim()) return;
    setEditLoading(true);
    try {
      const edited = await editProposalSection(
        SECTION_LABELS[sectionKey],
        sections[sectionKey],
        editInstructions,
        getRfpContext()
      );
      setSections((prev) => ({ ...prev, [sectionKey]: edited }));
      setEditInstructions("");
      setEditingSection(null);
    } catch {
      alert("Failed to edit section.");
    }
    setEditLoading(false);
  };

  /* ═══ PDF helpers ═══ */
  const getPdfInput = () => ({
    title: proposalTitle || "Vendor Proposal",
    vendorName: profile?.company_name || "Vendor",
    contractTitle: (contract?.title as string) || "Contract",
    totalPrice,
    timeline: timelineSummary,
    sections,
    sectionLabels: SECTION_LABELS,
    template: selectedTemplate,
    chartData,
    executiveSummary,
  });

  const handleDownloadPDF = () => {
    downloadProposalPDF(getPdfInput());
  };

  /* ═══ AI Critique & Refine ═══ */
  const handleCritique = async () => {
    setCritiquing(true);
    try {
      const result = await critiqueProposal(sections, getRfpContext());
      setCritique(result);
    } catch {
      alert("Failed to critique proposal.");
    }
    setCritiquing(false);
  };

  const handleRefineAll = async () => {
    if (!critique) return;
    setRefining(true);
    try {
      const result = await refineProposal(sections, critique, getRfpContext());
      if (result.improved_sections) {
        const normalized = normalizeSections(result.improved_sections as Record<string, unknown>);
        setSections(prev => ({ ...prev, ...normalized }));
      }
    } catch {
      alert("Failed to refine proposal.");
    }
    setRefining(false);
  };

  const handleExtractCharts = async () => {
    setExtractingCharts(true);
    try {
      const data = await extractChartData(sections);
      setChartData(data);
    } catch {
      alert("Failed to extract chart data.");
    }
    setExtractingCharts(false);
  };

  /* ═══ Expand All Sections for 20-40 page proposal ═══ */
  const handleExpandAll = async () => {
    if (!contract) return;
    setExpanding(true);
    setExpandProgress(null);
    try {
      const result = await expandAllSections(
        sections,
        getRfpContext(),
        profile?.company_name || "Vendor",
        (contract.title as string) || "Contract",
        (p) => setExpandProgress(p)
      );
      setSections(normalizeSections(result.sections));
      if (result.executiveSummary) setExecutiveSummary(result.executiveSummary);
    } catch {
      alert("Failed to expand proposal. Some sections may have been updated.");
    }
    setExpanding(false);
    setExpandProgress(null);
  };

  /* ═══ STEP 5: Submit ═══ */
  const handleSubmit = async () => {
    if (!user || !totalPrice.trim()) {
      alert("Please ensure you have a price set before submitting.");
      return;
    }
    setSubmitting(true);
    try {
      const proposalDoc = buildProposalDocument();

      // Generate PDF blob and upload to Firebase Storage
      const pdfBlob = generateProposalPDFBlob(getPdfInput());
      const safeName = (proposalTitle || "proposal").replace(/[^a-zA-Z0-9]/g, "_");
      const storageRef = ref(storage, `proposals/${contractId}/${user.uid}/${safeName}.pdf`);
      await uploadBytes(storageRef, pdfBlob, { contentType: "application/pdf" });
      const pdfUrl = await getDownloadURL(storageRef);

      await addDoc(collection(db, "proposals"), {
        contract_id: contractId,
        vendor_id: user.uid,
        vendor_name: profile?.company_name || "Unknown",
        price: totalPrice,
        timeline: timelineSummary,
        experience: sections.past_experience.slice(0, 500),
        proposal_file: proposalDoc,
        proposal_pdf_url: pdfUrl,
        proposal_type: "generated",
        ai_score: null,
        risk_level: null,
        created_at: new Date().toISOString(),
      });
      if (contract?.posted_by) {
        await addDoc(collection(db, "notifications"), {
          user_id: contract.posted_by as string,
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

  const buildProposalDocument = () => {
    const lines = [
      "═══════════════════════════════════════════════════════",
      `   ${proposalTitle || "VENDOR PROPOSAL"}`,
      "═══════════════════════════════════════════════════════",
      "",
      `Date: ${new Date().toLocaleDateString()}`,
      `Vendor: ${profile?.company_name || "N/A"}`,
      `Contract: ${(contract?.title as string) || "N/A"}`,
      `Total Price: ${totalPrice}`,
      `Timeline: ${timelineSummary}`,
      "",
    ];
    const sectionKeys = Object.keys(SECTION_LABELS) as (keyof ProposalSections)[];
    sectionKeys.forEach((key, idx) => {
      if (sections[key]) {
        lines.push("───────────────────────────────────────────────────────");
        lines.push(`${idx + 1}. ${SECTION_LABELS[key].toUpperCase()}`);
        lines.push("───────────────────────────────────────────────────────");
        lines.push(sections[key]);
        lines.push("");
      }
    });
    lines.push("═══════════════════════════════════════════════════════");
    lines.push(`Submitted by: ${profile?.company_name || "Vendor"}`);
    lines.push("═══════════════════════════════════════════════════════");
    return lines.join("\n");
  };

  /* ─── Loading / auth guards ─── */
  if (loading) return <div className="flex justify-center items-center min-h-screen text-slate-400">Loading...</div>;
  if (!contract) return <div className="flex justify-center items-center min-h-screen text-slate-400">Contract not found.</div>;
  if (!user) return <div className="flex justify-center items-center min-h-screen text-slate-400">Please sign in to apply.</div>;

  /* ═══════════════════════════════════════════════════════════ */
  /*                        RENDER                              */
  /* ═══════════════════════════════════════════════════════════ */
  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white">
      <div className="max-w-5xl mx-auto px-4 py-8">
        {/* Back link */}
        <Link href={`/contracts/${contractId}`} className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-blue-700 mb-6 transition-colors">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
          Back to Contract
        </Link>

        {/* ─── Step Progress Bar ─── */}
        <div className="flex items-center gap-2 mb-8 overflow-x-auto pb-2">
          {[
            { key: "rfp_analysis", label: "Analyze RFP", alt: undefined },
            { key: "choice", label: "Choose Method", alt: undefined },
            { key: "chat_build", label: "Build Proposal", alt: "upload_edit" },
            { key: "editor", label: "Edit & Refine", alt: undefined },
            { key: "preview", label: "Preview & Submit", alt: undefined },
          ].map((s, i) => {
            const stepOrder: Step[] = ["rfp_analysis", "choice", "chat_build", "editor", "preview"];
            const altStepOrder: Step[] = ["rfp_analysis", "choice", "upload_edit", "editor", "preview"];
            const currentIdx = Math.max(stepOrder.indexOf(step), altStepOrder.indexOf(step));
            const isActive = step === s.key || step === s.alt;
            const isPast = i < currentIdx;
            return (
              <div key={s.key} className="flex items-center gap-2 shrink-0">
                {i > 0 && <div className={`w-8 h-0.5 ${isPast ? "bg-blue-500" : "bg-slate-200"}`} />}
                <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium transition-all ${isActive ? "bg-blue-600 text-white shadow-md" : isPast ? "bg-blue-100 text-blue-700" : "bg-slate-100 text-slate-400"}`}>
                  <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${isActive ? "bg-white/20" : isPast ? "bg-blue-200 text-blue-700" : "bg-slate-200"}`}>
                    {isPast ? "✓" : i + 1}
                  </span>
                  {s.label}
                </div>
              </div>
            );
          })}
        </div>

        {/* ─── Contract Summary Strip ─── */}
        <div className="bg-blue-50 border border-blue-200/60 rounded-2xl p-4 mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <p className="text-[10px] uppercase tracking-wider text-blue-500 font-semibold mb-0.5">Applying to</p>
            <h1 className="text-base font-bold text-slate-900">{contract.title as string}</h1>
          </div>
          <div className="flex items-center gap-4 text-xs text-slate-500">
            <span>Budget: <span className="font-semibold text-slate-700">${contract.budget as string}</span></span>
            <span>Deadline: <span className="font-semibold text-slate-700">{contract.deadline as string}</span></span>
          </div>
        </div>

        {/* ═══════════════════════════════════════════════════ */}
        {/*           STEP 1: RFP ANALYSIS                     */}
        {/* ═══════════════════════════════════════════════════ */}
        {step === "rfp_analysis" && (
          <div className="space-y-6">
            {/* RFP Preview */}
            {typeof contract.rfp_document === "string" && !(contract.rfp_document).startsWith("data:") && (
              <div className="bg-white rounded-2xl border border-slate-200/60 p-6 shadow-sm">
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-10 h-10 bg-violet-100 rounded-xl flex items-center justify-center">
                    <svg className="w-5 h-5 text-violet-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                  </div>
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900">RFP Document</h2>
                    <p className="text-xs text-slate-400">{contract.rfp_file_name ? contract.rfp_file_name as string : "Contract requirements"}</p>
                  </div>
                </div>
                <div className="bg-slate-50 rounded-xl p-5 text-sm text-slate-600 whitespace-pre-wrap font-mono max-h-72 overflow-y-auto border border-slate-200/60 leading-relaxed">
                  {String(contract.rfp_document)}
                </div>
              </div>
            )}

            {/* Contract Details */}
            <div className="bg-white rounded-2xl border border-slate-200/60 p-6 shadow-sm">
              <h2 className="text-lg font-semibold text-slate-900 mb-2">Contract Details</h2>
              <p className="text-sm text-slate-600 leading-relaxed mb-4">{contract.description as string}</p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                <div className="bg-slate-50 rounded-xl p-3"><p className="text-slate-400 text-xs">Budget</p><p className="font-semibold text-slate-900">${contract.budget as string}</p></div>
                <div className="bg-slate-50 rounded-xl p-3"><p className="text-slate-400 text-xs">Deadline</p><p className="font-semibold text-slate-900">{contract.deadline as string}</p></div>
                <div className="bg-slate-50 rounded-xl p-3"><p className="text-slate-400 text-xs">Industry</p><p className="font-semibold text-slate-900">{(contract.industry as string) || "N/A"}</p></div>
                <div className="bg-slate-50 rounded-xl p-3"><p className="text-slate-400 text-xs">Certifications</p><p className="font-semibold text-slate-900">{(contract.required_certifications as string) || "None"}</p></div>
              </div>
            </div>

            {/* AI Analysis */}
            {rfpAnalysis && (
              <div className="bg-white rounded-2xl border border-violet-200/60 p-6 shadow-sm">
                <div className="flex items-center gap-2 mb-4">
                  <div className="w-8 h-8 bg-violet-100 rounded-lg flex items-center justify-center">
                    <svg className="w-4 h-4 text-violet-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
                  </div>
                  <h2 className="text-lg font-semibold text-slate-900">AI Analysis</h2>
                </div>
                <p className="text-sm text-slate-600 mb-4 leading-relaxed">{rfpAnalysis.summary}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {(rfpAnalysis.key_requirements?.length ?? 0) > 0 && (
                    <div>
                      <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Key Requirements</h3>
                      <ul className="space-y-1">{rfpAnalysis.key_requirements.map((r, i) => (
                        <li key={i} className="text-sm text-slate-600 flex items-start gap-2">
                          <svg className="w-4 h-4 text-blue-500 mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
                          {r}
                        </li>
                      ))}</ul>
                    </div>
                  )}
                  {(rfpAnalysis.evaluation_criteria?.length ?? 0) > 0 && (
                    <div>
                      <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Evaluation Criteria</h3>
                      <ul className="space-y-1">{rfpAnalysis.evaluation_criteria.map((c, i) => (
                        <li key={i} className="text-sm text-slate-600 flex items-start gap-2">
                          <svg className="w-4 h-4 text-emerald-500 mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                          {c}
                        </li>
                      ))}</ul>
                    </div>
                  )}
                  {(rfpAnalysis.deliverables?.length ?? 0) > 0 && (
                    <div>
                      <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Expected Deliverables</h3>
                      <ul className="space-y-1">{rfpAnalysis.deliverables.map((d, i) => (
                        <li key={i} className="text-sm text-slate-600 flex items-start gap-2">
                          <svg className="w-4 h-4 text-violet-500 mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" /></svg>
                          {d}
                        </li>
                      ))}</ul>
                    </div>
                  )}
                  {(rfpAnalysis.required_certifications?.length ?? 0) > 0 && (
                    <div>
                      <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Required Certifications</h3>
                      <div className="flex flex-wrap gap-2">{rfpAnalysis.required_certifications.map((c, i) => (
                        <span key={i} className="bg-amber-50 text-amber-700 px-2.5 py-1 rounded-lg text-xs font-medium">{c}</span>
                      ))}</div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex flex-col sm:flex-row gap-3">
              {!rfpAnalysis && (
                <button onClick={handleAnalyzeRfp} disabled={analyzingRfp} className="flex-1 flex items-center justify-center gap-2 bg-violet-600 text-white px-6 py-3.5 rounded-xl text-sm font-semibold hover:bg-violet-700 disabled:opacity-50 transition-all shadow-sm">
                  {analyzingRfp ? (
                    <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />Analyzing RFP...</>
                  ) : (
                    <><svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>Analyze RFP with AI</>
                  )}
                </button>
              )}
              <button onClick={() => setStep("choice")} className={`flex-1 flex items-center justify-center gap-2 ${rfpAnalysis ? "bg-blue-600 hover:bg-blue-700" : "bg-slate-200 text-slate-700 hover:bg-slate-300"} text-white px-6 py-3.5 rounded-xl text-sm font-semibold transition-all shadow-sm`}>
                Continue to Proposal Builder
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
              </button>
            </div>
          </div>
        )}

        {/* ═══════════════════════════════════════════════════ */}
        {/*           STEP 2: CHOICE                            */}
        {/* ═══════════════════════════════════════════════════ */}
        {step === "choice" && (
          <div className="space-y-6">
            <div className="text-center mb-2">
              <h2 className="text-2xl font-bold text-slate-900">How would you like to create your proposal?</h2>
              <p className="text-sm text-slate-500 mt-2">Choose your preferred method — our AI will help you build a winning proposal either way.</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              {/* Build from Scratch */}
              <button onClick={() => {
                setChatMessages([]);
                setStep("chat_build");
              }} className="group bg-white border-2 border-slate-200 hover:border-violet-400 rounded-2xl p-8 text-left transition-all hover:shadow-lg">
                <div className="w-14 h-14 bg-violet-100 group-hover:bg-violet-200 rounded-2xl flex items-center justify-center mb-5 transition-colors">
                  <svg className="w-7 h-7 text-violet-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
                </div>
                <h3 className="text-lg font-bold text-slate-900 mb-2">Build from Scratch</h3>
                <p className="text-sm text-slate-500 leading-relaxed mb-4">Our AI assistant will interview you step-by-step, asking targeted questions based on the RFP requirements to build a professional proposal.</p>
                <div className="flex flex-wrap gap-2">
                  <span className="bg-violet-50 text-violet-600 px-2.5 py-1 rounded-lg text-xs font-medium">AI-Guided</span>
                  <span className="bg-violet-50 text-violet-600 px-2.5 py-1 rounded-lg text-xs font-medium">Interactive Chat</span>
                  <span className="bg-violet-50 text-violet-600 px-2.5 py-1 rounded-lg text-xs font-medium">RFP-Tailored</span>
                </div>
              </button>

              {/* Edit Existing */}
              <button onClick={() => setStep("upload_edit")} className="group bg-white border-2 border-slate-200 hover:border-blue-400 rounded-2xl p-8 text-left transition-all hover:shadow-lg">
                <div className="w-14 h-14 bg-blue-100 group-hover:bg-blue-200 rounded-2xl flex items-center justify-center mb-5 transition-colors">
                  <svg className="w-7 h-7 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" /></svg>
                </div>
                <h3 className="text-lg font-bold text-slate-900 mb-2">Edit Existing Proposal</h3>
                <p className="text-sm text-slate-500 leading-relaxed mb-4">Upload your existing proposal document. Our AI will parse it into sections so you can edit, enhance, and refine each part before submitting.</p>
                <div className="flex flex-wrap gap-2">
                  <span className="bg-blue-50 text-blue-600 px-2.5 py-1 rounded-lg text-xs font-medium">Upload &amp; Parse</span>
                  <span className="bg-blue-50 text-blue-600 px-2.5 py-1 rounded-lg text-xs font-medium">Section Editor</span>
                  <span className="bg-blue-50 text-blue-600 px-2.5 py-1 rounded-lg text-xs font-medium">AI Refinement</span>
                </div>
              </button>
            </div>

            <button onClick={() => setStep("rfp_analysis")} className="flex items-center gap-1.5 text-sm text-slate-400 hover:text-slate-600 transition-colors mx-auto">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
              Back to RFP Analysis
            </button>
          </div>
        )}

        {/* ═══════════════════════════════════════════════════ */}
        {/*           STEP 3a: AI CHAT BUILDER                  */}
        {/* ═══════════════════════════════════════════════════ */}
        {step === "chat_build" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-900">AI Proposal Builder</h2>
                <p className="text-xs text-slate-500">Answer all 15 sections. The AI will ask about each one in order.</p>
              </div>
              <div className="flex gap-2">
                {(proposalReady || chatMessages.length >= 6) && !showPdfOptions && (
                  <button onClick={handleGenerateFromChat} disabled={generatingProposal} className="flex items-center gap-2 bg-emerald-600 text-white px-5 py-2.5 rounded-xl text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50 transition-all shadow-sm">
                    {generatingProposal ? (
                      <><div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />Generating...</>
                    ) : (
                      <><svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>Generate Proposal</>
                    )}
                  </button>
                )}
                {showPdfOptions && (
                  <button onClick={() => setStep("editor")} className="flex items-center gap-2 bg-blue-600 text-white px-5 py-2.5 rounded-xl text-sm font-semibold hover:bg-blue-700 transition-all shadow-sm">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>
                    Edit Sections
                  </button>
                )}
              </div>
            </div>

            {/* Section Progress Bar */}
            <div className="bg-white rounded-2xl border border-slate-200/60 p-4 shadow-sm">
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-semibold text-slate-600">Interview Progress</p>
                <span className="text-xs font-bold text-violet-600">{Math.min(sectionIndex, 15)}/15 Sections</span>
              </div>
              <div className="w-full bg-slate-100 rounded-full h-2.5">
                <div className="bg-gradient-to-r from-violet-500 to-emerald-500 h-2.5 rounded-full transition-all duration-700 ease-out" style={{ width: `${(Math.min(sectionIndex, 15) / 15) * 100}%` }} />
              </div>
            </div>

            {/* Main chat + sidebar layout */}
            <div className="flex gap-4">
              {/* Section Progress Sidebar */}
              <div className="hidden lg:block w-52 shrink-0">
                <div className="bg-white rounded-2xl border border-slate-200/60 p-3 shadow-sm sticky top-24">
                  <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold px-2 mb-2">Section Checklist</p>
                  <div className="space-y-0.5 max-h-[26rem] overflow-y-auto">
                    {(Object.keys(SECTION_LABELS) as (keyof ProposalSections)[]).map((key, idx) => {
                      const isCovered = idx < sectionIndex;
                      const isAsking = idx === sectionIndex;
                      return (
                        <div
                          key={key}
                          className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-all ${isCovered ? "bg-emerald-50 text-emerald-700" : isAsking ? "bg-violet-50 text-violet-700 ring-1 ring-violet-300" : "text-slate-500"}`}
                        >
                          {isCovered ? (
                            <svg className="w-3.5 h-3.5 text-emerald-500 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" /></svg>
                          ) : isAsking ? (
                            <div className="w-3.5 h-3.5 border-2 border-violet-500 rounded-full shrink-0 bg-violet-200 animate-pulse" />
                          ) : (
                            <div className="w-3.5 h-3.5 border-2 border-slate-300 rounded-full shrink-0" />
                          )}
                          <span className={`truncate ${isCovered ? "font-medium" : isAsking ? "font-semibold" : ""}`}>{SECTION_LABELS[key]}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Chat Window */}
              <div className="flex-1 min-w-0">
                <div className="bg-white rounded-2xl border border-slate-200/60 shadow-sm overflow-hidden">
                  <div className="h-[28rem] overflow-y-auto p-5 space-y-4">
                    {/* Welcome message */}
                    {chatMessages.length === 0 && !chatLoading && (
                      <div className="flex gap-3">
                        <div className="w-8 h-8 bg-violet-100 rounded-full flex items-center justify-center shrink-0">
                          <svg className="w-4 h-4 text-violet-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
                        </div>
                        <div className="bg-slate-50 rounded-2xl rounded-tl-sm px-4 py-3 max-w-[80%]">
                          <p className="text-sm text-slate-700 leading-relaxed">
                            Hi! I&apos;m your AI proposal assistant. I&apos;ll guide you through <strong>all 15 sections</strong> to build a comprehensive proposal for <strong>{contract.title as string}</strong>.
                            {rfpAnalysis && <> I&apos;ve analyzed the RFP and will tailor my questions to the requirements.</>}
                            {" "}Let&apos;s start with <strong>Section 1: Vendor Basic Information</strong> — tell me your company name, primary contact, email, phone, address, and years of experience.
                          </p>
                        </div>
                      </div>
                    )}

                    {chatMessages.map((msg, i) => (
                      <div key={i} className={`flex gap-3 ${msg.role === "user" ? "flex-row-reverse" : ""}`}>
                        <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${msg.role === "user" ? "bg-blue-100" : "bg-violet-100"}`}>
                          {msg.role === "user" ? (
                            <svg className="w-4 h-4 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" /></svg>
                          ) : (
                            <svg className="w-4 h-4 text-violet-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
                          )}
                        </div>
                        <div className={`rounded-2xl px-4 py-3 max-w-[80%] ${msg.role === "user" ? "bg-blue-600 text-white rounded-tr-sm" : "bg-slate-50 text-slate-700 rounded-tl-sm"}`}>
                          <p className="text-sm leading-relaxed whitespace-pre-wrap">{msg.content}</p>
                        </div>
                      </div>
                    ))}

                    {chatLoading && (
                      <div className="flex gap-3">
                        <div className="w-8 h-8 bg-violet-100 rounded-full flex items-center justify-center shrink-0">
                          <svg className="w-4 h-4 text-violet-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
                        </div>
                        <div className="bg-slate-50 rounded-2xl rounded-tl-sm px-4 py-3">
                          <div className="flex gap-1.5">
                            <div className="w-2 h-2 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: "0ms" }} />
                            <div className="w-2 h-2 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: "150ms" }} />
                            <div className="w-2 h-2 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: "300ms" }} />
                          </div>
                        </div>
                      </div>
                    )}
                    <div ref={chatEndRef} />
                  </div>

                  {/* Input */}
                  <div className="border-t border-slate-200/60 p-4 bg-slate-50/50">
                    <form onSubmit={(e) => { e.preventDefault(); handleSendChat(); }} className="flex gap-3">
                      <input
                        value={chatInput}
                        onChange={(e) => setChatInput(e.target.value)}
                        placeholder="Type your response..."
                        disabled={chatLoading}
                        className="flex-1 border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-400 transition-all disabled:opacity-50 bg-white"
                      />
                      <button type="submit" disabled={chatLoading || !chatInput.trim()} className="bg-violet-600 text-white px-5 py-2.5 rounded-xl text-sm font-semibold hover:bg-violet-700 disabled:opacity-50 transition-all shadow-sm">
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" /></svg>
                      </button>
                    </form>
                  </div>
                </div>
              </div>
            </div>

            {/* ═══ PDF Options Panel (shown after proposal generation) ═══ */}
            {showPdfOptions && (
              <div className="bg-gradient-to-r from-emerald-50 to-blue-50 rounded-2xl border border-emerald-200/60 p-6 shadow-sm space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-emerald-100 rounded-xl flex items-center justify-center">
                    <svg className="w-5 h-5 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900">Proposal Generated Successfully!</h3>
                    <p className="text-xs text-slate-500">Choose a PDF template and download, or continue to the editor for refinements.</p>
                  </div>
                </div>

                {/* Template Picker */}
                <div>
                  <h4 className="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-2">PDF Template</h4>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {TEMPLATE_OPTIONS.map((t) => (
                      <button key={t.key} onClick={() => setSelectedTemplate(t.key)} className={`p-3 rounded-xl border-2 text-left transition-all ${selectedTemplate === t.key ? "border-emerald-500 bg-emerald-50" : "border-slate-200 bg-white hover:border-slate-300"}`}>
                        <p className="text-sm font-semibold text-slate-800">{t.label}</p>
                        <p className="text-[10px] text-slate-400 mt-0.5">{t.desc}</p>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Section Summary */}
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                  {(Object.keys(SECTION_LABELS) as (keyof ProposalSections)[]).map((key) => (
                    <div key={key} className={`px-2 py-1.5 rounded-lg text-center ${sections[key] ? "bg-emerald-100/80" : "bg-slate-100"}`}>
                      <p className="text-[9px] text-slate-500 truncate">{SECTION_LABELS[key]}</p>
                      {sections[key] ? (
                        <svg className="w-3.5 h-3.5 text-emerald-500 mx-auto mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" /></svg>
                      ) : (
                        <svg className="w-3.5 h-3.5 text-slate-300 mx-auto mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 12H4" /></svg>
                      )}
                    </div>
                  ))}
                </div>

                {/* Action Buttons */}
                <div className="flex flex-wrap gap-3 pt-2">
                  <button onClick={() => downloadProposalPDF({ title: proposalTitle || "Vendor Proposal", vendorName: profile?.company_name || "Vendor", contractTitle: (contract?.title as string) || "Contract", totalPrice, timeline: timelineSummary, sections, sectionLabels: SECTION_LABELS, template: selectedTemplate, chartData, executiveSummary })} className="flex items-center gap-2 bg-emerald-600 text-white px-5 py-2.5 rounded-xl text-sm font-semibold hover:bg-emerald-700 transition-all shadow-sm">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                    Download PDF
                  </button>
                  <button onClick={() => setStep("editor")} className="flex items-center gap-2 bg-white text-slate-700 px-5 py-2.5 rounded-xl text-sm font-semibold hover:bg-slate-50 transition-all border border-slate-200 shadow-sm">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>
                    Edit &amp; Refine Sections
                  </button>
                  <button onClick={() => setStep("preview")} className="flex items-center gap-2 bg-white text-slate-700 px-5 py-2.5 rounded-xl text-sm font-semibold hover:bg-slate-50 transition-all border border-slate-200 shadow-sm">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>
                    Preview &amp; Submit
                  </button>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between">
              <button onClick={() => setStep("choice")} className="flex items-center gap-1.5 text-sm text-slate-400 hover:text-slate-600 transition-colors">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
                Back
              </button>
              {chatMessages.length > 0 && (
                <p className="text-xs text-slate-400">{chatMessages.filter((m) => m.role === "user").length} responses &middot; {Math.min(sectionIndex, 15)}/15 sections covered</p>
              )}
            </div>
          </div>
        )}

        {/* ═══════════════════════════════════════════════════ */}
        {/*           STEP 3b: UPLOAD & EDIT                    */}
        {/* ═══════════════════════════════════════════════════ */}
        {step === "upload_edit" && (
          <div className="space-y-6">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Upload Your Existing Proposal</h2>
              <p className="text-xs text-slate-500 mt-1">Upload a text-based proposal document. Our AI will parse it into editable sections.</p>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/60 p-8 shadow-sm">
              <label className="group flex flex-col items-center justify-center w-full h-48 border-2 border-dashed border-slate-300 hover:border-blue-400 hover:bg-blue-50/30 rounded-xl cursor-pointer transition-all">
                <input type="file" accept=".txt,.doc,.docx,.pdf" onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    if (f.size > 700_000) { alert("File must be under 700 KB."); return; }
                    setUploadFile(f);
                    setUploadFileName(f.name);
                  }
                }} className="hidden" />
                {uploadFileName ? (
                  <div className="text-center">
                    <div className="w-12 h-12 bg-emerald-100 rounded-xl flex items-center justify-center mx-auto mb-3">
                      <svg className="w-6 h-6 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                    </div>
                    <p className="text-sm font-semibold text-slate-700">{uploadFileName}</p>
                    <p className="text-xs text-slate-400 mt-1">Click to replace</p>
                  </div>
                ) : (
                  <div className="text-center">
                    <svg className="w-10 h-10 text-slate-400 mx-auto mb-3 group-hover:text-blue-500 transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" /></svg>
                    <p className="text-sm font-medium text-slate-600">Click to upload proposal document</p>
                    <p className="text-xs text-slate-400 mt-1">TXT files recommended &middot; Up to 700 KB</p>
                  </div>
                )}
              </label>

              {uploadFile && (
                <button onClick={handleParseUpload} disabled={parsingUpload} className="mt-5 w-full flex items-center justify-center gap-2 bg-blue-600 text-white px-6 py-3.5 rounded-xl text-sm font-semibold hover:bg-blue-700 disabled:opacity-50 transition-all shadow-sm">
                  {parsingUpload ? (
                    <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />Parsing with AI...</>
                  ) : (
                    <><svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>Parse &amp; Load into Editor</>
                  )}
                </button>
              )}
            </div>

            <button onClick={() => setStep("choice")} className="flex items-center gap-1.5 text-sm text-slate-400 hover:text-slate-600 transition-colors">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
              Back
            </button>
          </div>
        )}

        {/* ═══════════════════════════════════════════════════ */}
        {/*           STEP 4: PROPOSAL EDITOR                   */}
        {/* ═══════════════════════════════════════════════════ */}
        {step === "editor" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Proposal Editor</h2>
                <p className="text-xs text-slate-500">Edit each section. Use AI to refine any section, or type directly.</p>
              </div>
              <button onClick={() => setStep("preview")} className="flex items-center gap-2 bg-emerald-600 text-white px-5 py-2.5 rounded-xl text-sm font-semibold hover:bg-emerald-700 transition-all shadow-sm">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>
                Preview &amp; Submit
              </button>
            </div>

            {/* Proposal Title & Meta */}
            <div className="bg-white rounded-2xl border border-slate-200/60 p-5 shadow-sm">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-1">
                  <label className="block text-xs font-semibold text-slate-500 mb-1.5">Proposal Title</label>
                  <input value={proposalTitle} onChange={(e) => setProposalTitle(e.target.value)} className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1.5">Total Price</label>
                  <input value={totalPrice} onChange={(e) => setTotalPrice(e.target.value)} placeholder="e.g., $45,000" className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1.5">Timeline</label>
                  <input value={timelineSummary} onChange={(e) => setTimelineSummary(e.target.value)} placeholder="e.g., 3 months" className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all" />
                </div>
              </div>
            </div>

            {/* Section Navigation */}
            <div className="flex gap-6">
              {/* Sidebar */}
              <div className="hidden md:block w-56 shrink-0">
                <div className="bg-white rounded-2xl border border-slate-200/60 p-3 shadow-sm sticky top-24">
                  <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold px-2 mb-2">Sections</p>
                  <div className="space-y-0.5">
                    {(Object.keys(SECTION_LABELS) as (keyof ProposalSections)[]).map((key) => (
                      <button
                        key={key}
                        onClick={() => setActiveEditorSection(key)}
                        className={`w-full text-left px-3 py-2 rounded-lg text-xs font-medium transition-all flex items-center gap-2 ${activeEditorSection === key ? "bg-blue-50 text-blue-700" : "text-slate-500 hover:bg-slate-50 hover:text-slate-700"}`}
                      >
                        <svg className={`w-3.5 h-3.5 shrink-0 ${activeEditorSection === key ? "text-blue-500" : "text-slate-400"}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={SECTION_ICONS[key]} /></svg>
                        <span className="truncate">{SECTION_LABELS[key]}</span>
                        {sections[key] && <div className="w-1.5 h-1.5 bg-emerald-400 rounded-full ml-auto shrink-0" />}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Editor Area */}
              <div className="flex-1 min-w-0 space-y-4">
                {/* Mobile section selector */}
                <div className="md:hidden">
                  <select
                    value={activeEditorSection}
                    onChange={(e) => setActiveEditorSection(e.target.value as keyof ProposalSections)}
                    className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  >
                    {(Object.keys(SECTION_LABELS) as (keyof ProposalSections)[]).map((key) => (
                      <option key={key} value={key}>{SECTION_LABELS[key]} {sections[key] ? "✓" : ""}</option>
                    ))}
                  </select>
                </div>

                {/* Active Section Editor */}
                <div className="bg-white rounded-2xl border border-slate-200/60 p-6 shadow-sm">
                  <div className="flex items-center gap-3 mb-4">
                    <div className="w-9 h-9 bg-blue-50 rounded-lg flex items-center justify-center">
                      <svg className="w-5 h-5 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={SECTION_ICONS[activeEditorSection]} /></svg>
                    </div>
                    <h3 className="text-base font-semibold text-slate-900">{SECTION_LABELS[activeEditorSection]}</h3>
                  </div>

                  <textarea
                    value={sections[activeEditorSection]}
                    onChange={(e) => setSections((prev) => ({ ...prev, [activeEditorSection]: e.target.value }))}
                    rows={12}
                    placeholder={`Write your ${SECTION_LABELS[activeEditorSection].toLowerCase()} here...`}
                    className="w-full border border-slate-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all leading-relaxed resize-y"
                  />

                  {/* AI Edit Section */}
                  <div className="mt-4 pt-4 border-t border-slate-100">
                    {editingSection === activeEditorSection ? (
                      <div className="space-y-3">
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 bg-violet-100 rounded-md flex items-center justify-center">
                            <svg className="w-3.5 h-3.5 text-violet-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
                          </div>
                          <p className="text-xs font-semibold text-slate-700">AI Edit Instructions</p>
                        </div>
                        <textarea
                          value={editInstructions}
                          onChange={(e) => setEditInstructions(e.target.value)}
                          rows={2}
                          placeholder="e.g., Make it more concise, add more technical detail, emphasize our experience with similar projects..."
                          className="w-full border border-violet-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-400 transition-all bg-violet-50/30"
                        />
                        <div className="flex gap-2">
                          <button onClick={() => handleEditSection(activeEditorSection)} disabled={editLoading || !editInstructions.trim()} className="flex items-center gap-1.5 bg-violet-600 text-white px-4 py-2 rounded-lg text-xs font-semibold hover:bg-violet-700 disabled:opacity-50 transition-all">
                            {editLoading ? (
                              <><div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />Editing...</>
                            ) : (
                              <><svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>Apply AI Edit</>
                            )}
                          </button>
                          <button onClick={() => { setEditingSection(null); setEditInstructions(""); }} className="text-xs text-slate-400 hover:text-slate-600 px-3 py-2 transition-colors">Cancel</button>
                        </div>
                      </div>
                    ) : (
                      <button onClick={() => setEditingSection(activeEditorSection)} className="flex items-center gap-2 text-xs text-violet-600 hover:text-violet-700 font-medium transition-colors">
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
                        Refine with AI
                      </button>
                    )}
                  </div>
                </div>

                {/* Quick Section Navigation */}
                <div className="flex justify-between">
                  {(() => {
                    const keys = Object.keys(SECTION_LABELS) as (keyof ProposalSections)[];
                    const idx = keys.indexOf(activeEditorSection);
                    return (
                      <>
                        <button onClick={() => idx > 0 && setActiveEditorSection(keys[idx - 1])} disabled={idx === 0} className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-600 disabled:opacity-30 transition-colors">
                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
                          Previous Section
                        </button>
                        <button onClick={() => idx < keys.length - 1 && setActiveEditorSection(keys[idx + 1])} disabled={idx === keys.length - 1} className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-600 disabled:opacity-30 transition-colors">
                          Next Section
                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
                        </button>
                      </>
                    );
                  })()}
                </div>
              </div>
            </div>

            <button onClick={() => setStep("choice")} className="flex items-center gap-1.5 text-sm text-slate-400 hover:text-slate-600 transition-colors">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
              Back to Method Selection
            </button>
          </div>
        )}

        {/* ═══════════════════════════════════════════════════ */}
        {/*           STEP 5: PREVIEW & SUBMIT                  */}
        {/* ═══════════════════════════════════════════════════ */}
        {step === "preview" && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Preview Your Proposal</h2>
                <p className="text-xs text-slate-500">Review your complete proposal before submitting.</p>
              </div>
              <button onClick={() => setStep("editor")} className="flex items-center gap-1.5 text-sm text-slate-500 hover:text-blue-600 transition-colors">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>
                Edit
              </button>
            </div>

            {/* Proposal Document Preview */}
            <div className="bg-white rounded-2xl border border-slate-200/60 shadow-sm overflow-hidden">
              {/* Header */}
              <div className="bg-gradient-to-r from-blue-600 to-violet-600 p-8 text-white">
                <p className="text-[10px] uppercase tracking-wider text-blue-200 mb-1">Vendor Proposal</p>
                <h1 className="text-2xl font-bold">{proposalTitle || "Untitled Proposal"}</h1>
                <div className="flex flex-wrap gap-4 mt-4 text-sm text-blue-100">
                  <span>Vendor: <strong className="text-white">{profile?.company_name || "N/A"}</strong></span>
                  <span>Contract: <strong className="text-white">{contract.title as string}</strong></span>
                  <span>Price: <strong className="text-white">{totalPrice || "TBD"}</strong></span>
                  <span>Timeline: <strong className="text-white">{timelineSummary || "TBD"}</strong></span>
                </div>
              </div>

              {/* Template Selector & AI Tools */}
              <div className="px-6 sm:px-8 pt-6 space-y-4">
                {/* Template Picker */}
                <div>
                  <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">PDF Template</h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {TEMPLATE_OPTIONS.map((t) => (
                      <button key={t.key} onClick={() => setSelectedTemplate(t.key)} className={`p-3 rounded-xl border-2 text-left transition-all ${selectedTemplate === t.key ? "border-blue-500 bg-blue-50" : "border-slate-200 hover:border-slate-300"}`}>
                        <p className="text-sm font-semibold text-slate-800">{t.label}</p>
                        <p className="text-[10px] text-slate-400 mt-0.5">{t.desc}</p>
                      </button>
                    ))}
                  </div>
                </div>

                {/* AI Operations */}
                <div className="flex flex-wrap gap-2">
                  <button onClick={handleCritique} disabled={critiquing} className="flex items-center gap-1.5 bg-violet-50 text-violet-700 px-4 py-2 rounded-lg text-xs font-semibold hover:bg-violet-100 disabled:opacity-50 transition-all border border-violet-200">
                    {critiquing ? <><div className="w-3 h-3 border-2 border-violet-400/30 border-t-violet-600 rounded-full animate-spin" />Analyzing...</> : <><svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" /></svg>AI Critique</>}
                  </button>
                  {critique && (
                    <button onClick={handleRefineAll} disabled={refining} className="flex items-center gap-1.5 bg-emerald-50 text-emerald-700 px-4 py-2 rounded-lg text-xs font-semibold hover:bg-emerald-100 disabled:opacity-50 transition-all border border-emerald-200">
                      {refining ? <><div className="w-3 h-3 border-2 border-emerald-400/30 border-t-emerald-600 rounded-full animate-spin" />Refining...</> : <><svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>Auto-Refine All</>}
                    </button>
                  )}
                  <button onClick={handleExtractCharts} disabled={extractingCharts} className="flex items-center gap-1.5 bg-blue-50 text-blue-700 px-4 py-2 rounded-lg text-xs font-semibold hover:bg-blue-100 disabled:opacity-50 transition-all border border-blue-200">
                    {extractingCharts ? <><div className="w-3 h-3 border-2 border-blue-400/30 border-t-blue-600 rounded-full animate-spin" />Extracting...</> : <><svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" /></svg>Extract Charts</>}
                  </button>
                  <button onClick={handleExpandAll} disabled={expanding} className="flex items-center gap-1.5 bg-amber-50 text-amber-700 px-4 py-2 rounded-lg text-xs font-semibold hover:bg-amber-100 disabled:opacity-50 transition-all border border-amber-200">
                    {expanding ? <><div className="w-3 h-3 border-2 border-amber-400/30 border-t-amber-600 rounded-full animate-spin" />Expanding...</> : <><svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" /></svg>Expand to Full Proposal (20-40 Pages)</>}
                  </button>
                </div>

                {/* Expand Progress */}
                {expanding && expandProgress && (
                  <div className="bg-amber-50/50 border border-amber-200/60 rounded-xl p-4">
                    <div className="flex items-center justify-between mb-2">
                      <h4 className="text-sm font-semibold text-amber-800">Expanding Proposal</h4>
                      <span className="text-xs font-bold text-amber-600">{expandProgress.current}/{expandProgress.total}</span>
                    </div>
                    <div className="w-full bg-amber-200/40 rounded-full h-2 mb-2">
                      <div className="bg-amber-500 h-2 rounded-full transition-all duration-500" style={{ width: `${(expandProgress.current / expandProgress.total) * 100}%` }} />
                    </div>
                    <p className="text-xs text-amber-700">
                      {expandProgress.phase === "expanding" && `Expanding: ${expandProgress.sectionLabel}`}
                      {expandProgress.phase === "summary" && "Generating Executive Summary..."}
                      {expandProgress.phase === "done" && "Expansion complete!"}
                    </p>
                  </div>
                )}

                {/* Critique Results */}
                {critique && (
                  <div className="bg-violet-50/50 border border-violet-200/60 rounded-xl p-4">
                    <div className="flex items-center justify-between mb-3">
                      <h4 className="text-sm font-semibold text-violet-800">AI Critique</h4>
                      <span className={`text-lg font-bold ${critique.overall_score >= 80 ? "text-emerald-600" : critique.overall_score >= 60 ? "text-amber-600" : "text-red-600"}`}>{critique.overall_score}/100</span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
                      {Object.entries(critique.section_scores ?? {}).slice(0, 8).map(([key, s]) => (
                        <div key={key} className="bg-white rounded-lg p-2 text-center">
                          <p className="text-[10px] text-slate-400 truncate">{key.replace(/_/g, " ")}</p>
                          <p className={`text-sm font-bold ${s.score >= 80 ? "text-emerald-600" : s.score >= 60 ? "text-amber-600" : "text-red-600"}`}>{s.score}</p>
                        </div>
                      ))}
                    </div>
                    {(critique.weaknesses?.length ?? 0) > 0 && (
                      <div className="text-xs text-violet-700 space-y-1">
                        <p className="font-semibold">Areas to improve:</p>
                        <ul className="list-disc pl-4 space-y-0.5">{critique.weaknesses.slice(0, 4).map((w, i) => <li key={i}>{w}</li>)}</ul>
                      </div>
                    )}
                  </div>
                )}

                {/* Chart Data Preview */}
                {chartData && (
                  <div className="bg-blue-50/50 border border-blue-200/60 rounded-xl p-4">
                    <h4 className="text-sm font-semibold text-blue-800 mb-2">Chart Data Extracted</h4>
                    <div className="flex flex-wrap gap-3 text-xs text-blue-700">
                      {(chartData.cost_breakdown?.length ?? 0) > 0 && <span className="bg-blue-100 px-2.5 py-1 rounded-lg">{chartData.cost_breakdown.length} cost items</span>}
                      {(chartData.timeline_phases?.length ?? 0) > 0 && <span className="bg-blue-100 px-2.5 py-1 rounded-lg">{chartData.timeline_phases.length} timeline phases</span>}
                      {(chartData.team_structure?.length ?? 0) > 0 && <span className="bg-blue-100 px-2.5 py-1 rounded-lg">{chartData.team_structure.length} team members</span>}
                      {(chartData.risk_matrix?.length ?? 0) > 0 && <span className="bg-blue-100 px-2.5 py-1 rounded-lg">{chartData.risk_matrix.length} risks</span>}
                      {(chartData.deliverables_progress?.length ?? 0) > 0 && <span className="bg-blue-100 px-2.5 py-1 rounded-lg">{chartData.deliverables_progress.length} deliverables</span>}
                    </div>
                    <p className="text-[10px] text-blue-500 mt-2">Charts will be included in the generated PDF.</p>
                  </div>
                )}
              </div>

              {/* Sections */}
              <div className="p-6 sm:p-8 space-y-8">
                {/* Executive Summary */}
                {executiveSummary && (
                  <div className="bg-gradient-to-r from-blue-50 to-violet-50 border border-blue-200/60 rounded-xl p-5 mb-4">
                    <div className="flex items-center gap-3 mb-3">
                      <span className="w-7 h-7 bg-blue-100 rounded-lg flex items-center justify-center">
                        <svg className="w-4 h-4 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                      </span>
                      <h3 className="text-base font-semibold text-blue-900">Executive Summary</h3>
                    </div>
                    <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap pl-10">{executiveSummary}</p>
                  </div>
                )}
                {(Object.keys(SECTION_LABELS) as (keyof ProposalSections)[]).map((key, idx) => (
                  sections[key] ? (
                    <div key={key}>
                      <div className="flex items-center gap-3 mb-3">
                        <span className="w-7 h-7 bg-blue-50 rounded-lg flex items-center justify-center text-xs font-bold text-blue-600">{idx + 1}</span>
                        <h3 className="text-base font-semibold text-slate-900">{SECTION_LABELS[key]}</h3>
                      </div>
                      <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-wrap pl-10">{sections[key]}</p>
                    </div>
                  ) : null
                ))}
              </div>

              {/* Footer */}
              <div className="bg-slate-50 border-t border-slate-200/60 p-6 text-center">
                <p className="text-xs text-slate-400">Submitted by {profile?.company_name || "Vendor"} &middot; {new Date().toLocaleDateString()}</p>
              </div>
            </div>

            {/* Actions */}
            <div className="flex flex-col sm:flex-row gap-3">
              <button onClick={() => setStep("editor")} className="flex-1 flex items-center justify-center gap-2 bg-slate-100 text-slate-700 px-6 py-3.5 rounded-xl text-sm font-semibold hover:bg-slate-200 transition-all">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>
                Go Back &amp; Edit
              </button>
              <button onClick={handleDownloadPDF} className="flex-1 flex items-center justify-center gap-2 bg-blue-600 text-white px-6 py-3.5 rounded-xl text-sm font-semibold hover:bg-blue-700 transition-all shadow-sm">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                Download PDF
              </button>
              <button onClick={handleSubmit} disabled={submitting || !(totalPrice || "").trim()} className="flex-1 flex items-center justify-center gap-2 bg-emerald-600 text-white px-6 py-3.5 rounded-xl text-sm font-bold hover:bg-emerald-700 disabled:opacity-50 transition-all shadow-md">
                {submitting ? (
                  <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />Submitting...</>
                ) : (
                  <><svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>Submit Proposal</>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
