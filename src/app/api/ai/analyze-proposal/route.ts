import { NextRequest, NextResponse } from "next/server";
import { ollamaChat, ollamaChatJSON, AGENT_MODEL } from "@/lib/ollama";

export const maxDuration = 300; // 5 minutes for the full 3-agent pipeline

/* ═══════════════════════════════════════════════════════════════════
   Agent 1 — Extractor
   Reads messy text and converts it into clean structured Markdown
   focused only on evaluation-relevant content.
   ═══════════════════════════════════════════════════════════════════ */
async function runExtractor(docType: "RFP" | "Vendor Proposal", text: string): Promise<string> {
  const prompt = `You are Agent 1: The Extractor.
Your job is to read a messy procurement document and convert it into a clean structured Markdown extraction focused only on evaluation-relevant content.

Ignore:
- legal boilerplate
- generic terms and conditions
- repeated headers/footers
- signatures
- annexure text unless it contains scoring-relevant details
- non-evaluative fluff

Extract only the information needed for vendor evaluation.

OUTPUT FORMAT:
Return clean Markdown only.

# Document Type
${docType}

# Core Summary
A 3-6 line plain-English summary of what this document is about.

# Evaluation-Relevant Fields

## Contract / RFP Details
- Contract Title:
- Contract Description:
- Budget:
- Required Deliverables:
- Required Technical Specs:
- Required Timeline:
- Mandatory Compliance Requirements:
- Desired Experience / Qualification Requirements:
- Special Constraints / Risks:

## Vendor Proposal Details
- Vendor Name:
- Proposed Price:
- Proposed Timeline:
- Proposed Solution Summary:
- Relevant Experience Claimed:
- Deliverables Mentioned:
- Technical Specs Mentioned:
- Compliance / Certifications Mentioned:
- Assumptions / Dependencies:
- Risks / Omissions:

# Criteria Extraction
List only the criteria that matter for downstream scoring:
- Price
- Timeline
- Technical Fit Signals
- Experience Signals
- Compliance & Completeness Signals

# Missing / Unclear Information
List all important missing, ambiguous, or unreadable information.

RULES:
- Do not invent values.
- If something is not present, write "Not found".
- Normalize noisy text into concise readable bullets.
- Preserve numeric values, dates, durations, currencies, percentages, and technical requirements exactly when found.
- If multiple conflicting values appear, mention them under "Missing / Unclear Information".

---
DOCUMENT TO EXTRACT:
${text}`;

  const response = await ollamaChat({
    model: AGENT_MODEL.DOCUMENT_ANALYSIS,
    messages: [
      { role: "system", content: "You are a document extraction specialist. Output clean Markdown only. No JSON, no code fences." },
      { role: "user", content: prompt },
    ],
    max_tokens: 4000,
    temperature: 0.2,
  });
  return response;
}

/* ═══════════════════════════════════════════════════════════════════
   Agent 2 — Scorer
   Scores ONE vendor proposal against ONE RFP using weighted criteria.
   ═══════════════════════════════════════════════════════════════════ */
async function runScorer(rfpMarkdown: string, vendorMarkdown: string, vendorName: string): Promise<any> {
  const prompt = `You are Agent 2: The Scorer.
Your task is to evaluate ONE vendor proposal against ONE RFP.
You must score the vendor independently against the contract requirements using these weighted criteria:
- Technical Fit: 30%
- Cost Efficiency: 20%
- Relevant Experience: 20%
- Timeline Fit: 15%
- Compliance & Completeness: 15%

SCORING DEFINITIONS

1. Technical Fit (30%)
Does the vendor proposal match the contract scope, requirements, technical expectations, and deliverables?
Reward direct relevance, specificity, feasibility, and solution suitability.
Do not reward verbosity alone.

2. Cost Efficiency (20%)
Is the proposed price reasonable relative to the contract budget and the value offered?
Cheaper does NOT automatically mean better if the proposal is weak or risky.

3. Relevant Experience (20%)
Does the vendor show relevant prior work for this exact type of contract?
Prefer directly relevant project experience over generic experience.

4. Timeline Fit (15%)
Is the proposed timeline realistic and aligned with the contract needs?
Missing or vague timelines should reduce the score.

5. Compliance & Completeness (15%)
Is the proposal structured, complete, procurement-ready, and aligned with mandatory requirements?
Check for scope clarity, deliverables, assumptions, support, risks, constraints, and completeness.

INPUTS

RFP EXTRACT:
${rfpMarkdown}

VENDOR EXTRACT:
${vendorMarkdown}

INSTRUCTIONS
- First compare the vendor proposal against the RFP requirements.
- Score each criterion from 0 to 100.
- Then compute:
overall_score = (technical_fit * 0.30) + (cost_efficiency * 0.20) + (relevant_experience * 0.20) + (timeline_fit * 0.15) + (compliance_completeness * 0.15)

RECOMMENDATION SCALE
- 85-100: Strongly Recommended
- 70-84: Recommended
- 55-69: Consider
- 40-54: Risky
- Below 40: Not Recommended

RISK RULES
Flag risks such as:
- price materially above budget
- weak technical alignment
- vague or missing timeline
- insufficient relevant experience
- incomplete proposal
- missing compliance information
- unclear deliverables or assumptions

AUDIT REQUIREMENT
You may reason internally in detail, but the final output must be strict JSON only.
Keep each "reason" field to 1 sentence (under 30 words). Keep strengths/weaknesses/risk_flags to short phrases.

RETURN STRICT JSON:
{
  "vendor_name": "${vendorName}",
  "overall_score": <number>,
  "independent_recommendation": "<Strongly Recommended|Recommended|Consider|Risky|Not Recommended>",
  "criterion_scores": {
    "technical_fit": { "score": <number>, "reason": "<string>" },
    "cost_efficiency": { "score": <number>, "reason": "<string>" },
    "relevant_experience": { "score": <number>, "reason": "<string>" },
    "timeline_fit": { "score": <number>, "reason": "<string>" },
    "compliance_completeness": { "score": <number>, "reason": "<string>" }
  },
  "strengths": ["<string>"],
  "weaknesses": ["<string>"],
  "risk_flags": ["<string>"],
  "analysis_summary": "<string>"
}`;

  return await ollamaChatJSON({
    model: AGENT_MODEL.REQUIREMENT_EXTRACTION,
    messages: [
      { role: "system", content: "You are a JSON-only API. You MUST respond with raw valid JSON only. No explanations, no markdown, no text before or after the JSON object. Keep all string values concise (under 30 words each)." },
      { role: "user", content: prompt },
    ],
    max_tokens: 6000,
    temperature: 0.3,
  });
}

/* ═══════════════════════════════════════════════════════════════════
   Agent 3 — Judge
   Compares multiple scored vendors and selects the best one.
   ═══════════════════════════════════════════════════════════════════ */
async function runJudge(rfpMarkdown: string, vendorScores: any[]): Promise<any> {
  const prompt = `You are Agent 3: The Judge.

Your task is to compare multiple vendor evaluations for the same contract and select the best vendor.

IMPORTANT RULES
- Do not automatically choose the cheapest vendor.
- Choose the vendor with the best overall fit for the contract.
- Strong technical alignment matters most.
- Relevant experience is preferred over generic experience.
- Vague, incomplete, or risky proposals must be penalized.
- Vendors with major red flags should be downgraded even if they are cheap.

INPUTS

RFP EXTRACT:
${rfpMarkdown}

SCORED VENDORS JSON:
${JSON.stringify(vendorScores, null, 2)}

COMPARATIVE LABELS
- Best Fit
- Strong Candidate
- Qualified but Weaker Fit
- High Risk
- Not Recommended

YOUR TASK
1. Compare vendors head-to-head using their scored outputs.
2. Rank all vendors from best to worst.
3. Select the final best vendor.
4. Produce a final recommendation view suitable for UX.

OUTPUT REQUIREMENTS
The UI should show only one clear answer first:
- recommended vendor
- headline
- concise summary
- why this vendor won
- key tradeoffs
- short snapshot of other vendors

At the same time, include the comparative ranking for drill-down.
Keep all string fields concise — 1-2 sentences max. Keep array items to short phrases.

RETURN STRICT JSON:
{
  "comparative_analysis": {
    "best_vendor": "<string>",
    "selection_summary": "<string>",
    "ranking": [
      {
        "vendor_name": "<string>",
        "final_score": <number>,
        "comparative_recommendation": "<Best Fit|Strong Candidate|Qualified but Weaker Fit|High Risk|Not Recommended>",
        "strengths": ["<string>"],
        "weaknesses": ["<string>"],
        "why": "<string>"
      }
    ]
  },
  "final_recommendation_view": {
    "recommended_vendor": "<string>",
    "headline": "<string>",
    "summary": "<string>",
    "why_this_vendor_won": ["<string>"],
    "key_tradeoffs": ["<string>"],
    "other_vendors_snapshot": [
      {
        "vendor_name": "<string>",
        "label": "<string>",
        "score": <number>,
        "note": "<string>"
      }
    ]
  }
}`;

  return await ollamaChatJSON({
    model: AGENT_MODEL.QUALITY_ASSURANCE,
    messages: [
      { role: "system", content: "You are a JSON-only API. You MUST respond with raw valid JSON only. No explanations, no markdown, no text before or after the JSON object. Keep all string values concise." },
      { role: "user", content: prompt },
    ],
    max_tokens: 8000,
    temperature: 0.3,
  });
}

/* ═══════════════════════════════════════════════════════════════════
   API Route — Orchestrates the 3-agent pipeline
   ═══════════════════════════════════════════════════════════════════

   Mode "score_single": Agent 1 + Agent 2 for one vendor
   Mode "judge":        Agent 3 to compare all scored vendors
   Mode "full_pipeline": Agent 1 + 2 + 3 for all vendors at once
   ═══════════════════════════════════════════════════════════════════ */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { mode } = body;

    // ── Mode: score_single ─────────────────────────────────────
    // Runs Agent 1 (Extractor) + Agent 2 (Scorer) for a single vendor
    if (mode === "score_single") {
      const { contract_title, contract_description, contract_budget, contract_deadline, contract_certifications,
              vendor_name, vendor_price, vendor_timeline, vendor_experience, proposal_data } = body;

      // Build RFP text from contract fields
      const rfpText = [
        `Contract Title: ${contract_title || "N/A"}`,
        `Description: ${contract_description || "N/A"}`,
        `Budget: $${contract_budget || "N/A"}`,
        `Deadline: ${contract_deadline || "N/A"}`,
        contract_certifications ? `Required Certifications: ${contract_certifications}` : "",
      ].filter(Boolean).join("\n");

      // Build vendor text from proposal_data (full 15 sections) or fallback to summary fields
      let vendorText = "";
      if (proposal_data) {
        try {
          const pd = typeof proposal_data === "string" ? JSON.parse(proposal_data) : proposal_data;
          const sections = pd.sections || {};
          const sectionLabels = pd.sectionLabels || {};
          vendorText = [
            `Vendor: ${vendor_name || pd.vendorName || "Unknown"}`,
            `Proposed Price: $${vendor_price || pd.totalPrice || "N/A"}`,
            `Proposed Timeline: ${vendor_timeline || pd.timeline || "N/A"}`,
            "",
            ...Object.entries(sections).map(([key, val]) =>
              `## ${sectionLabels[key] || key}\n${val}`
            ),
          ].join("\n");
        } catch {
          vendorText = `Vendor: ${vendor_name}\nPrice: $${vendor_price}\nTimeline: ${vendor_timeline}\nExperience: ${vendor_experience}`;
        }
      } else {
        vendorText = `Vendor: ${vendor_name}\nPrice: $${vendor_price}\nTimeline: ${vendor_timeline}\nExperience: ${vendor_experience}`;
      }

      // Agent 1: Extract both documents
      const [rfpMarkdown, vendorMarkdown] = await Promise.all([
        runExtractor("RFP", rfpText),
        runExtractor("Vendor Proposal", vendorText),
      ]);

      // Agent 2: Score
      const scorerResult = await runScorer(rfpMarkdown, vendorMarkdown, vendor_name || "Unknown");

      return NextResponse.json({
        analysis: scorerResult,
        rfp_extract: rfpMarkdown,
        vendor_extract: vendorMarkdown,
      });
    }

    // ── Mode: judge ────────────────────────────────────────────
    // Runs Agent 3 (Judge) to compare all scored vendors
    if (mode === "judge") {
      const { rfp_extract, vendor_scores } = body;
      const judgeResult = await runJudge(rfp_extract, vendor_scores);
      return NextResponse.json({ judge: judgeResult });
    }

    // ── Mode: full_pipeline ────────────────────────────────────
    // Runs all 3 agents for a complete contract evaluation
    if (mode === "full_pipeline") {
      const { contract_title, contract_description, contract_budget, contract_deadline, contract_certifications,
              vendors } = body;

      // Build RFP text
      const rfpText = [
        `Contract Title: ${contract_title || "N/A"}`,
        `Description: ${contract_description || "N/A"}`,
        `Budget: $${contract_budget || "N/A"}`,
        `Deadline: ${contract_deadline || "N/A"}`,
        contract_certifications ? `Required Certifications: ${contract_certifications}` : "",
      ].filter(Boolean).join("\n");

      // Agent 1: Extract RFP once
      const rfpMarkdown = await runExtractor("RFP", rfpText);

      // Agent 1 + 2: Extract and score each vendor (sequentially to avoid Ollama overload)
      const vendorScores: any[] = [];
      const vendorExtracts: Record<string, string> = {};

      for (const v of vendors) {
        let vendorText = "";
        if (v.proposal_data) {
          try {
            const pd = typeof v.proposal_data === "string" ? JSON.parse(v.proposal_data) : v.proposal_data;
            const sections = pd.sections || {};
            const sectionLabels = pd.sectionLabels || {};
            vendorText = [
              `Vendor: ${v.vendor_name || pd.vendorName || "Unknown"}`,
              `Proposed Price: $${v.price || pd.totalPrice || "N/A"}`,
              `Proposed Timeline: ${v.timeline || pd.timeline || "N/A"}`,
              "",
              ...Object.entries(sections).map(([key, val]) =>
                `## ${sectionLabels[key] || key}\n${val}`
              ),
            ].join("\n");
          } catch {
            vendorText = `Vendor: ${v.vendor_name}\nPrice: $${v.price}\nTimeline: ${v.timeline}\nExperience: ${v.experience}`;
          }
        } else {
          vendorText = `Vendor: ${v.vendor_name}\nPrice: $${v.price}\nTimeline: ${v.timeline}\nExperience: ${v.experience}`;
        }

        try {
          const vendorMarkdown = await runExtractor("Vendor Proposal", vendorText);
          vendorExtracts[v.vendor_name || "Unknown"] = vendorMarkdown;

          const scoreResult = await runScorer(rfpMarkdown, vendorMarkdown, v.vendor_name || "Unknown");
          vendorScores.push(scoreResult);
        } catch (vendorErr: unknown) {
          const msg = vendorErr instanceof Error ? vendorErr.message : String(vendorErr);
          console.error(`Failed to score vendor ${v.vendor_name}:`, msg);
          // Push a fallback score so indexing stays aligned with the proposals array
          vendorScores.push({
            vendor_name: v.vendor_name || "Unknown",
            overall_score: 0,
            independent_recommendation: "Not Recommended",
            criterion_scores: {
              technical_fit: { score: 0, reason: "Scoring failed" },
              cost_efficiency: { score: 0, reason: "Scoring failed" },
              relevant_experience: { score: 0, reason: "Scoring failed" },
              timeline_fit: { score: 0, reason: "Scoring failed" },
              compliance_completeness: { score: 0, reason: "Scoring failed" },
            },
            strengths: [],
            weaknesses: ["AI scoring failed for this vendor"],
            risk_flags: ["Scoring error — manual review required"],
            analysis_summary: `Automated scoring failed: ${msg.slice(0, 100)}`,
          });
        }
      }

      // Agent 3: Judge all vendors
      let judgeResult = null;
      if (vendorScores.length > 0) {
        judgeResult = await runJudge(rfpMarkdown, vendorScores);
      }

      return NextResponse.json({
        vendor_scores: vendorScores,
        judge: judgeResult,
        rfp_extract: rfpMarkdown,
        vendor_extracts: vendorExtracts,
      });
    }

    return NextResponse.json({ error: "Invalid mode. Use: score_single, judge, or full_pipeline" }, { status: 400 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to analyze proposal";
    console.error("Proposal analysis error:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
