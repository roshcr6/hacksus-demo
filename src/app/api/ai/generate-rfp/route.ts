import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { project_title, description, budget, deadline, industry, required_certifications, mission_objective } = body;

    if (!mission_objective) {
      return NextResponse.json({ error: "mission_objective is required" }, { status: 400 });
    }

    const prompt = `You are a procurement specialist. Generate a professional RFP (Request for Proposal) document based on the following project details:

Project Title: ${project_title || "N/A"}
Description: ${description || "N/A"}
Budget: $${budget || "N/A"}
Deadline: ${deadline || "N/A"}
Industry: ${industry || "N/A"}
Required Certifications: ${required_certifications || "N/A"}
Mission Objective: ${mission_objective}

Generate a structured RFP with the following sections:

1. Project Overview
2. Scope of Work
3. Technical Requirements
4. Deliverables
5. Timeline Expectations
6. Vendor Qualifications
7. Evaluation Criteria
8. Submission Instructions

Make it professional, detailed, and ready for vendor review. Use clear section headers and bullet points where appropriate.`;

    const completion = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [{ role: "user", content: prompt }],
      max_tokens: 2000,
      temperature: 0.7,
    });

    const rfp = completion.choices[0]?.message?.content || "Failed to generate RFP.";
    return NextResponse.json({ rfp });
  } catch (error: any) {
    console.error("RFP generation error:", error);
    return NextResponse.json({ error: "Failed to generate RFP" }, { status: 500 });
  }
}
