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
  SUBSYSTEM_SECTIONS,
  type RfpInput,
  type PipelineProgress,
  type PipelineResult,
  type QAResult,
  type DecompositionData,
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
  decompositionContext?: string,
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
${decompositionContext ? `\n${decompositionContext}\n` : ""}${contextLines.length > 0 ? `\nCONTEXT FROM PREVIOUSLY GENERATED SECTIONS:\n${contextLines.join("\n")}\n` : ""}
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
/*            DECOMPOSITION ANALYSIS                           */
/* ═══════════════════════════════════════════════════════════ */

interface DecompositionAnalysis {
  projectType: string;
  projectIntent: string;
  stakeholders: string[];
  budgetIndicator: string;
  timelineIndicator: string;
  complexityLevel: string;
  isExistingRfp: boolean;
  keyFindings: string[];
  decomposition: Record<string, string>;
  inferredRequirements: string[];
}

const DECOMPOSITION_SYSTEM_PROMPT = `You are an expert procurement document analyst and project decomposition specialist.

Your task is to analyze documents and understand every aspect of the project.

STAGE 1 — INPUT ANALYSIS:
Determine the following from the document:
1. Project type and domain (software, manufacturing, consulting, government, infrastructure, smart city, etc.)
2. Government or enterprise stakeholders involved
3. Infrastructure components (hardware, sensors, cameras, networks)
4. Software platform components (cloud, APIs, databases)
5. Data collection sources and data engineering needs
6. AI/ML capabilities required
7. Security and compliance requirements
8. Integration with existing systems
9. Deployment scale and geographic scope
10. Timeline constraints and budget expectations
11. Operational goals and success metrics
12. Overall project intent and purpose

STAGE 2 — PROJECT DECOMPOSITION:
Break the project into HIGH-LEVEL subsystem categories. You MUST follow these strict rules:

MAXIMUM SUBSYSTEMS: 5. NEVER return more than 5 subsystems.

DECOMPOSITION PHILOSOPHY — only separate when domains are FUNDAMENTALLY DIFFERENT:
- A "subsystem" means a domain requiring a COMPLETELY DIFFERENT vendor skillset
- Frontend + Backend + Database + DevOps = ONE subsystem called "Software Platform" (same vendor builds all)
- Testing, training, deployment, monitoring = activities WITHIN a subsystem, NOT separate subsystems
- Only create separate subsystems for genuinely UNRELATED technical domains

VALID EXAMPLES:
- Smart City: "Infrastructure & IoT Hardware" + "Software Platform" + "AI/ML Analytics" (3 subsystems)
- E-commerce site: "Software Platform" (1 subsystem — NO decomposition)
- Manufacturing + Software: "Industrial Systems" + "Software Platform" (2 subsystems)
- Large enterprise IoT: "Physical Infrastructure" + "IoT & Edge Computing" + "Cloud Platform" + "AI Analytics" (4 subsystems)

INVALID — DO NOT DO THIS:
- Separating Frontend, Backend, Database, DevOps, Testing as different subsystems
- Creating more than 5 subsystems
- Making subsystems for project management, training, or deployment activities
- Treating security/compliance as a separate subsystem (it belongs in each subsystem)

WHEN TO DECOMPOSE (2+ subsystems):
- Project involves BOTH physical infrastructure AND software
- Project involves BOTH hardware/IoT AND cloud/AI
- Project spans 2+ genuinely unrelated engineering disciplines

WHEN NOT TO DECOMPOSE (1 subsystem):
- Standard web/mobile application (even if complex)
- Pure software project with typical layers (frontend, backend, database)
- Single-domain consulting or services engagement

COMPLEXITY GUIDELINES:
- "low": Single-purpose tool, script, or simple application
- "medium": Multi-technology project with clear scope (most software projects)
- "high": Enterprise/government project spanning physical + digital domains

For each subsystem, provide a detailed 2-3 sentence STRING description of what it entails.

Return your analysis as a JSON object with these exact keys:
- "projectType": string (software | manufacturing | consulting | government | infrastructure | other)
- "projectIntent": string (3-5 sentence comprehensive summary)
- "stakeholders": string[] (list of all stakeholder roles)
- "budgetIndicator": string (any budget/cost info found, or "Not specified")
- "timelineIndicator": string (any timeline info found, or "Not specified")
- "complexityLevel": string (low | medium | high)
- "isExistingRfp": boolean
- "keyFindings": string[] (5-10 key observations)
- "decomposition": object (keys are subsystem names, values are STRING descriptions — MAXIMUM 5 entries)
- "inferredRequirements": string[] (10-20 inferred requirements)

Return ONLY valid JSON. No markdown, no extra text.`;

async function analyzeForDecomposition(input: RfpInput): Promise<DecompositionAnalysis> {
  const sectionPairs = Object.entries(input.sections)
    .map(([k, v]) => `${k}: ${v}`)
    .join("\n");

  const userPrompt = `Analyze the following document thoroughly. Identify the project domain, all stakeholders, technical components, and decompose the project into logical subsystems.

---BEGIN DOCUMENT---
Project: ${input.project_title}
Organization: ${input.organization_name}
Category: ${input.category}

${sectionPairs}
${input.detailed_project_description ? `\nDetailed Description: ${input.detailed_project_description}` : ""}
---END DOCUMENT---

Provide your comprehensive analysis and decomposition as a JSON object.`;

  try {
    const result = await ollamaChatJSON<DecompositionAnalysis>({
      model: PIPELINE_MODELS.documentAnalysis as OllamaModel,
      messages: [
        { role: "system", content: DECOMPOSITION_SYSTEM_PROMPT },
        { role: "user", content: truncate(userPrompt) },
      ],
      temperature: 0.2,
      max_tokens: 4096,
    });

    return {
      projectType: result.projectType || "other",
      projectIntent: result.projectIntent || "",
      stakeholders: Array.isArray(result.stakeholders) ? result.stakeholders : [],
      budgetIndicator: result.budgetIndicator || "Not specified",
      timelineIndicator: result.timelineIndicator || "Not specified",
      complexityLevel: result.complexityLevel || "medium",
      isExistingRfp: !!result.isExistingRfp,
      keyFindings: Array.isArray(result.keyFindings) ? result.keyFindings : [],
      decomposition: result.decomposition && typeof result.decomposition === "object" ? result.decomposition : {},
      inferredRequirements: Array.isArray(result.inferredRequirements) ? result.inferredRequirements : [],
    };
  } catch (err) {
    console.error("Decomposition analysis failed:", err);
    return {
      projectType: "other",
      projectIntent: "",
      stakeholders: [],
      budgetIndicator: "Not specified",
      timelineIndicator: "Not specified",
      complexityLevel: "medium",
      isExistingRfp: false,
      keyFindings: [],
      decomposition: {},
      inferredRequirements: [],
    };
  }
}

/* ═══════════════════════════════════════════════════════════ */
/*            SUBSYSTEM RFP GENERATION                         */
/* ═══════════════════════════════════════════════════════════ */

async function generateSubsystemRfp(
  subsystemName: string,
  subsystemDescription: string,
  metadata: { organization_name: string; project_title: string; category: string },
  inferredRequirements: string[],
): Promise<Record<string, string>> {
  const reqsStr = inferredRequirements
    .slice(0, 8)
    .map((r) => `- ${r}`)
    .join("\n");

  const sectionsList = SUBSYSTEM_SECTIONS.map((s) => `- "${s}"`).join("\n");

  const prompt = `Generate these 10 sections for a STANDALONE subsystem RFP.

PARENT PROJECT: ${metadata.project_title}
ORGANIZATION: ${metadata.organization_name}
SUBSYSTEM: ${subsystemName}
DESCRIPTION: ${subsystemDescription}

KEY REQUIREMENTS:
${reqsStr}

SECTIONS:
${sectionsList}

Use this exact format:
[SECTION: executive_summary]
(essay content)

[SECTION: project_overview]
(essay content)
... and so on for each section.

RULES:
- Each section: 200-400 words, 2-3 paragraphs with ### sub-headings
- ELABORATE on the subsystem description in professional procurement language
- Include standards, protocols, compliance requirements for "${subsystemName}"
- Do NOT wrap in JSON or code blocks.`;

  const system =
    "Procurement writer creating a subsystem RFP. Use [SECTION: key] markers. Write essay paragraphs with ### sub-headings. Do NOT use JSON or code blocks.";

  const rawResponse = await sendPrompt(PIPELINE_MODELS.rfpGeneration, prompt, system, {
    temperature: 0.4,
    num_predict: 4096,
  });

  const parsedSections: Record<string, string> = {};

  for (const sectionKey of SUBSYSTEM_SECTIONS) {
    const marker = new RegExp(`\\[SECTION:\\s*${sectionKey}\\s*\\]`, "i");
    const match = rawResponse.match(marker);
    if (!match || match.index === undefined) continue;

    const start = match.index + match[0].length;
    const nextMarker = rawResponse.substring(start).match(/\[SECTION:\s*\w+\s*\]/i);
    const end = nextMarker?.index !== undefined ? start + nextMarker.index : rawResponse.length;
    const content = rawResponse.substring(start, end).trim();

    if (content.length >= 100) {
      parsedSections[sectionKey] = content;
    }
  }

  return parsedSections;
}

/* ═══════════════════════════════════════════════════════════ */
/*            PIPELINE ORCHESTRATOR                            */
/* ═══════════════════════════════════════════════════════════ */

export async function runGeneratePipeline(
  input: RfpInput,
  onProgress: (p: PipelineProgress) => void,
): Promise<PipelineResult> {
  // Decomposition adds: 1 analysis call + up to 5 subsystem calls
  const baseStages = GENERATION_BATCHES.length + 3; // batches + template + QA + PDF
  let totalStages = baseStages + 1; // +1 for decomposition analysis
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

  // Initialize decomposition data
  const decompositionData: DecompositionData = {
    subsystems: {},
    inferredRequirements: [],
    needsDecomposition: false,
    subsystemPdfs: [],
  };

  // 0. Decomposition Analysis
  progress("Project Analysis", "Analyzing project for decomposition...");
  const analysis = await analyzeForDecomposition(input);

  const subsystemCount = Object.keys(analysis.decomposition).length;
  const isComplex = analysis.complexityLevel === "high" || analysis.complexityLevel === "medium";
  const shouldDecompose = isComplex && subsystemCount >= 2;

  let decompositionContext = "";

  if (shouldDecompose) {
    // Cap at 5 subsystems
    const entries = Object.entries(analysis.decomposition).slice(0, 5);
    decompositionData.subsystems = Object.fromEntries(entries);
    decompositionData.inferredRequirements = analysis.inferredRequirements || [];
    decompositionData.needsDecomposition = true;

    // Update totalStages to include subsystem generation
    totalStages = baseStages + 1 + entries.length; // +1 analysis + N subsystem calls

    decompositionContext = "PROJECT DECOMPOSITION ANALYSIS:\n";
    for (const [name, desc] of entries) {
      decompositionContext += `- ${name}: ${desc}\n`;
    }
  } else {
    decompositionContext = "PROJECT CONTEXT:\n";
    decompositionContext += analysis.projectIntent || input.project_title;
    if (subsystemCount > 0) {
      decompositionContext += "\nIdentified components:\n";
      for (const [name, desc] of Object.entries(analysis.decomposition)) {
        decompositionContext += `- ${name}: ${desc}\n`;
      }
    }
  }

  if (analysis.inferredRequirements.length > 0) {
    decompositionContext += "\nINFERRED REQUIREMENTS:\n";
    for (const req of analysis.inferredRequirements) {
      decompositionContext += `- ${req}\n`;
    }
  }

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
      const batchResult = await generateBatch(batchKeys, seeds, metadata, allSections, decompositionContext);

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

  // 6. PDF Generation (main RFP)
  progress("PDF Generation", "Generating PDF document...");
  const { generateRfpPdf } = await import("./pdf");
  const dateStr = new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
  const pdfBuffer = await generateRfpPdf(
    { ...metadata, date: dateStr },
    allSections,
    template as "software" | "manufacturing" | "consulting" | "government",
  );
  const pdfBase64 = Buffer.from(pdfBuffer).toString("base64");

  // 7. Subsystem RFP generation (only when decomposition is needed)
  if (decompositionData.needsDecomposition && Object.keys(decompositionData.subsystems).length > 0) {
    const subsystemEntries = Object.entries(decompositionData.subsystems);

    for (let i = 0; i < subsystemEntries.length; i++) {
      const [subsystemName, subsystemDesc] = subsystemEntries[i];
      progress(
        "Subsystem RFPs",
        `Generating subsystem RFP ${i + 1}/${subsystemEntries.length}: ${subsystemName}…`,
      );

      try {
        let parsedSections = await generateSubsystemRfp(
          subsystemName,
          subsystemDesc,
          metadata,
          decompositionData.inferredRequirements,
        );

        // Fallback 1: if fewer than 5 valid sections, copy from main RFP
        if (Object.keys(parsedSections).length < 5) {
          console.warn(`Subsystem "${subsystemName}" got <5 sections, falling back to main RFP sections`);
          parsedSections = {};
          for (const sKey of SUBSYSTEM_SECTIONS) {
            if (allSections[sKey]) {
              parsedSections[sKey] = allSections[sKey];
            }
          }
        }

        // Build subsystem PDF
        const sectionEntries = Object.entries(parsedSections)
          .filter(([, v]) => v.trim().length > 0)
          .map(([key, value]) => ({
            key,
            heading: SECTION_LABELS[key as SectionKey] ?? key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
            body: value,
          }));

        const subPdfBuffer = await generateRfpPdf(
          {
            organization_name: metadata.organization_name,
            project_title: `${metadata.project_title} — ${subsystemName}`,
            category: metadata.category,
            date: dateStr,
          },
          Object.fromEntries(sectionEntries.map((e) => [e.key, e.body])),
          template as "software" | "manufacturing" | "consulting" | "government",
        );

        decompositionData.subsystemPdfs.push({
          name: subsystemName,
          pdfBase64: Buffer.from(subPdfBuffer).toString("base64"),
        });
      } catch (err) {
        console.error(`Failed subsystem "${subsystemName}":`, err);
        try {
          // Fallback 2: build from main RFP sections
          const fallbackSections: Record<string, string> = {};
          for (const sKey of SUBSYSTEM_SECTIONS) {
            if (allSections[sKey]) fallbackSections[sKey] = allSections[sKey];
          }

          const subPdfBuffer = await generateRfpPdf(
            {
              organization_name: metadata.organization_name,
              project_title: `${metadata.project_title} — ${subsystemName}`,
              category: metadata.category,
              date: dateStr,
            },
            fallbackSections,
            template as "software" | "manufacturing" | "consulting" | "government",
          );

          decompositionData.subsystemPdfs.push({
            name: subsystemName,
            pdfBase64: Buffer.from(subPdfBuffer).toString("base64"),
          });
        } catch (fallbackErr) {
          console.error(`Fallback also failed for "${subsystemName}":`, fallbackErr);
          // Skip this subsystem — don't crash the pipeline
        }
      }
    }
  }

  return {
    sections: allSections,
    sectionLabels: SECTION_LABELS as unknown as Record<string, string>,
    metadata: { ...metadata, date: dateStr },
    qa,
    template,
    pdfBase64,
    decomposition: decompositionData,
  };
}
