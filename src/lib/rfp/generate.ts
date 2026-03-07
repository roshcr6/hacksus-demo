/* ═══════════════════════════════════════════════════════════ */
/*   RFP Pipeline: Generation, QA, Template, Orchestration     */
/* ═══════════════════════════════════════════════════════════ */

import { ollamaChat, ollamaChatJSON, type OllamaModel } from "@/lib/ollama";
import {
  RFP_SECTIONS,
  type SectionKey,
  SECTION_LABELS,
  SECTION_GUIDANCE,
  SEED_MAP,
  GENERATION_BATCHES,
  PIPELINE_MODELS,
  type RfpInput,
  type PipelineProgress,
  type PipelineResult,
  type QAResult,
} from "./config";

const MAX_PROMPT_CHARS = 60_000;

function truncate(text: string, max = MAX_PROMPT_CHARS): string {
  return text.length <= max ? text : text.slice(0, max) + "\n[...truncated]";
}

/* ─── sendPrompt: thin wrapper around ollamaChat ─── */
async function sendPrompt(
  model: string,
  prompt: string,
  system?: string,
  overrides?: { temperature?: number; num_predict?: number },
): Promise<string> {
  return ollamaChat({
    model: model as OllamaModel,
    messages: [
      ...(system ? [{ role: "system" as const, content: system }] : []),
      { role: "user" as const, content: truncate(prompt) },
    ],
    temperature: overrides?.temperature ?? 0.3,
    max_tokens: overrides?.num_predict ?? 4096,
  });
}

/* ─── synthesizeSeed: fill empty sections from related user inputs ─── */
function synthesizeSeed(
  key: SectionKey,
  userSections: Record<string, string>,
  detailedDescription: string,
): string {
  const val = userSections[key];
  if (val && val.toLowerCase() !== "auto" && val.trim().length > 0) return val;

  const sources = SEED_MAP[key];
  if (!sources) return "";

  const parts: string[] = [];
  for (const src of sources) {
    if (src === "detailed_project_description") {
      if (detailedDescription && detailedDescription.toLowerCase() !== "auto" && detailedDescription.trim().length > 0) {
        parts.push(`[Detailed Description]: ${detailedDescription}`);
      }
    } else {
      const sv = userSections[src];
      if (sv && sv.toLowerCase() !== "auto" && sv.trim().length > 0) {
        parts.push(`[${SECTION_LABELS[src as SectionKey] || src}]: ${sv}`);
      }
    }
  }
  return parts.join("\n");
}

/* ─── parseDelimitedSections: split batch LLM output ─── */
function parseDelimitedSections(
  raw: string,
  keys: SectionKey[],
): Partial<Record<SectionKey, string>> {
  const result: Partial<Record<SectionKey, string>> = {};

  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const marker = `[SECTION: ${key}]`;
    const startIdx = raw.indexOf(marker);
    if (startIdx === -1) continue;

    const contentStart = startIdx + marker.length;
    let contentEnd = raw.length;

    for (let j = i + 1; j < keys.length; j++) {
      const nextIdx = raw.indexOf(`[SECTION: ${keys[j]}]`, contentStart);
      if (nextIdx !== -1) {
        contentEnd = nextIdx;
        break;
      }
    }

    const cleaned = cleanRawContent(raw.slice(contentStart, contentEnd));
    if (cleaned.length > 0) result[key] = cleaned;
  }
  return result;
}

/* ─── cleanRawContent: strip LLM artifacts ─── */
function cleanRawContent(raw: string): string {
  let c = raw.trim();
  c = c.replace(/^```[\w]*\n?/gm, "").replace(/```\s*$/gm, "");
  c = c.replace(/\[SECTION:\s*\w+\]/g, "");
  return c.trim();
}

/* ─── selectTemplate: pick PDF template (phi or fallback) ─── */
async function selectTemplate(category: string): Promise<string> {
  const fallback: Record<string, string> = {
    software: "software",
    manufacturing: "manufacturing",
    construction: "manufacturing",
    logistics: "consulting",
    other: "software",
  };

  try {
    const result = await sendPrompt(
      PIPELINE_MODELS.templateSelection,
      `Pick one PDF template for this RFP category: "${category}".\nOptions: software, manufacturing, consulting, government.\nRespond with ONLY the template name, nothing else.`,
      "You are a classification bot. Respond with exactly one word.",
      { temperature: 0.1, num_predict: 10 },
    );
    const cleaned = result.trim().toLowerCase().replace(/[^a-z]/g, "");
    if (["software", "manufacturing", "consulting", "government"].includes(cleaned)) {
      return cleaned;
    }
  } catch {
    /* fallback */
  }
  return fallback[category] || "software";
}

/* ─── generateBatch: generate 5 sections in one LLM call ─── */
async function generateBatch(
  batchKeys: SectionKey[],
  seeds: Record<string, string>,
  metadata: { organization_name: string; project_title: string; category: string },
  previousSections: Record<string, string>,
): Promise<Partial<Record<SectionKey, string>>> {
  const contextLines: string[] = [];
  for (const [k, v] of Object.entries(previousSections)) {
    const label = SECTION_LABELS[k as SectionKey] || k;
    contextLines.push(`${label}: ${v.slice(0, 80).replace(/\n/g, " ")}...`);
  }

  const sectionPrompts = batchKeys
    .map((key) => {
      const seed = seeds[key] || "(Generate based on project context)";
      return `[SECTION: ${key}]\nSection: ${SECTION_LABELS[key]}\nGuidance: ${SECTION_GUIDANCE[key]}\nUser Input: ${seed}`;
    })
    .join("\n\n");

  const prompt = `Write the following sections for a professional Request for Proposal (RFP) document.

PROJECT: ${metadata.project_title}
ORGANIZATION: ${metadata.organization_name}
CATEGORY: ${metadata.category}
${contextLines.length > 0 ? `\nCONTEXT FROM PREVIOUSLY GENERATED SECTIONS:\n${contextLines.join("\n")}\n` : ""}
INSTRUCTIONS:
- For each section, write 250-400 words of professional, detailed content
- Use ### sub-headings (2-3 per section) with 2-3 paragraphs each
- Include specific metrics, standards (ISO 27001, SOC2, GDPR, etc.), and KPIs where relevant
- NO placeholders like "[TBD]", "[Company Name]", or "INSERT" — use the real data provided
- Where guidance says "End with TABLE", include a brief markdown table summarizing key points
- Use [SECTION: key] delimiters EXACTLY as shown below to separate sections

${sectionPrompts}`;

  const system =
    "You are an expert procurement consultant writing a professional RFP document. Write detailed, actionable content with specific standards, metrics, and requirements. Use professional business language. Always use the [SECTION: key] delimiters provided.";

  const result = await sendPrompt(PIPELINE_MODELS.rfpGeneration, prompt, system, {
    temperature: 0.4,
    num_predict: 4096,
  });

  return parseDelimitedSections(result, batchKeys);
}

/* ─── reviewQA: score the generated RFP ─── */
async function reviewQA(
  sections: Record<string, string>,
  metadata: { project_title: string },
): Promise<QAResult> {
  const sectionSummary = Object.entries(sections)
    .map(([k, v]) => `${SECTION_LABELS[k as SectionKey] || k}: ${v.length} chars`)
    .join("\n");

  try {
    return await ollamaChatJSON<QAResult>({
      model: PIPELINE_MODELS.qualityAssurance as OllamaModel,
      messages: [
        {
          role: "system",
          content: "You are a JSON-only API. Respond with valid JSON only. No text outside the JSON object.",
        },
        {
          role: "user",
          content: `Review this RFP for "${metadata.project_title}". Score 0-100 on completeness and quality.

Section lengths:\n${sectionSummary}

Expected: 25 sections, 10-15 pages total, professional content.

Return JSON: {"overallScore":number,"missingSections":string[],"improvements":string[],"strengths":string[],"readinessLevel":"ready|needs_minor_edits|needs_major_revisions"}`,
        },
      ],
      temperature: 0.2,
      max_tokens: 1500,
    });
  } catch {
    return {
      overallScore: 50,
      missingSections: [],
      improvements: ["QA review could not be completed — manual review recommended"],
      strengths: [],
      readinessLevel: "needs_minor_edits",
    };
  }
}

/* ═══════════════════════════════════════════════════════════ */
/*            PIPELINE ORCHESTRATOR                            */
/* ═══════════════════════════════════════════════════════════ */

export async function runGeneratePipeline(
  input: RfpInput,
  onProgress: (p: PipelineProgress) => void,
): Promise<PipelineResult> {
  const totalStages = GENERATION_BATCHES.length + 3; // batches + template + QA + PDF
  let stageIndex = 0;

  const progress = (stage: string, message: string) => {
    stageIndex++;
    onProgress({
      stage,
      stageIndex,
      totalStages,
      message,
      percent: Math.round((stageIndex / totalStages) * 100),
    });
  };

  // 1. Synthesize seeds for all 25 sections
  const seeds: Record<string, string> = {};
  for (const key of RFP_SECTIONS) {
    seeds[key] = synthesizeSeed(key, input.sections, input.detailed_project_description);
  }

  const metadata = {
    organization_name: input.organization_name,
    project_title: input.project_title,
    category: input.category,
  };

  // 2. Start template selection in parallel with first content batch
  const templatePromise = selectTemplate(input.category);

  // 3. Generate content in batches (5 sections per batch, 5 batches)
  const allSections: Record<string, string> = {};
  let consecutiveErrors = 0;

  for (let i = 0; i < GENERATION_BATCHES.length; i++) {
    const batchKeys = GENERATION_BATCHES[i];
    const batchLabels = batchKeys.map((k) => SECTION_LABELS[k]).join(", ");
    progress("Content Generation", `Batch ${i + 1}/${GENERATION_BATCHES.length}: ${batchLabels}`);

    try {
      const batchResult = await generateBatch(batchKeys, seeds, metadata, allSections);

      for (const key of batchKeys) {
        if (batchResult[key] && batchResult[key]!.length >= 100) {
          allSections[key] = batchResult[key]!;
        } else {
          allSections[key] = seeds[key] || `Content for ${SECTION_LABELS[key]} will be developed in consultation with stakeholders.`;
        }
      }
      consecutiveErrors = 0;
    } catch (err) {
      consecutiveErrors++;
      console.error(`Batch ${i + 1} failed:`, err);

      for (const key of batchKeys) {
        allSections[key] = seeds[key] || `Content for ${SECTION_LABELS[key]} will be developed in consultation with stakeholders.`;
      }

      if (consecutiveErrors >= 3) {
        console.error("3 consecutive failures — aborting remaining. Ollama may be down.");
        for (let j = i + 1; j < GENERATION_BATCHES.length; j++) {
          for (const key of GENERATION_BATCHES[j]) {
            allSections[key] = seeds[key] || `Content for ${SECTION_LABELS[key]} will be developed in consultation with stakeholders.`;
          }
        }
        break;
      }
    }
  }

  // 4. Wait for template selection (ran in parallel with batch 1)
  progress("Template Selection", "Selecting PDF template...");
  const template = await templatePromise;

  // 5. QA Review
  progress("QA Review", "Reviewing RFP quality...");
  const qa = await reviewQA(allSections, metadata);

  // 6. PDF Generation
  progress("PDF Generation", "Generating PDF document...");
  const { generateRfpPdf } = await import("./pdf");
  const dateStr = new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
  const pdfBuffer = await generateRfpPdf(
    { ...metadata, date: dateStr },
    allSections,
    template as "software" | "manufacturing" | "consulting" | "government",
  );
  const pdfBase64 = Buffer.from(pdfBuffer).toString("base64");

  return {
    sections: allSections,
    sectionLabels: SECTION_LABELS as unknown as Record<string, string>,
    metadata: { ...metadata, date: dateStr },
    qa,
    template,
    pdfBase64,
  };
}
