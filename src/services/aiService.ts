const AI_API_BASE = "/api/ai";

export interface RFPInput {
  project_title: string;
  description: string;
  budget: string;
  deadline: string;
  industry: string;
  required_certifications: string;
  mission_objective: string;
}

export interface ProposalInput {
  contract_title: string;
  contract_description: string;
  contract_budget: string;
  vendor_price: string;
  vendor_timeline: string;
  vendor_experience: string;
}

export async function generateRFP(input: RFPInput): Promise<string> {
  const res = await fetch(`${AI_API_BASE}/generate-rfp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error("Failed to generate RFP");
  const data = await res.json();
  return data.rfp;
}

export interface ProposalAnalysis {
  vendor_score: number;
  risk_flags: string[];
  recommendation: string;
  analysis_summary: string;
  breakdown: {
    technical_fit: number;
    cost_efficiency: number;
    experience: number;
    timeline: number;
    compliance: number;
  };
}

export async function analyzeProposal(input: ProposalInput): Promise<ProposalAnalysis> {
  const res = await fetch(`${AI_API_BASE}/analyze-proposal`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error("Failed to analyze proposal");
  const data = await res.json();
  return data.analysis;
}
