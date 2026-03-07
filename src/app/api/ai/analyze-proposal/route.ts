import { NextRequest, NextResponse } from "next/server";
import { ollamaChatJSON, AGENT_MODEL } from "@/lib/ollama";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { contract_title, contract_description, contract_budget, vendor_price, vendor_timeline, vendor_experience } = body;

    const prompt = `You are a procurement AI analyst. Analyze this vendor proposal against the contract requirements and return a JSON analysis.

Contract Details:
- Title: ${contract_title || "N/A"}
- Description: ${contract_description || "N/A"}
- Budget: $${contract_budget || "N/A"}

Vendor Proposal:
- Quoted Price: $${vendor_price || "N/A"}
- Timeline: ${vendor_timeline || "N/A"}
- Experience: ${vendor_experience || "N/A"}

Score the proposal on these weighted criteria (0-100 each):
- Technical Fit (30% weight)
- Cost Efficiency (25% weight)
- Experience (20% weight)
- Timeline (15% weight)
- Compliance (10% weight)

Return ONLY valid JSON in this exact format, no markdown:
{
  "vendor_score": <weighted_total_0_to_100>,
  "risk_flags": ["<flag1>", "<flag2>"],
  "recommendation": "<one sentence recommendation>",
  "analysis_summary": "<2-3 sentence analysis>",
  "breakdown": {
    "technical_fit": <0-100>,
    "cost_efficiency": <0-100>,
    "experience": <0-100>,
    "timeline": <0-100>,
    "compliance": <0-100>
  }
}`;

    // Agent: Requirement Extraction → Mistral (structured scoring)
    const analysis = await ollamaChatJSON({
      model: AGENT_MODEL.REQUIREMENT_EXTRACTION,
      messages: [
        { role: "system", content: "You are a JSON-only API. You MUST respond with raw valid JSON only. No explanations, no markdown, no text before or after the JSON object." },
        { role: "user", content: prompt },
      ],
      max_tokens: 4000,
      temperature: 0.3,
    });
    return NextResponse.json({ analysis });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to analyze proposal";
    console.error("Proposal analysis error:", message);
    return NextResponse.json({ error: "Failed to analyze proposal" }, { status: 500 });
  }
}
